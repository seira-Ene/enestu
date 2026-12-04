"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import {
  formatFriendCode,
  friendName,
  friendShareUrl,
  normalizeFriendCode,
  requestMessage,
  type FriendLink,
  type FriendProfile,
  type LinkAction,
} from "@/domain/friends";
import { useActiveSession } from "@/lib/active-session";
import {
  actOnFriend,
  fetchBlocks,
  fetchFriendCode,
  fetchFriendProfiles,
  fetchFriends,
  sendFriendRequest,
  unblock,
} from "@/lib/friends-api";
import { useRemote, type Remote } from "@/lib/use-remote";
import { useAccount } from "./AccountProvider";
import {
  ALERT,
  HEADING,
  ITEM,
  PANEL,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  TEXT_INPUT,
} from "./form-styles";
import { ProfileDetails, WeekPanel } from "./FriendCards";
import { LoadingBlock } from "./LoadingBlock";
import { LoginForm } from "./LoginForm";
import { ScreenHeader } from "./ScreenHeader";
import { ScreenLayout } from "./ScreenLayout";
import { useSettings } from "./SettingsProvider";

/** フレンドの画面。使えるのはログインした人だけ。 */
export function FriendsScreen() {
  const { data } = useAccount();
  return (
    <ScreenLayout>
      <ScreenHeader title="フレンド" subtitle="仲間とつながる" />
      {data === null && <LoadingBlock />}
      {data?.kind === "guest" && <GuestNotice />}
      {data?.kind === "signed_in" && <FriendsBody />}
    </ScreenLayout>
  );
}

function GuestNotice() {
  const isTimerActive = useActiveSession() !== null;
  return (
    <section aria-labelledby="friends-login-title" className={PANEL}>
      <h2 id="friends-login-title" className={HEADING}>
        ログインすると使えます
      </h2>
      <p className="text-sm">
        フレンドコードを教え合うと、フレンドになれます。知らない人から勝手に追加されることはありません。
      </p>
      <p className="text-sm">
        共有リンクから来たときは、ログインしたあとに、もう一度リンクを開いてください。
      </p>
      <LoginForm isBlocked={isTimerActive} />
    </section>
  );
}

function FriendsBody() {
  const friends = useRemote(fetchFriends);
  const profiles = useRemote(fetchFriendProfiles);
  const hasName = (useSettings().data?.heroName ?? null) !== null;
  // つながりが変わったら、カードと今週のがんばりも読み直す。
  const reloadAll = useCallback(async () => {
    await Promise.all([friends.reload(), profiles.reload()]);
  }, [friends, profiles]);
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-5">
        {hasName ? <MyCodePanel /> : <NameNeeded />}
        {hasName && <RequestPanel onChanged={reloadAll} />}
        <WeekPanel remote={profiles} />
      </div>
      <div className="flex flex-col gap-5">
        <FriendListPanel remote={friends} profiles={profiles.data} onChanged={reloadAll} />
        <BlockPanel onUnblocked={reloadAll} />
      </div>
    </div>
  );
}

function NameNeeded() {
  return (
    <section aria-labelledby="friends-name-title" className={PANEL}>
      <h2 id="friends-name-title" className={HEADING}>
        フレンドコード
      </h2>
      <p className="text-sm">
        フレンドに見えるのは、主人公の名前だけです。先に名前を決めてください。
      </p>
      <Link href="/account#hero" className={SECONDARY_BUTTON}>
        主人公の名前を決める
      </Link>
    </section>
  );
}

function MyCodePanel() {
  const fetchCode = useCallback(() => fetchFriendCode(false), []);
  const { data: code, error, reload } = useRemote(fetchCode);
  const [renewed, setRenewed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const current = renewed ?? code;

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(done);
    } catch {
      setNotice("コピーできませんでした。長押しして選んでください。");
    }
  }

  async function renew() {
    if (
      !window.confirm(
        "コードを作り直しますか？\n今のコードと共有リンクは使えなくなります。フレンドはそのままです。",
      )
    ) {
      return;
    }
    setIsBusy(true);
    const result = await fetchFriendCode(true);
    if (result.ok) {
      setRenewed(result.value);
      setNotice("コードを作り直しました。");
    } else {
      setNotice(result.error);
    }
    setIsBusy(false);
  }

  return (
    <section aria-labelledby="friend-code-title" className={PANEL}>
      <h2 id="friend-code-title" className={HEADING}>
        あなたのフレンドコード
      </h2>
      {error !== null && (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p>{error}</p>
          <button type="button" onClick={() => void reload()} className="underline">
            もう一度読み込む
          </button>
        </div>
      )}
      {current === null && error === null && <LoadingBlock />}
      {current !== null && (
        <>
          <p
            data-friend-code={current}
            className="font-display text-center text-3xl tracking-widest text-primary tabular-nums"
          >
            {formatFriendCode(current)}
          </p>
          <p className="text-sm">
            教えた人だけが、あなたに申請できます。承認するまで、相手には何も見えません。
          </p>
          <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
            <button
              type="button"
              onClick={() => void copy(formatFriendCode(current), "コードをコピーしました。")}
              className={SECONDARY_BUTTON}
            >
              コードをコピー
            </button>
            <button
              type="button"
              onClick={() =>
                void copy(
                  friendShareUrl(window.location.origin, current),
                  "リンクをコピーしました。",
                )
              }
              className={SECONDARY_BUTTON}
            >
              リンクをコピー
            </button>
          </div>
          <button
            type="button"
            onClick={() => void renew()}
            disabled={isBusy}
            className="self-start text-sm underline disabled:opacity-50"
          >
            コードを作り直す
          </button>
        </>
      )}
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </section>
  );
}

