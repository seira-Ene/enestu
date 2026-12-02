import { fail, type ParseResult } from "./validation";

/**
 * お問い合わせ・ご要望。値は supabase/migrations/20261211000000_add_support_messages.sql と合わせる。
 * 未ログインの端末からも、ログインした人からも送れる。送った人は、あとから読めない。
 */

export const SUPPORT_KINDS = [
  { id: "bug", label: "不具合の報告" },
  { id: "request", label: "ご要望・アイデア" },
  { id: "other", label: "その他" },
] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number]["id"];

export const SUPPORT_BODY_MAX = 1000;
export const SUPPORT_EMAIL_MAX = 254;
/** 1人（未ログインなら1端末）が、24時間に送れる件数。 */
export const SUPPORT_DAILY_LIMIT = 5;
/** 全体で、24時間に受け付ける件数。 */
export const SUPPORT_TOTAL_DAILY_LIMIT = 200;
/** 全体の上限に達したときに、DBが返す文。 */
export const SUPPORT_BUSY_MESSAGE = "support_busy";

export type SupportInput = {
  readonly kind: SupportKind;
  readonly body: string;
  /** 返信先。書かなければ null。 */
  readonly replyEmail: string | null;
  /** 送った画面の場所。分からなければ null。 */
  readonly page: string | null;
};

/** 改行とタブ以外の制御文字があるか。 */
function hasControl(text: string): boolean {
  return [...text].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return (code < 0x20 && !"\n\r\t".includes(char)) || code === 0x7f;
  });
}
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PAGE = /^\/[a-z0-9/_-]*$/;

export function parseSupportInput(body: unknown): ParseResult<SupportInput> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const fields: Partial<Record<keyof SupportInput, unknown>> = body;
  const kind = SUPPORT_KINDS.find(({ id }) => id === fields.kind)?.id;
  if (kind === undefined) return fail("お問い合わせの種類を選んでください。");

  if (typeof fields.body !== "string") return fail("内容を書いてください。");
  const text = fields.body.trim();
  if (text === "") return fail("内容を書いてください。");
  if (text.length > SUPPORT_BODY_MAX) {
    return fail(`内容は${SUPPORT_BODY_MAX}文字以内で書いてください。`);
  }
  if (hasControl(text)) return fail("内容に使えない文字が含まれています。");

  const { replyEmail } = fields;
  if (replyEmail !== undefined && replyEmail !== null && typeof replyEmail !== "string") {
    return fail("返信用のメールアドレスの形式が正しくありません。");
  }
  const email = typeof replyEmail === "string" ? replyEmail.trim() : "";
  if (email !== "" && (email.length > SUPPORT_EMAIL_MAX || !EMAIL.test(email))) {
    return fail("返信用のメールアドレスの形式が正しくありません。");
  }

  // 送った画面の場所は、調べるための手がかり。形が違えば、送るのは止めずに捨てる。
  const page =
    typeof fields.page === "string" && fields.page.length <= 100 && PAGE.test(fields.page)
      ? fields.page
      : null;

  return { ok: true, value: { kind, body: text, replyEmail: email === "" ? null : email, page } };
}
