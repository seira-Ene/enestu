import "server-only";
import { NORMAL_STATUS, type AppStatus } from "@/domain/app-status";
import type { Owner } from "./owner";

/** 状態を覚えておく長さ。毎回DBに聞かないため。切り替えが全員に届くまで、これだけかかる。 */
const CACHE_MS = 30_000;

let cached: { readonly value: AppStatus; readonly at: number } | null = null;

/**
 * メンテナンスとお知らせ。読めなければ、いつもどおり（メンテナンスでない）として扱う。
 * read_app_status は、未ログイン・ログイン中・サーバーの鍵のどれからでも呼べる。
 */
export async function readAppStatus(db: Pick<Owner["db"], "rpc">): Promise<AppStatus> {
  if (cached !== null && Date.now() - cached.at < CACHE_MS) return cached.value;
  try {
    const { data, error } = await db.rpc("read_app_status");
    if (error) throw error;
    const row = data[0];
    const value: AppStatus =
      row === undefined ? NORMAL_STATUS : { maintenance: row.maintenance, notice: row.notice };
    cached = { value, at: Date.now() };
    return value;
  } catch (error) {
    console.error("メンテナンスの状態の読み込みに失敗", error);
    return NORMAL_STATUS;
  }
}

/** 管理者が切り替えたら、すぐ読み直す（同じサーバーでは待たない）。 */
export function forgetAppStatus(): void {
  cached = null;
}
