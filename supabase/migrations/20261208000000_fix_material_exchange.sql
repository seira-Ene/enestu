-- E4b の修正：本番の API 接続では pg-safeupdate が WHERE のない DELETE を止めるため、
-- 交換の関数の「delete from pg_temp.material_stock;」で失敗していた。
-- 一時表をやめ、素材の数は関数で毎回数える。レート・使う順・ロックは変えない。

create function public.material_stock_of(
  p_device_id uuid,
  p_user_id uuid,
  p_world_id text
)
returns table (item_id text, rarity text, remaining bigint)
language sql
stable
security invoker
set search_path = ''
as $$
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
$$;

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

  v_rarity := case p_kind when 'ticket_n' then 'n' else 'r' end;
  v_need := case p_kind when 'ticket_n' then 10 else 5 end;
  if (
    select coalesce(sum(m.remaining), 0)
    from public.material_stock_of(p_device_id, p_user_id, p_world_id) m
    where m.rarity = v_rarity
  ) < v_need then
    raise exception 'not_enough';
  end if;

  v_tickets := 1;
  insert into public.material_exchanges (device_id, user_id, kind, world_id, tickets)
  values (p_device_id, p_user_id, p_kind, p_world_id, v_tickets)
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

revoke all on function public.material_stock_of(uuid, uuid, text)
  from public, anon, authenticated, service_role;
