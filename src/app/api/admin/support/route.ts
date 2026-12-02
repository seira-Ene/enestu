import {
  isSupportStatus,
  parseSupportFilter,
  SUPPORT_STATUSES,
  type AdminSupportCounts,
  type AdminSupportMessage,
} from "@/domain/admin";
import { serverError, success } from "@/lib/api-response";
import { resolveAdmin } from "@/lib/admin-server";

/** お問い合わせの一覧（新しい順に50件ずつ）と、状態ごとの件数。管理者だけ。 */
export async function GET(request: Request): Promise<Response> {
  const admin = await resolveAdmin(request);
  if (!admin.ok) return admin.response;
  const { status, before } = parseSupportFilter(new URL(request.url).searchParams);

  const action = "お問い合わせの読み込み";
  try {
    const { db } = admin.value;
    const [list, counts] = await Promise.all([
      db.rpc("admin_support_list", { p_status: status, p_before_id: before }),
      db.rpc("admin_support_counts"),
    ]);
    if (list.error) return serverError(action, list.error);
    if (counts.error) return serverError(action, counts.error);

    const messages: AdminSupportMessage[] = list.data.flatMap((row) =>
      isSupportStatus(row.status)
        ? [
            {
              id: row.id,
              kind: row.kind,
              body: row.body,
              replyEmail: row.reply_email,
              page: row.page,
              status: row.status,
              adminNote: row.admin_note,
              byUser: row.by_user,
              createdAt: row.created_at,
              updatedAt: row.updated_at,
            },
          ]
        : [],
    );
    const totals = Object.fromEntries(
      SUPPORT_STATUSES.map(({ id }) => [
        id,
        counts.data.find((row) => row.status === id)?.count ?? 0,
      ]),
    ) as AdminSupportCounts;
    return success({ support: { messages, counts: totals } });
  } catch (error) {
    return serverError(action, error);
  }
}
