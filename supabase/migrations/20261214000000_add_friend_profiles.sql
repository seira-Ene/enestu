-- フレンド機能 F2：フレンドのカードと今週のがんばり、フレンドに見せる項目の設定。
-- 見せる項目は user_settings に持つ（最初はすべて見せる）。本人だけが、自分の行を書き換えられる。
-- 相手の記録は、my_friend_profiles() だけが、承認済みのフレンドについて、見せてよい項目だけ返す。
-- 関数を所有者の権限（security definer）で動かす理由：
--   ほかの人の学習記録・設定は、本人の権限（RLS）では読めないため。返す人と項目を、関数の中で絞る。
-- 日の区切りは朝4時（daily_day）。今週は、月曜の朝4時から。

alter table public.user_settings
  add column friend_show_world boolean not null default true,
  add column friend_show_level boolean not null default true,
  add column friend_show_today boolean not null default true,
  add column friend_show_streak boolean not null default true,
  add column friend_show_week boolean not null default true;

grant update (
  friend_show_world,
  friend_show_level,
  friend_show_today,
  friend_show_streak,
  friend_show_week
) on public.user_settings to authenticated;

-- 自分と、承認済みのフレンド。相手が隠した項目は null。自分の項目は、いつもすべて返す。
-- レベルは、合計（学習秒数・正解数・素材の経験値）から、アプリが計算する。
create function public.my_friend_profiles()
returns table (
  link_id bigint,
  is_me boolean,
  name text,
  world_id text,
  title_id text,
  study_seconds bigint,
  correct_count bigint,
  material_xp bigint,
  today_seconds bigint,
  streak integer,
  week_seconds bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select (select auth.uid()) as id
  ),
  people as (
    select null::bigint as link_id, true as is_me, m.id as user_id
    from me m
    where m.id is not null
    union all
    select l.id, false, case when l.user_a = m.id then l.user_b else l.user_a end
    from public.friend_links l, me m
    where l.status = 'accepted' and m.id in (l.user_a, l.user_b)
  ),
  week as (
    select date_trunc('week', public.daily_day(now()))::date as monday
  ),
  shown as (
    select
      p.link_id,
      p.is_me,
      p.user_id,
      s.hero_name,
      s.world_id,
      s.title_id,
      p.is_me or coalesce(s.friend_show_world, true) as show_world,
      p.is_me or coalesce(s.friend_show_level, true) as show_level,
      p.is_me or coalesce(s.friend_show_today, true) as show_today,
      p.is_me or coalesce(s.friend_show_streak, true) as show_streak,
      p.is_me or coalesce(s.friend_show_week, true) as show_week
    from people p
    left join public.user_settings s on s.user_id = p.user_id
  )
  select
    v.link_id,
    v.is_me,
    v.hero_name,
    case when v.show_world then v.world_id end,
    case when v.show_level then v.title_id end,
    case when v.show_level then (
      select coalesce(sum(x.duration_seconds), 0)::bigint
      from public.study_logs x where x.user_id = v.user_id
    ) end,
    case when v.show_level then (
      select count(*) from public.answer_logs a
      where a.user_id = v.user_id and a.is_correct
    ) end,
    case when v.show_level then (
      select coalesce(sum(e.xp), 0)::bigint
      from public.material_exchanges e where e.user_id = v.user_id
    ) end,
    case when v.show_today then d.study_seconds end,
    case when v.show_streak then d.streak end,
    case when v.show_week then (
      select coalesce(sum(x.duration_seconds), 0)::bigint
      from public.study_logs x, week w
      where x.user_id = v.user_id and public.daily_day(x.created_at) >= w.monday
    ) end
  from shown v
  left join lateral public.daily_status_of(null, v.user_id) d on true
  order by v.is_me desc, v.hero_name nulls last, v.link_id;
$$;

revoke all on function public.my_friend_profiles()
  from public, anon, authenticated, service_role;
grant execute on function public.my_friend_profiles() to authenticated;
