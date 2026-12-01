-- フレンド機能 F1：フレンドコード・申請・承認・断る・やめる・ブロック。
-- ログインした人だけが使う。端末の列は持たないので、claim_device_records は変えない。
-- 本人も表を直接は読み書きできない（RLS は有効にし、ポリシーは作らない）。すべて my_friend_* 関数を通す。
--   ・断った申請を、申請した人には「承認待ち」に見せるため（表を読めると状態が分かってしまう）。
--   ・相手の利用者IDを画面に出さないため（申請とフレンドは、行の番号で指す）。
-- 関数を所有者の権限（security definer）で動かす理由：相手のコード・名前・行を、本人に表を見せずに扱うため。
-- 本人は auth.uid() で決める。値は src/domain/friends.ts と合わせる。

-- ---- フレンドコード ----
create table public.friend_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null
    constraint friend_codes_code_key unique
    constraint friend_codes_code_check check (code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$'),
  created_at timestamptz not null default now()
);

-- ---- 申請とフレンド ----
-- 2人の組を1行にする（user_a < user_b）。
-- declined は、申請された人が断った印。申請した人には pending と同じに見せる。
create table public.friend_links (
  id bigint generated always as identity primary key,
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  requested_by uuid not null,
  status text not null default 'pending'
    constraint friend_links_status_check check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint friend_links_order_check check (user_a < user_b),
  constraint friend_links_requester_check check (requested_by in (user_a, user_b)),
  constraint friend_links_accepted_check
    check ((status = 'accepted') = (accepted_at is not null)),
  constraint friend_links_pair_key unique (user_a, user_b)
);
create index friend_links_user_b_idx on public.friend_links (user_b);

-- ---- ブロック ----
create table public.friend_blocks (
  id bigint generated always as identity primary key,
  blocker uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint friend_blocks_self_check check (blocker <> blocked),
  constraint friend_blocks_pair_key unique (blocker, blocked)
);
create index friend_blocks_blocked_idx on public.friend_blocks (blocked);

-- ---- コードで申請した記録（総当たりを防ぐ回数の上限に使う。見つからなかった分も残す） ----
create table public.friend_code_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index friend_code_attempts_user_idx
  on public.friend_code_attempts (user_id, created_at);

alter table public.friend_codes enable row level security;
alter table public.friend_links enable row level security;
alter table public.friend_blocks enable row level security;
alter table public.friend_code_attempts enable row level security;
revoke all on public.friend_codes, public.friend_links, public.friend_blocks,
  public.friend_code_attempts
  from public, anon, authenticated, service_role;

-- ---- 内側で使う関数（だれにも直接は呼ばせない） ----

-- 新しいコード。gen_random_uuid は暗号に使える乱数から作られ、先頭の1バイトはすべて乱数。
-- 31種で割り切れる 248 未満だけを使い、文字の出やすさをそろえる。
create function public.friend_code_new()
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_chars constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text := '';
  v_byte integer;
begin
  while char_length(v_code) < 8 loop
    v_byte := get_byte(uuid_send(gen_random_uuid()), 0);
    if v_byte < 248 then
      v_code := v_code || substr(v_chars, v_byte % 31 + 1, 1);
    end if;
  end loop;
  return v_code;
end;
$$;

-- 2人のフレンドの人数や申請を同時に変えても上限を超えないよう、利用者ごとに順番に処理する。
-- いつも IDの小さい方から押さえて、互いに待ち合う（デッドロック）のを防ぐ。
create function public.friend_lock(p_one uuid, p_two uuid)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('friend:' || least(p_one, p_two)::text, 0));
  if p_one <> p_two then
    perform pg_advisory_xact_lock(
      hashtextextended('friend:' || greatest(p_one, p_two)::text, 0)
    );
  end if;
end;
$$;

create function public.friend_count(p_user uuid)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*) from public.friend_links l
  where (l.user_a = p_user or l.user_b = p_user) and l.status = 'accepted';
$$;

