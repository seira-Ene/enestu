-- 管理②：メンテナンスモードとお知らせ。
-- 設定は1行だけ（id = 1）。だれでも read_app_status() で読める。書き換えは管理者の admin_set_status() だけ。
-- 表は、だれにも直接は読ませない（関数を通す）。
-- 関数を所有者の権限（security definer）で動かす理由：
--   表を直接見せずに、決まった列だけを全員（未ログインも）に見せるため。書き換えを管理者だけに限るため。

create table public.app_status (
  id smallint primary key default 1
    constraint app_status_single check (id = 1),
  maintenance boolean not null default false,
  -- 全画面の上に帯で出すお知らせ。メンテナンス中は、案内の画面にも出す。なければ null。
  notice text
    constraint app_status_notice_check
      check (char_length(notice) between 1 and 200 and btrim(notice, E' \t\r\n') <> ''),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

insert into public.app_status (id) values (1);

alter table public.app_status enable row level security;
revoke all on public.app_status
  from public, anon, authenticated, service_role;

-- 今の状態。未ログインの人も読める。
create function public.read_app_status()
returns table (maintenance boolean, notice text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.maintenance, s.notice, s.updated_at
  from public.app_status s
  where s.id = 1;
$$;

-- メンテナンスとお知らせを切り替える。お知らせが空なら null（帯を出さない）。管理者だけ。
create function public.admin_set_status(p_maintenance boolean, p_notice text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  update public.app_status s
  set maintenance = p_maintenance,
      notice = nullif(btrim(p_notice, E' \t\r\n'), ''),
      updated_at = now(),
      updated_by = (select auth.uid())
  where s.id = 1;
  return found;
end;
$$;

revoke all on function
  public.read_app_status(),
  public.admin_set_status(boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_app_status()
  to anon, authenticated, service_role;
grant execute on function public.admin_set_status(boolean, text)
  to authenticated;
