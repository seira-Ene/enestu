-- E4b：素材を交換する。
-- 券：ノーマル10個で1枚、レア5個で1枚（同じ世界線なら種類を混ぜてよい。多く持つ種類から使う）。
-- 特別な称号：その世界線の素材6種を3個ずつ。世界線ごとに1回だけ。
-- 交換と、使った素材は追記だけ。持っている数は「もらった数 − 使った数」で毎回数える。
-- 値は src/domain/exchange.ts と合わせる。

-- ---- 交換の記録 ----
create table public.material_exchanges (
  id bigint generated always as identity primary key,
  device_id uuid,
  user_id uuid references auth.users (id) on delete cascade,
  kind text not null check (kind in ('ticket_n', 'ticket_r', 'title')),
  world_id text not null
    check (world_id in ('dungeon', 'otome', 'detective', 'live', 'cafe')),
  tickets smallint not null default 0 check (tickets between 0 and 1),
  created_at timestamptz not null default now(),
  constraint material_exchanges_one_owner check (num_nonnulls(device_id, user_id) = 1)
);

create index material_exchanges_device_idx on public.material_exchanges (device_id);
create index material_exchanges_user_idx on public.material_exchanges (user_id);

-- ---- 交換で使った素材。交換1回ごとに、景品ごとの数 ----
create table public.material_spends (
  id bigint generated always as identity primary key,
  exchange_id bigint not null references public.material_exchanges (id) on delete cascade,
  device_id uuid,
  user_id uuid references auth.users (id) on delete cascade,
  item_id text not null references public.gacha_items (id),
  count smallint not null check (count between 1 and 10),
  created_at timestamptz not null default now(),
  constraint material_spends_one_owner check (num_nonnulls(device_id, user_id) = 1),
  unique (exchange_id, item_id)
);

create index material_spends_device_idx on public.material_spends (device_id);
create index material_spends_user_idx on public.material_spends (user_id);

-- ---- 権限：本人の行だけを読める。書けるのは関数だけ ----
alter table public.material_exchanges enable row level security;
alter table public.material_spends enable row level security;
revoke all on public.material_exchanges, public.material_spends
  from public, anon, authenticated, service_role;
create policy material_exchanges_own on public.material_exchanges
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy material_spends_own on public.material_spends
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select on public.material_exchanges, public.material_spends
  to authenticated, service_role;

create trigger material_exchanges_limit before insert on public.material_exchanges
  for each row execute function public.enforce_row_limit('100', '1 day');

-- ---- 特別な称号を、セットできる称号に加える ----
alter table public.user_settings
  drop constraint user_settings_title_id_check,
  add constraint user_settings_title_id_check check (
    title_id ~ '^(rank:(dungeon|otome|detective|live|cafe):[1-5]|item:(dungeon|otome|detective|live|cafe)-ssr1|craft:(dungeon|otome|detective|live|cafe))$'
  );

