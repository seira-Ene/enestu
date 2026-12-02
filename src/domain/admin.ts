import { SUPPORT_KINDS, type SupportKind } from "./support";
import { fail, type ParseResult } from "./validation";

/**
 * 管理者の画面と、お問い合わせの通知。
 * 値は supabase/migrations/20261212000000_add_admin_support.sql と合わせる。
 */

export const SUPPORT_STATUSES = [
  { id: "new", label: "未対応" },
  { id: "in_progress", label: "対応中" },
  { id: "done", label: "対応済み" },
] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number]["id"];

export const ADMIN_NOTE_MAX = 2000;
/** 一覧を1回に読む件数。 */
export const ADMIN_PAGE_SIZE = 50;

export function isSupportStatus(value: unknown): value is SupportStatus {
  return SUPPORT_STATUSES.some(({ id }) => id === value);
}

export function supportKindLabel(kind: string): string {
  return SUPPORT_KINDS.find(({ id }) => id === kind)?.label ?? kind;
}

export function supportStatusLabel(status: string): string {
  return SUPPORT_STATUSES.find(({ id }) => id === status)?.label ?? status;
}

/** 管理者が見るお問い合わせ1件。 */
export type AdminSupportMessage = {
  readonly id: number;
  readonly kind: string;
  readonly body: string;
  readonly replyEmail: string | null;
  readonly page: string | null;
  readonly status: SupportStatus;
  readonly adminNote: string | null;
  /** ログインした人が送ったか（false なら未ログインの端末）。 */
  readonly byUser: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type AdminSupportCounts = Readonly<Record<SupportStatus, number>>;

/** 一覧の絞り込み。URLの ?status= と ?before= から読む。形が違えば、その条件は付けない。 */
export function parseSupportFilter(params: URLSearchParams): {
  readonly status: SupportStatus | null;
  readonly before: number | null;
} {
  const status = params.get("status");
  const before = params.get("before") ?? "";
  return {
    status: isSupportStatus(status) ? status : null,
    before: /^[1-9]\d{0,15}$/.test(before) ? Number(before) : null,
  };
}

export type AdminSupportUpdate = { readonly status: SupportStatus; readonly note: string };

export function parseAdminSupportUpdate(body: unknown): ParseResult<AdminSupportUpdate> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const { status, note }: Partial<Record<keyof AdminSupportUpdate, unknown>> = body;
  if (!isSupportStatus(status)) return fail("状態が正しくありません。");
  if (note !== undefined && note !== null && typeof note !== "string") {
    return fail("メモの形式が正しくありません。");
  }
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length > ADMIN_NOTE_MAX) {
    return fail(`メモは${ADMIN_NOTE_MAX}文字以内で書いてください。`);
  }
  return { ok: true, value: { status, note: text } };
}

/** 通知を送る先の種類。Slack の Incoming Webhook か、それ以外（Discord）。 */
export function webhookKind(url: string): "discord" | "slack" | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  return parsed.hostname === "hooks.slack.com" ? "slack" : "discord";
}

/**
 * お問い合わせが届いたときの通知の中身。
 * 本文とメールアドレスは入れない（個人の情報を外のサービスへ出さないため）。中身は管理画面で見る。
 */
export function supportNotification(
  kind: SupportKind,
  byUser: boolean,
  adminUrl: string,
  target: "discord" | "slack",
): Record<string, string> {
  const text = `📮 新しいお問い合わせ：${supportKindLabel(kind)}（${byUser ? "ログインした人" : "未ログインの端末"}から）\n管理画面：${adminUrl}`;
  return target === "slack" ? { text } : { content: text };
}
