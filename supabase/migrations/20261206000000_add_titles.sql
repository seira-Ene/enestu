-- E4a：称号をセットする。
-- title_id の形：rank:<世界線>:<1〜5>（レベルの称号）／item:<世界線>-ssr1（ガチャの称号）。
-- null なら、いちばん新しいレベルの称号を自動で出す。
-- 持っているかは、保存のときにAPIが確かめる。直接書き換えても、自分の画面に出るだけ。
-- 値は src/domain/titles.ts と合わせる。

alter table public.user_settings
  add column title_id text
    constraint user_settings_title_id_check check (
      title_id ~ '^(rank:(dungeon|otome|detective|live|cafe):[1-5]|item:(dungeon|otome|detective|live|cafe)-ssr1)$'
    );

grant update (title_id) on public.user_settings to authenticated;

-- ---- 引き継ぎに、称号を加える ----
-- アカウントに名前や称号がなければ、端末の値を写し、端末からは消す。
-- 同じ行を1つの文で2回は書き換えられないため、名前と称号はまとめて扱う。
-- 返す列とほかの動きは変えない。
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
