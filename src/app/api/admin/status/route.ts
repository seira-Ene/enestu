import { parseStatusUpdate } from "@/domain/app-status";
import { resolveAdmin } from "@/lib/admin-server";
import { forgetAppStatus } from "@/lib/app-status-server";
import { badRequest, readJson, serverError, success } from "@/lib/api-response";

/** メンテナンスとお知らせを切り替える。管理者だけ。 */
export async function POST(request: Request): Promise<Response> {
  const admin = await resolveAdmin(request);
  if (!admin.ok) return admin.response;
  const input = parseStatusUpdate(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "メンテナンスの切り替え";
  try {
    const { error } = await admin.value.db.rpc("admin_set_status", {
      p_maintenance: input.value.maintenance,
      p_notice: input.value.notice,
    });
    if (error) return serverError(action, error);
    // このサーバーでは、すぐに新しい状態を返す。
    forgetAppStatus();
    return success({ ok: true });
  } catch (error) {
    return serverError(action, error);
  }
}