function RequestPanel({ onChanged }: { onChanged: () => Promise<void> }) {
  const fromLink = useSearchParams().get("code") ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = typed ?? fromLink;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setError(null);
    const code = normalizeFriendCode(value);
    if (code === null) {
      setError("フレンドコードは、8文字の英数字で入れてください（例：K7QM-3XPA）。");
      return;
    }
    setIsSending(true);
    const result = await sendFriendRequest(code);
    if (result.ok) {
      const message = requestMessage(result.value);
      if (result.value === "sent" || result.value === "accepted") {
        setNotice(message);
        setTyped("");
        await onChanged();
      } else {
        setError(message);
      }
    } else {
      setError(result.error);
    }
    setIsSending(false);
  }

  return (
    <section aria-labelledby="friend-request-title" className={PANEL}>
      <h2 id="friend-request-title" className={HEADING}>
        コードで申請する
      </h2>
      <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm">相手のフレンドコード</span>
          <input
            value={value}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="K7QM-3XPA"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            className={`${TEXT_INPUT} font-display tracking-widest`}
          />
        </label>
        <button type="submit" disabled={isSending} className={PRIMARY_BUTTON}>
          申請する
        </button>
      </form>
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </section>
  );
}

/** 操作のあとの知らせ。 */
const DONE: Readonly<Record<LinkAction, string>> = {
  accept: "フレンドになりました！",
  decline: "申請を断りました。",
  remove: "取り消しました。",
  block: "ブロックしました。",
};

/** 確認してから行う操作。 */
function confirmText(action: LinkAction, link: FriendLink): string | null {
  const name = friendName(link.name);
  if (action === "block") {
    return `${name}さんをブロックしますか？\nつながりが消え、お互いに申請できなくなります。相手には知らせません。`;
  }
  if (action === "remove" && link.state === "friend") {
    return `${name}さんとのフレンドをやめますか？`;
  }
  return null;
}

