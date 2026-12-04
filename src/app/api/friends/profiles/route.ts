import type { FriendProfile } from "@/domain/friends";
import { levelState } from "@/domain/progress";
import { serverError, success } from "@/lib/api-response";
import { resolveFriendUser } from "@/lib/friends-server";
import { isWorldId } from "@/themes/types";

/**
 * 自分と、承認済みのフレンドのカード。相手が隠した項目は null。
 * レベルは合計から計算し、合計そのもの（学習秒数など）は返さない。
 */
export async function GET(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;

  const action = "フレンドのカードの読み込み";
  try {
    const { data, error } = await user.value.db.rpc("my_friend_profiles");
    if (error) return serverError(action, error);
    const profiles: FriendProfile[] = data.map((row) => ({
      linkId: row.link_id,
      isMe: row.is_me,
      name: row.name,
      world: row.world_id !== null && isWorldId(row.world_id) ? row.world_id : null,
      titleId: row.title_id,
      level:
        row.study_seconds === null || row.correct_count === null || row.material_xp === null
          ? null
          : levelState({
              studySeconds: row.study_seconds,
              correctCount: row.correct_count,
              materialXp: row.material_xp,
            }).level,
      todaySeconds: row.today_seconds,
      streak: row.streak,
      weekSeconds: row.week_seconds,
    }));
    return success({ profiles });
  } catch (error) {
    return serverError(action, error);
  }
}