-- ---- 計算：APIからは直接呼ばせない ----
-- 交換する。足りるか・どれを使うかは、ここで決める。
create function public.material_exchange_for(
  p_device_id uuid,
  p_user_id uuid,
  p_kind text,
  p_world_id text
)
returns table (kind text, tickets smallint, title_id text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_rarity text;
  v_need integer;
  v_tickets smallint := 0;
  v_exchange bigint;
  v_take integer;
  v_row record;
begin
  if num_nonnulls(p_device_id, p_user_id) <> 1 then
    raise exception 'invalid_owner';
  end if;
  if not exists (
    select 1 from public.gacha_items i where i.world_id = p_world_id
  ) then
    raise exception 'invalid_world';
  end if;
  if p_kind not in ('ticket_n', 'ticket_r', 'title') then
    raise exception 'invalid_kind';
  end if;

  -- 同時に押されても素材を二重に使わないよう、持ち主ごとに順番に処理する。
  perform pg_advisory_xact_lock(
    hashtextextended('material:' || coalesce(p_user_id, p_device_id)::text, 0)
  );

  -- その世界線の素材ごとの、今の数。
  create temporary table if not exists pg_temp.material_stock (
    item_id text primary key,
    rarity text not null,
    remaining bigint not null
  ) on commit drop;
  delete from pg_temp.material_stock;
  insert into pg_temp.material_stock (item_id, rarity, remaining)
  select
    i.id,
    i.rarity,
    (
      select count(*) from public.gacha_pulls p
      where p.item_id = i.id and (p.device_id = p_device_id or p.user_id = p_user_id)
    ) + (
      select count(*) from public.daily_claims c
      where c.item_id = i.id and (c.device_id = p_device_id or c.user_id = p_user_id)
    ) - (
      select coalesce(sum(s.count), 0) from public.material_spends s
      where s.item_id = i.id and (s.device_id = p_device_id or s.user_id = p_user_id)
    )
  from public.gacha_items i
  where i.world_id = p_world_id and i.rarity in ('n', 'r');

  if p_kind = 'title' then
    if exists (
      select 1 from public.material_exchanges e
      where e.kind = 'title' and e.world_id = p_world_id
        and (e.device_id = p_device_id or e.user_id = p_user_id)
    ) then
      raise exception 'already_exchanged';
    end if;
    if (select count(*) from pg_temp.material_stock m where m.remaining >= 3) < 6 then
      raise exception 'not_enough';
    end if;
    insert into public.material_exchanges (device_id, user_id, kind, world_id, tickets)
    values (p_device_id, p_user_id, 'title', p_world_id, 0)
    returning id into v_exchange;
    insert into public.material_spends (exchange_id, device_id, user_id, item_id, count)
    select v_exchange, p_device_id, p_user_id, m.item_id, 3 from pg_temp.material_stock m;
    return query select 'title'::text, 0::smallint, 'craft:' || p_world_id;
    return;
  end if;

  v_rarity := case p_kind when 'ticket_n' then 'n' else 'r' end;
  v_need := case p_kind when 'ticket_n' then 10 else 5 end;
  if (
    select coalesce(sum(m.remaining), 0) from pg_temp.material_stock m
    where m.rarity = v_rarity
  ) < v_need then
    raise exception 'not_enough';
  end if;

  v_tickets := 1;
  insert into public.material_exchanges (device_id, user_id, kind, world_id, tickets)
  values (p_device_id, p_user_id, p_kind, p_world_id, v_tickets)
  returning id into v_exchange;
  -- 多く持っている種類から使う。同じ数なら景品の順。
  for v_row in
    select m.item_id, m.remaining from pg_temp.material_stock m
    where m.rarity = v_rarity and m.remaining > 0
    order by m.remaining desc, m.item_id
  loop
    v_take := least(v_row.remaining, v_need);
    insert into public.material_spends (exchange_id, device_id, user_id, item_id, count)
    values (v_exchange, p_device_id, p_user_id, v_row.item_id, v_take);
    v_need := v_need - v_take;
    exit when v_need = 0;
  end loop;

  return query select p_kind, v_tickets, null::text;
end;
$$;

-- ---- 入口：ログインした人は本人のトークンで、端末は secret key で呼ぶ ----
create function public.my_material_exchange(p_kind text, p_world_id text)
returns table (kind text, tickets smallint, title_id text)
language sql
volatile
security definer
set search_path = ''
as $$
  select * from public.material_exchange_for(null, (select auth.uid()), p_kind, p_world_id);
$$;

create function public.material_exchange(
  p_device_id uuid,
  p_kind text,
  p_world_id text
)
returns table (kind text, tickets smallint, title_id text)
language sql
volatile
security definer
set search_path = ''
as $$
  select * from public.material_exchange_for(p_device_id, null, p_kind, p_world_id);
$$;

revoke all on function
  public.material_exchange_for(uuid, uuid, text, text),
  public.my_material_exchange(text, text),
  public.material_exchange(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.my_material_exchange(text, text) to authenticated;
grant execute on function public.material_exchange(uuid, text, text) to service_role;

-- ---- 図鑑：使った素材を引く。使い切っても、持ったことのある景品は 0 で残す ----
-- 返す列は変えない。
create or replace function public.my_gacha_collection()
returns table (item_id text, copies bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select owned.item_id, sum(owned.n)::bigint
  from (
    select p.item_id, 1::bigint as n from public.gacha_pulls p
    where p.user_id = (select auth.uid())
    union all
    select c.item_id, 1::bigint from public.daily_claims c
    where c.user_id = (select auth.uid()) and c.item_id is not null
    union all
    select s.item_id, -s.count::bigint from public.material_spends s
    where s.user_id = (select auth.uid())
  ) owned
  group by owned.item_id;
$$;

create or replace function public.gacha_collection(p_device_id uuid)
returns table (item_id text, copies bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select owned.item_id, sum(owned.n)::bigint
  from (
    select p.item_id, 1::bigint as n from public.gacha_pulls p
    where p.device_id = p_device_id
    union all
    select c.item_id, 1::bigint from public.daily_claims c
    where c.device_id = p_device_id and c.item_id is not null
    union all
    select s.item_id, -s.count::bigint from public.material_spends s
    where s.device_id = p_device_id
  ) owned
  group by owned.item_id;
$$;

-- ---- ガチャの券に、交換でもらった券を加える ----
-- 返す列は変えない。
create or replace function public.gacha_counts(p_device_id uuid, p_user_id uuid)
returns table (earned bigint, spent bigint, since_top bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with studies as (
    select coalesce(sum(s.duration_seconds), 0)::bigint as seconds
    from public.study_logs s
    where s.device_id = p_device_id or s.user_id = p_user_id
  ),
  answers as (
    select count(*) as correct
    from public.answer_logs a
    where (a.device_id = p_device_id or a.user_id = p_user_id) and a.is_correct
  ),
  -- ログインボーナス・ミッション・素材の交換でもらった券。
  bonus as (
    select
      (
        select coalesce(sum(c.tickets), 0) from public.daily_claims c
        where c.device_id = p_device_id or c.user_id = p_user_id
      ) + (
        select coalesce(sum(e.tickets), 0) from public.material_exchanges e
        where e.device_id = p_device_id or e.user_id = p_user_id
      ) as tickets
  ),
  pulls as (
    select p.id, g.rank
    from public.gacha_pulls p
    join public.gacha_items i on i.id = p.item_id
    join public.gacha_rarities g on g.id = i.rarity
    where p.device_id = p_device_id or p.user_id = p_user_id
  )
  select
    ((studies.seconds / 60) * 2 + answers.correct * 5) / 60 + bonus.tickets::bigint,
    (select count(*) from pulls),
    (
      select count(*) from pulls p
      where p.id > coalesce(
        (
          select max(t.id) from pulls t
          where t.rank >= (select g.rank from public.gacha_rarities g where g.id = 'ur')
        ),
        0
      )
    )
  from studies, answers, bonus;
$$;

-- ---- 引き継ぎに、交換の記録を加える ----
-- E4a の版に、交換と使った素材の移動を足す。返す列とほかの動きは変えない。
-- 同じ世界線の特別な称号が両方にあっても、どちらも移す（使った素材は本当に使っているため）。
create or replace function public.claim_device_records(
  p_device_id uuid,
  p_user_id uuid
)
returns table (
  study_logs bigint,
  cards bigint,
  answers bigint,
  terms bigint,
  explanations bigint
)
language sql
volatile
security definer
set search_path = ''
as $$
  with moved_studies as (
    update public.study_logs s
    set device_id = null, user_id = p_user_id
    where s.device_id = p_device_id
    returning 1
  ),
  moved_cards as (
    update public.quiz_cards c
    set device_id = null, user_id = p_user_id
    where c.device_id = p_device_id
    returning c.archived_at
  ),
  moved_answers as (
    update public.answer_logs a
    set device_id = null, user_id = p_user_id
    where a.device_id = p_device_id
    returning 1
  ),
  moved_terms as (
    update public.explain_terms t
    set device_id = null, user_id = p_user_id
    where t.device_id = p_device_id
    returning t.archived_at
  ),
  moved_explanations as (
    update public.explanation_logs e
    set device_id = null, user_id = p_user_id
    where e.device_id = p_device_id
    returning 1
  ),
  -- 返す数には入れないが、WITH の中の更新は必ず実行される。
  moved_gacha as (
    update public.gacha_pulls g
    set device_id = null, user_id = p_user_id
    where g.device_id = p_device_id
    returning 1
  ),
  moved_daily as (
    update public.daily_claims d
    set device_id = null, user_id = p_user_id
    where d.device_id = p_device_id
      and not exists (
        select 1 from public.daily_claims mine
        where mine.user_id = p_user_id and mine.day = d.day and mine.kind = d.kind
      )
    returning 1
  ),
  moved_exchanges as (
    update public.material_exchanges x
    set device_id = null, user_id = p_user_id
    where x.device_id = p_device_id
    returning 1
  ),
  moved_spends as (
    update public.material_spends m
    set device_id = null, user_id = p_user_id
    where m.device_id = p_device_id
    returning 1
  ),
  -- アカウントに設定がなければ、設定ごと移す（名前と称号も一緒に移る）。
  moved_settings as (
    update public.user_settings u
    set device_id = null, user_id = p_user_id
    where u.device_id = p_device_id
      and not exists (
        select 1 from public.user_settings mine where mine.user_id = p_user_id
      )
    returning 1
  ),
  -- 設定はあるが、名前か称号がなければ、その値だけを写す。
  copied_profile as (
    update public.user_settings mine
    set
      hero_name = coalesce(mine.hero_name, device.hero_name),
      title_id = coalesce(mine.title_id, device.title_id)
    from public.user_settings device
    where mine.user_id = p_user_id
      and device.device_id = p_device_id
      and (
        (mine.hero_name is null and device.hero_name is not null)
        or (mine.title_id is null and device.title_id is not null)
      )
    returning 1
  ),
  -- 写した値は、端末からは消す。
  cleared_profile as (
    update public.user_settings device
    set
      hero_name = case when mine.hero_name is null then null else device.hero_name end,
      title_id = case when mine.title_id is null then null else device.title_id end
    from public.user_settings mine
    where device.device_id = p_device_id
      and mine.user_id = p_user_id
      and (
        (mine.hero_name is null and device.hero_name is not null)
        or (mine.title_id is null and device.title_id is not null)
      )
    returning 1
  )
  select
    (select count(*) from moved_studies),
    -- 隠したカードと用語も移すが、画面の枚数と合わせるため数えない。
    (select count(*) from moved_cards m where m.archived_at is null),
    (select count(*) from moved_answers),
    (select count(*) from moved_terms m where m.archived_at is null),
    (select count(*) from moved_explanations);
$$;
