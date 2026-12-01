import "server-only";
import { heroNameRequired, loginRequired } from "./api-response";
import { resolveOwner, type Owner } from "./owner";

export type UserOwner = Extract<Owner, { kind: "user" }>;

/** フレンド機能はログインした人だけ。そうでなければ、返す応答を渡す。 */
export async function resolveFriendUser(
  request: Request,
): Promise<{ ok: true; value: UserOwner } | { ok: false; response: Response }> {
  const owner = await resolveOwner(request);
  if (!owner.ok) return owner;
  if (owner.value.kind !== "user") return { ok: false, response: loginRequired() };
  return { ok: true, value: owner.value };
}

/** DBの関数が、主人公の名前がないと断ったときの応答。ほかは null。 */
export function friendProblem(error: { message?: string } | null): Response | null {
  return error?.message === "no_name" ? heroNameRequired() : null;
}
