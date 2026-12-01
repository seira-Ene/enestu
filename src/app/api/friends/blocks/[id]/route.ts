import { parseRowId } from "@/domain/friends";
import { badRequest, notFound, serverError, success } from "@/lib/api-response";
import { resolveFriendUser } from "@/lib/friends-server";

type Context = RouteContext<"/api/friends/blocks/[id]">;

/** ブロックを解除する。 */
export async function DELETE(request: Request, context: Context): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;
  const blockId = parseRowId((await context.params).id);
  if (blockId === null) return badRequest("番号が正しくありません。");

  const action = "ブロックの解除";
  try {
    const { data, error } = await user.value.db.rpc("my_friend_unblock", {
      p_block_id: blockId,
    });
    if (error) return serverError(action, error);
    return data ? success({ ok: true }) : notFound("このブロックは、もうありません。");
  } catch (error) {
    return serverError(action, error);
  }
}
