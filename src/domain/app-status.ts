import { fail, type ParseResult } from "./validation";

/**
 * メンテナンスとお知らせ。値は supabase/migrations/20261213000000_add_app_status.sql と合わせる。
 */

export const NOTICE_MAX = 200;

export type AppStatus = {
  readonly maintenance: boolean;
  /** 全画面の上に帯で出すお知らせ。なければ null。 */
  readonly notice: string | null;
};

/** 画面が読む状態。見ている人が管理者かも添える。 */
export type AppStatusView = AppStatus & { readonly isAdmin: boolean };

export const NORMAL_STATUS: AppStatus = { maintenance: false, notice: null };

/** メンテナンス中に、保存の操作を断るときの知らせ。 */
export const MAINTENANCE_MESSAGE =
  "メンテナンス中のため、保存できません。終わってから、もう一度試してください。";

/** 保存の操作か（メンテナンス中は止める）。読むだけの操作は止めない。 */
export function isWriteMethod(method: string): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}

/** メンテナンス中でも、案内の画面にしない場所（お問い合わせとログインのアカウント画面、管理の画面）。 */
const OPEN_PATHS = ["/account", "/admin"] as const;

/** その画面を、メンテナンスの案内に置き換えるか。管理者は、いつもどおり使える。 */
export function showsMaintenanceScreen(path: string, view: AppStatusView): boolean {
  if (!view.maintenance || view.isAdmin) return false;
  return !OPEN_PATHS.some((open) => path === open || path.startsWith(`${open}/`));
}

export type StatusUpdate = { readonly maintenance: boolean; readonly notice: string };

export function parseStatusUpdate(body: unknown): ParseResult<StatusUpdate> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const { maintenance, notice }: Partial<Record<keyof StatusUpdate, unknown>> = body;
  if (typeof maintenance !== "boolean") return fail("メンテナンスの切り替えが正しくありません。");
  if (notice !== undefined && notice !== null && typeof notice !== "string") {
    return fail("お知らせの形式が正しくありません。");
  }
  const text = typeof notice === "string" ? notice.trim() : "";
  if (text.length > NOTICE_MAX) return fail(`お知らせは${NOTICE_MAX}文字以内で書いてください。`);
  // 帯に1行で出すので、改行などの制御文字は使わない。
  if ([...text].some((char) => (char.codePointAt(0) ?? 0) < 0x20 || char === "\u007f")) {
    return fail("お知らせは1行で書いてください。");
  }
  return { ok: true, value: { maintenance, notice: text } };
}
