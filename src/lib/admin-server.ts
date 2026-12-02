import "server-only";
import { notFound, serverError } from "./api-response";
import type { UserOwner } from "./friends-server";
import { resolveOwner } from "./owner";

/** 管理者でない人には、管理の画面やAPIがあることを知らせない。 */
export function adminNotFound(): Response {
  return notFound("ページが見つかりません。");
}

/**
 * 管理者だけを通す。本人のトークンで is_admin を呼んで確かめる（秘密の鍵は使わない）。
 * データを読み書きする関数も、DBの中で管理者かを確かめ直す。
 */
export async function resolveAdmin(
  request: Request,
): Promise<{ ok: true; value: UserOwner } | { ok: false; response: Response }> {
  const owner = await resolveOwner(request);
  if (!owner.ok) return owner;
  if (owner.value.kind !== "user") return { ok: false, response: adminNotFound() };
  const { data, error } = await owner.value.db.rpc("is_admin");
  if (error) return { ok: false, response: serverError("管理者の確認", error) };
  if (data !== true) return { ok: false, response: adminNotFound() };
  return { ok: true, value: owner.value };
}
