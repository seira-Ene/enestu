import { fail, type ParseResult } from "./validation";

/**
 * フレンド機能の決まり。値は supabase/migrations/20261210000000_add_friends.sql と合わせる。
 * 使えるのはログインした人だけ。相手は行の番号と主人公の名前だけで示す。
 */

/** コードに使う文字。読み間違えやすい 0・O・1・I・L は使わない。 */
export const FRIEND_CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const FRIEND_CODE_LENGTH = 8;

/** フレンドの人数の上限。 */
export const FRIEND_LIMIT = 100;
/** 承認されていない、送った申請の上限。 */
export const PENDING_REQUEST_LIMIT = 30;
/** コードで申請できる回数（24時間）。見つからなかった分も数える。 */
export const FRIEND_ATTEMPT_DAILY_LIMIT = 30;
/** ブロックできる人数。 */
export const BLOCK_LIMIT = 500;

/** 入力されたコードを、DBに送る形（8文字の大文字）にする。形が違えば null。 */
export function normalizeFriendCode(input: string): string | null {
  const code = input.normalize("NFKC").toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== FRIEND_CODE_LENGTH) return null;
  return [...code].every((char) => FRIEND_CODE_CHARS.includes(char)) ? code : null;
}

/** 見せる形。4文字ずつハイフンで区切る（K7QM-3XPA）。 */
export function formatFriendCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** 共有用のリンク。開くと、申請の欄にコードが入る。 */
export function friendShareUrl(origin: string, code: string): string {
  return `${origin}/friends?code=${encodeURIComponent(formatFriendCode(code))}`;
}

export const FRIEND_STATES = ["friend", "incoming", "outgoing"] as const;
export type FriendState = (typeof FRIEND_STATES)[number];

/** フレンドか申請の1件。id は行の番号（相手の利用者IDは出さない）。 */
export type FriendLink = {
  readonly id: number;
  readonly state: FriendState;
  /** 相手の主人公の名前。消していれば null。 */
  readonly name: string | null;
  /** フレンドになった日時か、申請した日時。 */
  readonly since: string;
};

export type FriendBlock = {
  readonly id: number;
  readonly name: string | null;
  readonly blockedAt: string;
};

export function friendName(name: string | null): string {
  return name ?? "名前のない主人公";
}

/** 届いた申請の数（ホームの印に使う）。 */
export function incomingCount(links: readonly FriendLink[]): number {
  return links.filter((link) => link.state === "incoming").length;
}

export const REQUEST_RESULTS = [
  "sent",
  "accepted",
  "not_found",
  "self",
  "already",
  "friends",
  "too_many",
] as const;
export type RequestResult = (typeof REQUEST_RESULTS)[number];

export function isRequestResult(value: unknown): value is RequestResult {
  return REQUEST_RESULTS.some((result) => result === value);
}

/** 申請の結果の知らせ。 */
export function requestMessage(result: RequestResult): string {
  switch (result) {
    case "sent":
      return "申請しました。相手が承認すると、フレンドになります。";
    case "accepted":
      return "相手からも申請が届いていたので、フレンドになりました！";
    case "not_found":
      return "そのコードの人は見つかりませんでした。コードを確かめてください。";
    case "self":
      return "これは、あなたのコードです。";
    case "already":
      return "もう申請しています。相手の承認を待ってください。";
    case "friends":
      return "もうフレンドです。";
    case "too_many":
      return `フレンドは${FRIEND_LIMIT}人まで、承認待ちの申請は${PENDING_REQUEST_LIMIT}件までです。`;
  }
}

export const LINK_ACTIONS = ["accept", "decline", "remove", "block"] as const;
export type LinkAction = (typeof LINK_ACTIONS)[number];

export function parseFriendRequest(body: unknown): ParseResult<{ readonly code: string }> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const { code }: { code?: unknown } = body;
  const normalized = typeof code === "string" ? normalizeFriendCode(code) : null;
  if (normalized === null) {
    return fail(`フレンドコードは、${FRIEND_CODE_LENGTH}文字の英数字で入れてください。`);
  }
  return { ok: true, value: { code: normalized } };
}

export function parseLinkAction(body: unknown): ParseResult<LinkAction> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const { action }: { action?: unknown } = body;
  const found = LINK_ACTIONS.find((item) => item === action);
  return found === undefined ? fail("操作の種類が正しくありません。") : { ok: true, value: found };
}

/** URLの行の番号。正の整数でなければ null。 */
export function parseRowId(value: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

/** フレンドに見せる項目。DBの user_settings の friend_show_* と合わせる。最初はすべて見せる。 */
export const VISIBILITY_ITEMS = [
  { key: "world", label: "世界線" },
  { key: "level", label: "レベルと称号" },
  { key: "today", label: "今日の学習時間" },
  { key: "streak", label: "連続日数" },
  { key: "week", label: "今週の学習時間" },
] as const;
export type VisibilityKey = (typeof VISIBILITY_ITEMS)[number]["key"];
export type FriendVisibility = Readonly<Record<VisibilityKey, boolean>>;

export const ALL_VISIBLE: FriendVisibility = {
  world: true,
  level: true,
  today: true,
  streak: true,
  week: true,
};

export function parseVisibility(body: unknown): ParseResult<FriendVisibility> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const fields: Partial<Record<VisibilityKey, unknown>> = body;
  const entries = VISIBILITY_ITEMS.map(({ key }) => [key, fields[key]] as const);
  if (entries.some(([, value]) => typeof value !== "boolean")) {
    return fail("見せる項目の形式が正しくありません。");
  }
  return { ok: true, value: Object.fromEntries(entries) as FriendVisibility };
}

/**
 * フレンドのカード（自分の分も含む）。隠された項目は null。
 * レベルはサーバーが合計から計算し、合計そのものは返さない。
 */
export type FriendProfile = {
  /** 自分なら null。 */
  readonly linkId: number | null;
  readonly isMe: boolean;
  readonly name: string | null;
  readonly world: string | null;
  readonly titleId: string | null;
  readonly level: number | null;
  readonly todaySeconds: number | null;
  readonly streak: number | null;
  readonly weekSeconds: number | null;
};

/**
 * 今週の棒の長さ（0〜100%）。並んだ中でいちばん多い人を100%にする。隠していれば null。
 * 並び順は変えない（多い順にしない。比べ合いにしないため）。
 */
export function weekBars(profiles: readonly FriendProfile[]): (number | null)[] {
  const most = Math.max(0, ...profiles.map(({ weekSeconds }) => weekSeconds ?? 0));
  return profiles.map(({ weekSeconds }) =>
    weekSeconds === null ? null : most === 0 ? 0 : (weekSeconds / most) * 100,
  );
}
