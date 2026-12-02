import "server-only";
import { supportNotification, webhookKind } from "@/domain/admin";
import type { SupportKind } from "@/domain/support";

/** 通知を待つ長さ。届かなくても、お問い合わせの保存は成功のままにする。 */
const NOTIFY_TIMEOUT_MS = 3000;

/**
 * お問い合わせが届いたことを、管理者の Discord か Slack へ知らせる。
 * 送り先は環境変数 SUPPORT_NOTIFY_WEBHOOK_URL（秘密の値）。なければ何もしない。
 * 送り先の URL と本文は、ログに出さない。
 */
export async function notifySupport(
  kind: SupportKind,
  byUser: boolean,
  adminUrl: string,
): Promise<void> {
  const url = process.env.SUPPORT_NOTIFY_WEBHOOK_URL;
  if (url === undefined || url === "") return;
  const target = webhookKind(url);
  if (target === null) {
    console.error("お問い合わせの通知先の形が正しくありません");
    return;
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(supportNotification(kind, byUser, adminUrl, target)),
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    if (!response.ok) console.error("お問い合わせの通知に失敗", response.status);
  } catch (error) {
    // エラーの文に URL が入ることがあるので、種類だけを残す。
    console.error("お問い合わせの通知に失敗", error instanceof Error ? error.name : "不明");
  }
}
