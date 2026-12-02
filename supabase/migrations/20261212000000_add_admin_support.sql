-- 管理①：管理者と、お問い合わせの一覧・対応。
-- 管理者は app_admins に入れた利用者だけ。Supabase の管理画面（SQL）で1行足して決める。
--   例：insert into public.app_admins (user_id) values ('<管理者の利用者ID>');
-- 管理者の操作は、本人のトークンで admin_* 関数を呼ぶ。関数の中で、呼んだ人が管理者かを確かめる。
-- 関数を所有者の権限（security definer）で動かす理由：
--   送った人には本文を読ませないまま（support_messages の権限は変えない）、管理者だけが読み書きできるようにするため。
-- 秘密の鍵（secret key）は使わない。

create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;
revoke all on public.app_admins
  from public, anon, authenticated, service_role;

-- 管理者のメモは、2000文字まで。
alter table public.support_messages
  add constraint support_messages_admin_note_check
    check (char_length(admin_note) <= 2000);

-- 呼んだ人が管理者か。画面が /admin を出すかどうかにも使う（本人のことしか分からない）。
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_admins a where a.user_id = (select auth.uid())
  );
$$;

-- お問い合わせを、新しい順に50件ずつ。p_status が null ならすべて、p_before_id より前を続きとして返す。
create function public.admin_support_list(p_status text, p_before_id bigint)
returns table (
  id bigint,
  kind text,
  body text,
  reply_email text,
  page text,
  status text,
  admin_note text,
  by_user boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  return query
    select s.id, s.kind, s.body, s.reply_email, s.page, s.status, s.admin_note,
           s.user_id is not null, s.created_at, s.updated_at
    from public.support_messages s
    where (p_status is null or s.status = p_status)
      and (p_before_id is null or s.id < p_before_id)
    order by s.id desc
    limit 50;
end;
$$;

-- 状態ごとの件数（絞り込みのタブに出す）。
create function public.admin_support_counts()
returns table (status text, count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  return query
    select s.status, count(*)
    from public.support_messages s
    group by s.status;
end;
$$;

-- 状態とメモを変える。メモが空なら null にする。行がなければ false。
create function public.admin_support_update(p_id bigint, p_status text, p_note text)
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
  update public.support_messages s
  set status = p_status, admin_note = nullif(btrim(p_note), '')
  where s.id = p_id;
  return found;
end;
$$;

revoke all on function
  public.is_admin(),
  public.admin_support_list(text, bigint),
  public.admin_support_counts(),
  public.admin_support_update(bigint, text, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.is_admin(),
  public.admin_support_list(text, bigint),
  public.admin_support_counts(),
  public.admin_support_update(bigint, text, text)
  to authenticated;
