import { after } from "next/server";
import { parseSupportInput, SUPPORT_BUSY_MESSAGE, SUPPORT_DAILY_LIMIT } from "@/domain/support";
import {
  badRequest,
  created,
  isRowLimit,
  limitReached,
  readJson,
  serverError,
} from "@/lib/api-response";
import { resolveOwner } from "@/lib/owner";
import { notifySupport } from "@/lib/support-notify";

/** お問い合わせを受け付ける。未ログインの端末からも、ログインした人からも送れる。 */
export async function POST(request: Request): Promise<Response> {
  // メンテナンス中も、困ったことを知らせられるようにする。
  const owner = await resolveOwner(request, { allowDuringMaintenance: true });
  if (!owner.ok) return owner.response;

  const input = parseSupportInput(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "お問い合わせの送信";
  try {
    const { kind, body, replyEmail, page } = input.value;
    const { error } = await owner.value.db.from("support_messages").insert({
      ...owner.value.columns,
      kind,
      body,
      reply_email: replyEmail,
      page,
    });
    if (isRowLimit(error)) {
      return limitReached(
        `お問い合わせは24時間で${SUPPORT_DAILY_LIMIT}件までです。時間をおいてから試してください。`,
      );
    }
    if (error?.message === SUPPORT_BUSY_MESSAGE) {
      return limitReached("いまは送信が混み合っています。時間をおいてから試してください。");
    }
    if (error) return serverError(action, error);
    // 管理者への通知は、応答を返したあとに送る（待たせず、失敗しても送信は成功のまま）。
    const byUser = owner.value.kind === "user";
    const adminUrl = new URL("/admin", request.url).toString();
    after(() => notifySupport(kind, byUser, adminUrl));
    return created();
  } catch (error) {
    return serverError(action, error);
  }
}
