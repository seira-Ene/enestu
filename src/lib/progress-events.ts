import type { ApiResult } from "./api-client";

/**
 * 学習・解答・説明・報酬の受け取りを保存できたときに、画面全体へ送る合図。
 * クエスト達成の通知バナーが、これを聞いて達成の様子を読み直す。
 */
export const PROGRESS_SAVED_EVENT = "enestu:progress-saved";

/** 保存できたら、合図を送る。結果はそのまま返す。 */
export async function announcingProgress<T>(saving: Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  const result = await saving;
  if (result.ok && typeof window !== "undefined") {
    window.dispatchEvent(new Event(PROGRESS_SAVED_EVENT));
  }
  return result;
}