function FriendListPanel({
  remote,
  profiles,
  onChanged,
}: {
  remote: Remote<FriendLink[]>;
  /** フレンドのカードの中身。読めるまでは null。 */
  profiles: readonly FriendProfile[] | null;
  onChanged: () => Promise<void>;
}) {
  const { data, error, reload } = remote;
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function act(link: FriendLink, action: LinkAction) {
    const question = confirmText(action, link);
    if (question !== null && !window.confirm(question)) return;
    setBusy(link.id);
    setNotice(null);
    setFailure(null);
    const result = await actOnFriend(link.id, action);
    if (result.ok) {
      setNotice(
        action === "remove" && link.state === "friend" ? "フレンドをやめました。" : DONE[action],
      );
    } else {
      setFailure(result.error);
    }
    await onChanged();
    setBusy(null);
  }

  const incoming = data?.filter((link) => link.state === "incoming") ?? [];
  const friends = data?.filter((link) => link.state === "friend") ?? [];
  const outgoing = data?.filter((link) => link.state === "outgoing") ?? [];
  const isBusy = (link: FriendLink) => busy === link.id;

  return (
    <section aria-labelledby="friend-list-title" className={PANEL}>
      <h2 id="friend-list-title" className={HEADING}>
        フレンド
      </h2>
      {error !== null && (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p>{error}</p>
          <button type="button" onClick={() => void reload()} className="underline">
            もう一度読み込む
          </button>
        </div>
      )}
      {data === null && error === null && <LoadingBlock />}
      {data !== null && (
        <>
          {incoming.length > 0 && (
            <LinkGroup label={`届いた申請（${incoming.length}件）`}>
              {incoming.map((link) => (
                <LinkRow key={link.id} link={link} note="申請が届いています">
                  <ActionButton
                    label="承認"
                    link={link}
                    busy={isBusy(link)}
                    primary
                    onClick={() => void act(link, "accept")}
                  />
                  <ActionButton
                    label="断る"
                    link={link}
                    busy={isBusy(link)}
                    onClick={() => void act(link, "decline")}
                  />
                  <ActionButton
                    label="ブロック"
                    link={link}
                    busy={isBusy(link)}
                    onClick={() => void act(link, "block")}
                  />
                </LinkRow>
              ))}
            </LinkGroup>
          )}
          <LinkGroup label={`フレンド（${friends.length}人）`}>
            {friends.length === 0 && (
              <li className="text-sm opacity-80">
                まだいません。コードを教え合って、申請してみましょう。
              </li>
            )}
            {friends.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                note={`${formatDate(link.since)}からフレンド`}
                profile={profiles?.find((profile) => profile.linkId === link.id) ?? null}
              >
                <ActionButton
                  label="やめる"
                  link={link}
                  busy={isBusy(link)}
                  onClick={() => void act(link, "remove")}
                />
                <ActionButton
                  label="ブロック"
                  link={link}
                  busy={isBusy(link)}
                  onClick={() => void act(link, "block")}
                />
              </LinkRow>
            ))}
          </LinkGroup>
          {outgoing.length > 0 && (
            <LinkGroup label={`送った申請（${outgoing.length}件）`}>
              {outgoing.map((link) => (
                <LinkRow key={link.id} link={link} note="承認を待っています">
                  <ActionButton
                    label="取り消す"
                    link={link}
                    busy={isBusy(link)}
                    onClick={() => void act(link, "remove")}
                  />
                </LinkRow>
              ))}
            </LinkGroup>
          )}
        </>
      )}
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {failure !== null && (
        <p role="alert" className={ALERT}>
          {failure}
        </p>
      )}
    </section>
  );
}

function LinkGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-bold">{label}</h3>
      <ul aria-label={label} className="flex flex-col gap-2">
        {children}
      </ul>
    </div>
  );
}

function LinkRow({
  link,
  note,
  profile = null,
  children,
}: {
  link: FriendLink;
  note: string;
  /** フレンドなら、カードの中身。 */
  profile?: FriendProfile | null;
  children: ReactNode;
}) {
  return (
    <li className={`${ITEM} flex flex-col gap-2`}>
      <div className="min-w-0">
        <p className="font-display text-lg break-words">{friendName(link.name)}</p>
        <p className="text-xs opacity-80">{note}</p>
      </div>
      {profile !== null && <ProfileDetails profile={profile} />}
      <div className="flex flex-wrap justify-end gap-2">{children}</div>
    </li>
  );
}

function ActionButton({
  label,
  link,
  busy,
  primary = false,
  onClick,
}: {
  label: string;
  link: FriendLink;
  busy: boolean;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={`${friendName(link.name)}さん：${label}`}
      className={`${primary ? "button-primary" : "button-secondary"} px-3 py-2 text-sm disabled:opacity-50`}
    >
      {label}
    </button>
  );
}

function BlockPanel({ onUnblocked }: { onUnblocked: () => Promise<void> }) {
  const { data, error, reload } = useRemote(fetchBlocks);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleUnblock(id: number, name: string | null) {
    if (!window.confirm(`${friendName(name)}さんのブロックを解除しますか？`)) return;
    const result = await unblock(id);
    setNotice(result.ok ? "ブロックを解除しました。" : result.error);
    await reload();
    await onUnblocked();
  }

  return (
    <section aria-labelledby="friend-block-title" className={PANEL}>
      <details>
        <summary id="friend-block-title" className="cursor-pointer font-display text-accent">
          ブロック中の人（{data?.length ?? "…"}）
        </summary>
        <div className="mt-3 flex flex-col gap-2">
          {error !== null && <p role="alert">{error}</p>}
          {data?.length === 0 && <p className="text-sm opacity-80">いません。</p>}
          <ul className="flex flex-col gap-2">
            {data?.map((block) => (
              <li key={block.id} className={`${ITEM} flex items-center justify-between gap-3`}>
                <span className="min-w-0 break-words">{friendName(block.name)}</span>
                <button
                  type="button"
                  onClick={() => void handleUnblock(block.id, block.name)}
                  aria-label={`${friendName(block.name)}さんのブロックを解除`}
                  className="button-secondary shrink-0 px-3 py-2 text-sm"
                >
                  解除
                </button>
              </li>
            ))}
          </ul>
        </div>
      </details>
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </section>
  );
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}
