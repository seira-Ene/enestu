import { FRIEND_ATTEMPT_DAILY_LIMIT, isRequestResult, parseFriendRequest } from "@/domain/friends";
import {
  badRequest,
  isRowLimit,
  limitReached,
  readJson,
  serverError,
  success,
} from "@/lib/api-response";
import { friendProblem, resolveFriendUser } from "@/lib/friends-server";

/** フレンドコードで申請する。相手からも申請があれば、その場でフレンドになる。 */
export async function POST(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;

  const input = parseFriendRequest(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "フレンドの申請";
  try {
    const { data, error } = await user.value.db.rpc("my_friend_request", {
      p_code: input.value.code,
    });
    const problem = friendProblem(error);
    if (problem !== null) return problem;
    if (isRowLimit(error)) {
      return limitReached(
        `コードでの申請は24時間で${FRIEND_ATTEMPT_DAILY_LIMIT}回までです。時間をおいてから試してください。`,
      );
    }
    if (error) return serverError(action, error);
    if (!isRequestResult(data)) return serverError(action, `知らない結果: ${String(data)}`);
    return success({ result: data });
  } catch (error) {
    return serverError(action, error);
  }
}
