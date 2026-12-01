import { FRIEND_LIMIT, parseLinkAction, parseRowId } from "@/domain/friends";
import {
  badRequest,
  isRowLimit,
  limitReached,
  notFound,
  readJson,
  serverError,
  success,
} from "@/lib/api-response";
import { friendProblem, resolveFriendUser } from "@/lib/friends-server";

type Context = RouteContext<"/api/friends/links/[id]">;

/** 届いた申請に答える・フレンドをやめる・送った申請を取り消す・ブロックする。 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;
  const linkId = parseRowId((await context.params).id);
  if (linkId === null) return badRequest("番号が正しくありません。");
  const input = parseLinkAction(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "フレンドの操作";
  const { db } = user.value;
  const gone = notFound("この申請やフレンドは、もうありません。画面を読み込み直してください。");
  try {
    switch (input.value) {
      case "accept":
      case "decline": {
        const { data, error } = await db.rpc("my_friend_respond", {
          p_link_id: linkId,
          p_accept: input.value === "accept",
        });
        const problem = friendProblem(error);
        if (problem !== null) return problem;
        if (error) return serverError(action, error);
        if (data === "not_found") return gone;
        if (data === "too_many") {
          return limitReached(`フレンドは${FRIEND_LIMIT}人までです。`);
        }
        return success({ result: data });
      }
      case "remove": {
        const { data, error } = await db.rpc("my_friend_remove", { p_link_id: linkId });
        if (error) return serverError(action, error);
        return data ? success({ result: "removed" }) : gone;
      }
      case "block": {
        const { data, error } = await db.rpc("my_friend_block", { p_link_id: linkId });
        if (isRowLimit(error)) return limitReached("これ以上ブロックできません。");
        if (error) return serverError(action, error);
        return data ? success({ result: "blocked" }) : gone;
      }
    }
  } catch (error) {
    return serverError(action, error);
  }
}