-- 主人公の名前を決めていなければ、フレンド機能を使えない。
create function public.friend_require_name(p_user uuid)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_user is null then
    raise exception 'not_signed_in';
  end if;
  if not exists (
    select 1 from public.user_settings s
    where s.user_id = p_user and s.hero_name is not null
  ) then
    raise exception 'no_name';
  end if;
end;
$$;

-- ---- 本人が呼ぶ関数 ----

-- 自分のコード。なければ作る。p_renew なら作り直す（古いコードは使えなくなる）。
create function public.my_friend_code(p_renew boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_code text;
begin
  perform public.friend_require_name(v_me);
  select c.code into v_code from public.friend_codes c where c.user_id = v_me;
  if v_code is not null and not p_renew then
    return v_code;
  end if;
  loop
    v_code := public.friend_code_new();
    begin
      if exists (select 1 from public.friend_codes c where c.user_id = v_me) then
        update public.friend_codes c
        set code = v_code, created_at = now()
        where c.user_id = v_me;
      else
        insert into public.friend_codes (user_id, code) values (v_me, v_code);
      end if;
      return v_code;
    exception when unique_violation then
      -- ほかの人と同じコードになったら、作り直す（ほとんど起きない）。
      null;
    end;
  end loop;
end;
$$;

-- コードで申請する。結果：
--   sent（申請した）・accepted（相手からも申請があったので、フレンドになった）・
--   not_found（コードがない。ブロックしている・されている相手も同じ）・self（自分のコード）・
--   already（申請済み）・friends（もうフレンド）・too_many（フレンドか、承認待ちの申請が上限）
-- 見つからなかった分も回数に数えるため、例外ではなく結果を返す（例外だと記録も取り消される）。
create function public.my_friend_request(p_code text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_other uuid;
  v_link public.friend_links%rowtype;
begin
  perform public.friend_require_name(v_me);

  -- 総当たりを防ぐ。1日（24時間）30回まで。
  perform pg_advisory_xact_lock(hashtextextended('friend_attempt:' || v_me::text, 0));
  if (
    select count(*) from public.friend_code_attempts a
    where a.user_id = v_me and a.created_at >= now() - interval '1 day'
  ) >= 30 then
    raise exception 'row_limit';
  end if;
  insert into public.friend_code_attempts (user_id) values (v_me);

  select c.user_id into v_other from public.friend_codes c where c.code = p_code;
  if v_other is null then
    return 'not_found';
  end if;
  if v_other = v_me then
    return 'self';
  end if;
  if exists (
    select 1 from public.friend_blocks b
    where (b.blocker = v_me and b.blocked = v_other)
       or (b.blocker = v_other and b.blocked = v_me)
  ) then
    return 'not_found';
  end if;

  perform public.friend_lock(v_me, v_other);
  select * into v_link from public.friend_links l
  where l.user_a = least(v_me, v_other) and l.user_b = greatest(v_me, v_other);
  if found then
    if v_link.status = 'accepted' then
      return 'friends';
    end if;
    if v_link.requested_by = v_me then
      return 'already';
    end if;
    -- 相手からの申請（自分が断ったものも含む）があれば、承認してフレンドになる。
    if public.friend_count(v_me) >= 100 or public.friend_count(v_other) >= 100 then
      return 'too_many';
    end if;
    update public.friend_links l
    set status = 'accepted', accepted_at = now()
    where l.id = v_link.id;
    return 'accepted';
  end if;

  if public.friend_count(v_me) >= 100 or (
    select count(*) from public.friend_links l
    where l.requested_by = v_me and l.status <> 'accepted'
  ) >= 30 then
    return 'too_many';
  end if;
  insert into public.friend_links (user_a, user_b, requested_by)
  values (least(v_me, v_other), greatest(v_me, v_other), v_me);
  return 'sent';
end;
$$;

-- 届いた申請に答える。結果：accepted・declined・not_found（もうない）・too_many（どちらかが上限）
create function public.my_friend_respond(p_link_id bigint, p_accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_link public.friend_links%rowtype;
begin
  perform public.friend_require_name(v_me);
  select * into v_link from public.friend_links l
  where l.id = p_link_id and v_me in (l.user_a, l.user_b)
    and l.requested_by <> v_me and l.status = 'pending';
  if not found then
    return 'not_found';
  end if;
  perform public.friend_lock(v_link.user_a, v_link.user_b);

  if not p_accept then
    update public.friend_links l set status = 'declined'
    where l.id = p_link_id and l.status = 'pending';
    return case when found then 'declined' else 'not_found' end;
  end if;
  if public.friend_count(v_link.user_a) >= 100 or public.friend_count(v_link.user_b) >= 100 then
    return 'too_many';
  end if;
  update public.friend_links l set status = 'accepted', accepted_at = now()
  where l.id = p_link_id and l.status = 'pending';
  return case when found then 'accepted' else 'not_found' end;
end;
$$;

-- フレンドをやめる・送った申請を取り消す。届いた申請は消せない（断るかブロックする）。
create function public.my_friend_remove(p_link_id bigint)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  delete from public.friend_links l
  where l.id = p_link_id and v_me in (l.user_a, l.user_b)
    and (l.status = 'accepted' or l.requested_by = v_me);
  return found;
end;
$$;

-- 相手をブロックする（フレンド・届いた申請・送った申請のどれからでも）。つながりは消え、相手には知らせない。
create function public.my_friend_block(p_link_id bigint)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_link public.friend_links%rowtype;
  v_other uuid;
begin
  select * into v_link from public.friend_links l
  where l.id = p_link_id and v_me in (l.user_a, l.user_b);
  if not found then
    return false;
  end if;
  v_other := case when v_link.user_a = v_me then v_link.user_b else v_link.user_a end;
  perform public.friend_lock(v_me, v_other);
  if (select count(*) from public.friend_blocks b where b.blocker = v_me) >= 500 then
    raise exception 'row_limit';
  end if;
  delete from public.friend_links l where l.id = p_link_id;
  insert into public.friend_blocks (blocker, blocked) values (v_me, v_other)
  on conflict (blocker, blocked) do nothing;
  return true;
end;
$$;

create function public.my_friend_unblock(p_block_id bigint)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  delete from public.friend_blocks b where b.id = p_block_id and b.blocker = v_me;
  return found;
end;
$$;

-- フレンド・届いた申請・送った申請。相手は行の番号と主人公の名前だけで示す。
-- 自分が断った申請は出さない。自分の申請が断られていても outgoing のまま出す。
create function public.my_friend_list()
returns table (link_id bigint, state text, name text, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    l.id,
    case
      when l.status = 'accepted' then 'friend'
      when l.requested_by = (select auth.uid()) then 'outgoing'
      else 'incoming'
    end,
    s.hero_name,
    coalesce(l.accepted_at, l.created_at)
  from public.friend_links l
  left join public.user_settings s
    on s.user_id = case when l.user_a = (select auth.uid()) then l.user_b else l.user_a end
  where (select auth.uid()) in (l.user_a, l.user_b)
    and not (l.status = 'declined' and l.requested_by <> (select auth.uid()))
  order by coalesce(l.accepted_at, l.created_at) desc, l.id desc;
$$;

create function public.my_friend_blocks()
returns table (block_id bigint, name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, s.hero_name, b.created_at
  from public.friend_blocks b
  left join public.user_settings s on s.user_id = b.blocked
  where b.blocker = (select auth.uid())
  order by b.created_at desc, b.id desc;
$$;

revoke all on function
  public.friend_code_new(),
  public.friend_lock(uuid, uuid),
  public.friend_count(uuid),
  public.friend_require_name(uuid),
  public.my_friend_code(boolean),
  public.my_friend_request(text),
  public.my_friend_respond(bigint, boolean),
  public.my_friend_remove(bigint),
  public.my_friend_block(bigint),
  public.my_friend_unblock(bigint),
  public.my_friend_list(),
  public.my_friend_blocks()
  from public, anon, authenticated, service_role;
grant execute on function
  public.my_friend_code(boolean),
  public.my_friend_request(text),
  public.my_friend_respond(bigint, boolean),
  public.my_friend_remove(bigint),
  public.my_friend_block(bigint),
  public.my_friend_unblock(bigint),
  public.my_friend_list(),
  public.my_friend_blocks()
  to authenticated;
