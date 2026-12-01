import { badRequest, readJson, serverError, success } from "@/lib/api-response";
import { friendProblem, resolveFriendUser } from "@/lib/friends-server";

/** 自分のフレンドコードを返す。なければ作る。renew なら作り直す（古いコードは使えなくなる）。 */
export async function POST(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;

  const body = await readJson(request);
  const renew =
    typeof body === "object" && body !== null && "renew" in body ? body.renew : undefined;
  if (typeof renew !== "boolean") return badRequest("送信内容の形式が正しくありません。");

  const action = "フレンドコードの読み込み";
  try {
    const { data, error } = await user.value.db.rpc("my_friend_code", { p_renew: renew });
    const problem = friendProblem(error);
    if (problem !== null) return problem;
    if (error) return serverError(action, error);
    return success({ code: data });
  } catch (error) {
    return serverError(action, error);
  }
}
