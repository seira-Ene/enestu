-- 今日のクエストの報酬：達成すると、レアの素材を1つ（1日1回）。
-- クエストは端末が選ぶため、サーバーは「その科目で、今日、目標まで進んだか」を確かめる。
-- weak：その科目を今日5問以上解いた。neglected：その科目を今日15分以上学習した。
-- 時刻はサーバーが保存した時刻（created_at）で、日本時間の朝4時に切り替わる。
-- 値は src/domain/weakness.ts（QUEST_ANSWERS、QUEST_STUDY_SECONDS）と合わせる。

alter table public.daily_claims
  drop constraint daily_claims_kind_check,
  add constraint daily_claims_kind_check
    check (kind in ('login', 'study', 'answers', 'explain', 'all_clear', 'quest'));

create function public.daily_quest_claim_for(
  p_device_id uuid,
  p_user_id uuid,
  p_quest_kind text,
  p_subject text,
  p_world_id text
)
returns table (kind text, tickets smallint, item_id text, streak integer)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_status record;
  v_progress bigint;
  v_item text;
begin
  if num_nonnulls(p_device_id, p_user_id) <> 1 then
    raise exception 'invalid_owner';
  end if;
  if not exists (
    select 1 from public.gacha_items i where i.world_id = p_world_id
  ) then
    raise exception 'invalid_world';
  end if;

  select * into v_status from public.daily_status_of(p_device_id, p_user_id);
  if 'quest' = any (v_status.claimed) then
    raise exception 'already_claimed';
  end if;

  case p_quest_kind
    when 'weak' then
      select count(*) into v_progress
      from public.answer_logs a
      join public.quiz_cards c on c.id = a.card_id
      where (a.device_id = p_device_id or a.user_id = p_user_id)
        and (c.device_id = p_device_id or c.user_id = p_user_id)
        and c.subject = p_subject
        and c.archived_at is null
        and public.daily_day(a.created_at) = v_status.day;
      if v_progress < 5 then raise exception 'not_achieved'; end if;
    when 'neglected' then
      select coalesce(sum(s.duration_seconds), 0) into v_progress
      from public.study_logs s
      where (s.device_id = p_device_id or s.user_id = p_user_id)
        and s.subject = p_subject
        and public.daily_day(s.created_at) = v_status.day;
      if v_progress < 15 * 60 then raise exception 'not_achieved'; end if;
    else
      raise exception 'invalid_kind';
  end case;

  v_item := public.daily_material(p_world_id, 'r');
  begin
    insert into public.daily_claims (device_id, user_id, day, kind, tickets, item_id)
    values (p_device_id, p_user_id, v_status.day, 'quest', 0, v_item);
  exception when unique_violation then
    -- 同時に受け取ろうとしたとき。
    raise exception 'already_claimed';
  end;

  return query select 'quest'::text, 0::smallint, v_item, v_status.streak;
end;
$$;

-- ---- 入口：ログインした人は本人のトークンで、端末は secret key で呼ぶ ----
create function public.my_daily_quest_claim(
  p_quest_kind text,
  p_subject text,
  p_world_id text
)
returns table (kind text, tickets smallint, item_id text, streak integer)
language sql
volatile
security definer
set search_path = ''
as $$
  select * from public.daily_quest_claim_for(
    null, (select auth.uid()), p_quest_kind, p_subject, p_world_id
  );
$$;

create function public.daily_quest_claim(
  p_device_id uuid,
  p_quest_kind text,
  p_subject text,
  p_world_id text
)
returns table (kind text, tickets smallint, item_id text, streak integer)
language sql
volatile
security definer
set search_path = ''
as $$
  select * from public.daily_quest_claim_for(
    p_device_id, null, p_quest_kind, p_subject, p_world_id
  );
$$;

revoke all on function
  public.daily_quest_claim_for(uuid, uuid, text, text, text),
  public.my_daily_quest_claim(text, text, text),
  public.daily_quest_claim(uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.my_daily_quest_claim(text, text, text)
  to authenticated;
grant execute on function public.daily_quest_claim(uuid, text, text, text)
  to service_role;
