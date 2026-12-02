-- お問い合わせ・ご要望。未ログインの端末からも、ログインした人からも送れる。
-- 送った人は、足すことしかできない。本文やメールは読めない。上限を数えるための番号・日時だけ、本人の分を読める。
-- 管理者は Supabase の管理画面で、status = 'new' を新しい順に見て、status と admin_note を書き換える。
-- 上限：持ち主（端末か利用者）ごとに24時間で5件、全体でも24時間で200件まで。
-- 値は src/domain/support.ts と合わせる。

create table public.support_messages (
  id bigint generated always as identity primary key,
  device_id uuid,
  user_id uuid references auth.users (id) on delete cascade,
  kind text not null
    constraint support_messages_kind_check check (kind in ('bug', 'request', 'other')),
  body text not null
    constraint support_messages_body_check
      check (char_length(body) between 1 and 1000 and btrim(body, E' \t\r\n') <> ''),
  -- 返信が要るときだけの、返信先。
  reply_email text
    constraint support_messages_reply_email_check check (
      char_length(reply_email) <= 254
      and reply_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    ),
  -- 送った画面の場所（例：/account）。不具合を調べるため。
  page text
    constraint support_messages_page_check
      check (char_length(page) <= 100 and page ~ '^/[a-z0-9/_-]*$'),
  status text not null default 'new'
    constraint support_messages_status_check check (status in ('new', 'in_progress', 'done')),
  -- 管理者のメモ。
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_messages_one_owner check (num_nonnulls(device_id, user_id) = 1)
);

-- 管理画面で「未対応を新しい順に」見るため。上限を数えるため。
create index support_messages_status_idx on public.support_messages (status, created_at desc);
create index support_messages_user_idx on public.support_messages (user_id, created_at);
create index support_messages_device_idx on public.support_messages (device_id, created_at);

alter table public.support_messages enable row level security;
revoke all on public.support_messages
  from public, anon, authenticated, service_role;

-- ログインした人は、本人の分を足すだけ。状態とメモは入れられない（最初は new）。
create policy support_messages_insert_own on public.support_messages
  for insert to authenticated
  with check (user_id = (select auth.uid()));
grant insert (user_id, kind, body, reply_email, page)
  on public.support_messages to authenticated;
-- 未ログインの端末の分は、サーバーが端末IDで足す。
grant insert (device_id, kind, body, reply_email, page)
  on public.support_messages to service_role;

-- 上限のトリガーは、送った人の権限で件数を数える。
-- そのため、数えるのに要る列（番号・持ち主・日時）だけを、本人の行だけ読めるようにする。本文とメールは読めない。
create policy support_messages_select_own on public.support_messages
  for select to authenticated
  using (user_id = (select auth.uid()));
grant select (id, device_id, user_id, created_at)
  on public.support_messages to authenticated, service_role;

-- 持ち主ごとに、24時間で5件まで。
create trigger support_messages_limit before insert on public.support_messages
  for each row execute function public.enforce_row_limit('5', '1 day');

-- 端末IDは作り直せるので、全体でも24時間で200件まで（無料枠を使い切られないため）。
-- 全体の件数を数えるので、所有者の権限で動かす（送った人の権限では、本人の行しか見えない）。
create function public.enforce_support_total_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 同時に送られても超えないよう、順番に数える。
  perform pg_advisory_xact_lock(hashtextextended('support_messages:all', 0));
  if (
    select count(*) from public.support_messages s
    where s.created_at >= now() - interval '1 day'
  ) >= 200 then
    raise exception 'support_busy';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_support_total_limit()
  from public, anon, authenticated, service_role;

create trigger support_messages_total_limit before insert on public.support_messages
  for each row execute function public.enforce_support_total_limit();

-- 管理者が状態やメモを変えたら、変えた日時を残す。
create function public.touch_support_message()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_support_message()
  from public, anon, authenticated, service_role;

create trigger support_messages_touch before update on public.support_messages
  for each row execute function public.touch_support_message();
