import { FRIEND_STATES, type FriendLink } from "@/domain/friends";
import { serverError, success } from "@/lib/api-response";
import { resolveFriendUser } from "@/lib/friends-server";

/** フレンド・届いた申請・送った申請。相手は行の番号と主人公の名前だけで示す。 */
export async function GET(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;

  const action = "フレンドの読み込み";
  try {
    const { data, error } = await user.value.db.rpc("my_friend_list");
    if (error) return serverError(action, error);
    const links: FriendLink[] = data.flatMap((row) => {
      const state = FRIEND_STATES.find((item) => item === row.state);
      return state === undefined
        ? []
        : [{ id: row.link_id, state, name: row.name, since: row.since }];
    });
    return success({ links });
  } catch (error) {
    return serverError(action, error);
  }
}
