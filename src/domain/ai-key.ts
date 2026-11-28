import { fail, type ParseResult } from "./validation";

/**
 * 利用者が自分で用意するAIのAPIキー（BYOK）。
 * 今は Gemini だけに対応する。値は supabase/migrations の ai_keys・ai_requests と合わせる。
 */

export const AI_PROVIDERS = ["gemini"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/**
 * 1人1日に、AIを呼べる回数。
 * DBのトリガー（20261203000000_add_ai_keys.sql の enforce_ai_request_limit）と合わせる。
 * そのファイルのコメントには「src/domain/limits.ts」とあるが、値はここに置いている。
 */
export const AI_DAILY_LIMIT = 20;

/**
 * キーに使える文字。見える半角の文字だけ（空白・制御文字・全角は不可）。
 * キーは HTTP のヘッダー（x-goog-api-key）で送るため、半角でないと送れない。
 * 形は発行元によって変わるため、「AIza」で始まるかどうかなどは見ない。
 */
const KEY_CHARS = /^[\x21-\x7e]+$/;

/**
 * キーの長さ。末尾4文字を画面に出すので、短すぎるキーは断る（全部が見えてしまう）。
 * 長い方は、DBの暗号文の上限（1000文字）に収まるようにする。
 */
export const AI_KEY_MIN_LENGTH = 8;
export const AI_KEY_MAX_LENGTH = 200;

export type AiKeyInput = { readonly provider: AiProvider; readonly key: string };

export function parseAiKeyInput(body: unknown): ParseResult<AiKeyInput> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const { provider, key }: Partial<Record<keyof AiKeyInput, unknown>> = body;
  if (provider !== "gemini") return fail("対応していないサービスです。");
  if (typeof key !== "string") return fail("キーを入力してください。");
  const trimmed = key.trim();
  if (trimmed === "") return fail("キーを入力してください。");
  if (!KEY_CHARS.test(trimmed)) {
    return fail("キーに空白や使えない文字が入っています。コピーしたキーをそのまま貼り付けてください。");
  }
  if (trimmed.length < AI_KEY_MIN_LENGTH || trimmed.length > AI_KEY_MAX_LENGTH) {
    return fail(
      `キーの長さが正しくありません（${AI_KEY_MIN_LENGTH}〜${AI_KEY_MAX_LENGTH}文字）。`,
    );
  }
  return { ok: true, value: { provider, key: trimmed } };
}

/** 画面に出してよい、キーの末尾4文字。 */
export function keyLast4(key: string): string {
  return key.slice(-4);
}

/** 保存してあるキーの、画面に出してよい部分。 */
export type AiKeySummary = {
  readonly provider: AiProvider;
  readonly last4: string;
  readonly updatedAt: string;
};
