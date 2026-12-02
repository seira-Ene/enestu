import { parseAdminSupportUpdate } from "@/domain/admin";
import { parseRowId } from "@/domain/friends";
import { badRequest, notFound, readJson, serverError, success } from "@/lib/api-response";
import { resolveAdmin } from "@/lib/admin-server";

type Context = RouteContext<"/api/admin/support/[id]">;

/** お問い合わせの状態とメモを変える。管理者だけ。 */
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const admin = await resolveAdmin(request);
  if (!admin.ok) return admin.response;
  const id = parseRowId((await context.params).id);
  if (id === null) return badRequest("番号が正しくありません。");
  const input = parseAdminSupportUpdate(await readJson(request));
  if (!input.ok) return badRequest(input.error);

  const action = "お問い合わせの更新";
  try {
    const { data, error } = await admin.value.db.rpc("admin_support_update", {
      p_id: id,
      p_status: input.value.status,
      p_note: input.value.note,
    });
    if (error) return serverError(action, error);
    return data ? success({ ok: true }) : notFound("このお問い合わせは見つかりません。");
  } catch (error) {
    return serverError(action, error);
  }
}
