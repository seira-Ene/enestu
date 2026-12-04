import { ALL_VISIBLE, parseVisibility, type FriendVisibility } from "@/domain/friends";
import { badRequest, heroNameRequired, readJson, serverError, success } from "@/lib/api-response";
import { resolveFriendUser } from "@/lib/friends-server";

/** フレンドに見せる項目。本人の設定の行を、本人のトークン（RLS）で読み書きする。 */

const COLUMNS =
  "friend_show_world, friend_show_level, friend_show_today, friend_show_streak, friend_show_week";

export async function GET(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;

  const action = "見せる項目の読み込み";
  try {
    const { data, error } = await user.value.db
      .from("user_settings")
      .select(COLUMNS)
      .eq("user_id", user.value.id);
    if (error) return serverError(action, error);
    // 設定の行は1人に1つ。まだなければ、すべて見せる（DBの扱いと同じ）。
    const row = data[0];
    const visibility: FriendVisibility =
      row === undefined
        ? ALL_VISIBLE
        : {
            world: row.friend_show_world,
            level: row.friend_show_level,
            today: row.friend_show_today,
            streak: row.friend_show_streak,
            week: row.friend_show_week,
          };
    return success({ visibility });
  } catch (error) {
    return serverError(action, error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const user = await resolveFriendUser(request);
  if (!user.ok) return user.response;
  const input = parseVisibility(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "見せる項目の保存";
  try {
    const { world, level, today, streak, week } = input.value;
    const { data, error } = await user.value.db
      .from("user_settings")
      .update({
        friend_show_world: world,
        friend_show_level: level,
        friend_show_today: today,
        friend_show_streak: streak,
        friend_show_week: week,
      })
      .eq("user_id", user.value.id)
      .select("user_id");
    if (error) return serverError(action, error);
    // 設定の行は、主人公の名前を決めると作られる。フレンド機能も、名前を決めてから使う。
    if (data.length === 0) return heroNameRequired();
    return success({ ok: true });
  } catch (error) {
    return serverError(action, error);
  }
}
