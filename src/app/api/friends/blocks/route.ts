import type { FriendBlock } from "@/domain/friends";
import { serverError, success } from "@/lib/api-response";
import { resolveFriendUser } from "@/lib/friends-server";

/** 自分がブロックしている人。 */
export async function GET(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;

  const action = "ブロックの読み込み";
  try {
    const { data, error } = await user.value.db.rpc("my_friend_blocks");
    if (error) return serverError(action, error);
    const blocks: FriendBlock[] = data.map((row) => ({
      id: row.block_id,
      name: row.name,
      blockedAt: row.created_at,
    }));
    return success({ blocks });
  } catch (error) {
    return serverError(action, error);
  }
}
