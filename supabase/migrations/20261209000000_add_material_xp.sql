-- 素材を経験値と交換する。ノーマル5個で25、レア2個で30。1日（朝4時区切り）100まで。
-- 素材でもらった経験値はレベルにだけ足し、ガチャの券には足さない
-- （素材 → 経験値 → 券 → ガチャ → 素材、とぐるぐる回らないようにするため。gacha_counts は変えない）。
-- 値は src/domain/exchange.ts と合わせる。

alter table public.material_exchanges
  drop constraint material_exchanges_kind_check,
  add constraint material_exchanges_kind_check
    check (kind in ('ticket_n', 'ticket_r', 'title', 'xp_n', 'xp_r')),
  add column xp smallint not null default 0 check (xp between 0 and 30);

-- 交換する。返す列は変えない（もらった経験値は、画面が種類から分かる）。
create or replace function public.material_exchange_for(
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
  v_xp smallint := 0;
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
  if p_kind not in ('ticket_n', 'ticket_r', 'title', 'xp_n', 'xp_r') then
    raise exception 'invalid_kind';
  end if;

  -- 同時に押されても素材を二重に使わず、1日の上限も超えないよう、持ち主ごとに順番に処理する。
  perform pg_advisory_xact_lock(
    hashtextextended('material:' || coalesce(p_user_id, p_device_id)::text, 0)
  );

  if p_kind = 'title' then
    if exists (
      select 1 from public.material_exchanges e
      where e.kind = 'title' and e.world_id = p_world_id
        and (e.device_id = p_device_id or e.user_id = p_user_id)
    ) then
      raise exception 'already_exchanged';
    end if;
    if (
      select count(*) from public.material_stock_of(p_device_id, p_user_id, p_world_id) m
      where m.remaining >= 3
    ) < 6 then
      raise exception 'not_enough';
    end if;
    insert into public.material_exchanges (device_id, user_id, kind, world_id, tickets)
    values (p_device_id, p_user_id, 'title', p_world_id, 0)
    returning id into v_exchange;
    insert into public.material_spends (exchange_id, device_id, user_id, item_id, count)
    select v_exchange, p_device_id, p_user_id, m.item_id, 3
    from public.material_stock_of(p_device_id, p_user_id, p_world_id) m;
    return query select 'title'::text, 0::smallint, 'craft:' || p_world_id;
    return;
  end if;

  v_rarity := case when p_kind in ('ticket_n', 'xp_n') then 'n' else 'r' end;
  v_need := case p_kind
    when 'ticket_n' then 10
    when 'ticket_r' then 5
    when 'xp_n' then 5
    else 2
  end;
  v_tickets := case when p_kind in ('ticket_n', 'ticket_r') then 1 else 0 end;
  v_xp := case p_kind when 'xp_n' then 25 when 'xp_r' then 30 else 0 end;

  -- 経験値は、1日（朝4時区切り）100まで。
  if v_xp > 0 and (
    select coalesce(sum(e.xp), 0) from public.material_exchanges e
    where (e.device_id = p_device_id or e.user_id = p_user_id)
      and public.daily_day(e.created_at) = public.daily_day(now())
  ) + v_xp > 100 then
    raise exception 'xp_limit';
  end if;

  if (
    select coalesce(sum(m.remaining), 0)
    from public.material_stock_of(p_device_id, p_user_id, p_world_id) m
    where m.rarity = v_rarity
  ) < v_need then
    raise exception 'not_enough';
  end if;

  insert into public.material_exchanges (device_id, user_id, kind, world_id, tickets, xp)
  values (p_device_id, p_user_id, p_kind, p_world_id, v_tickets, v_xp)
  returning id into v_exchange;
  -- 多く持っている種類から使う。同じ数なら景品の順。
  -- ループの数は、始めたときの数のまま（途中で足した使用分は見えない）。
  for v_row in
    select m.item_id, m.remaining
    from public.material_stock_of(p_device_id, p_user_id, p_world_id) m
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

-- ---- レベル用の合計に、素材でもらった経験値を足す ----
-- 返す列が増えるので、作り直す。APIからしか呼んでいない。
drop function public.progress_totals(uuid);
drop function public.my_progress_totals();

-- 数え方は my_progress_totals と同じ。変えるときは両方を直す。
create function public.progress_totals(p_device_id uuid)
returns table (study_seconds bigint, correct_count bigint, material_xp bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (
      select coalesce(sum(s.duration_seconds), 0)::bigint
      from public.study_logs s
      where s.device_id = p_device_id
    ),
    (
      select count(*)
      from public.answer_logs a
      where a.device_id = p_device_id and a.is_correct
    ),
    (
      select coalesce(sum(e.xp), 0)::bigint
      from public.material_exchanges e
      where e.device_id = p_device_id
    );
$$;

create function public.my_progress_totals()
returns table (study_seconds bigint, correct_count bigint, material_xp bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (
      select coalesce(sum(s.duration_seconds), 0)::bigint
      from public.study_logs s
      where s.user_id = (select auth.uid())
    ),
    (
      select count(*)
      from public.answer_logs a
      where a.user_id = (select auth.uid()) and a.is_correct
    ),
    (
      select coalesce(sum(e.xp), 0)::bigint
      from public.material_exchanges e
      where e.user_id = (select auth.uid())
    );
$$;

revoke all on function public.progress_totals(uuid), public.my_progress_totals()
  from public, anon, authenticated, service_role;
grant execute on function public.progress_totals(uuid) to service_role;
grant execute on function public.my_progress_totals() to authenticated;
