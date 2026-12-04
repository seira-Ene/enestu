import type { AppStatusView } from "@/domain/app-status";
import { readAppStatus } from "@/lib/app-status-server";
import { serverError, success } from "@/lib/api-response";
import { createSessionClient, readSession } from "@/lib/supabase/session";

/** メンテナンス中か・お知らせ・見ている人が管理者か。未ログインでも読める。 */
export async function GET(request: Request): Promise<Response> {
  // ビルド時の事前生成はここで中断される（ログインの状態で中身が変わるため）。try の中に入れないこと。
  request.headers.get("cookie");
  const action = "お知らせの読み込み";
  try {
    const session = await readSession();
    const client = session?.client ?? (await createSessionClient());
    const status = await readAppStatus(client);
    let isAdmin = false;
    if (session !== null) {
      const { data, error } = await session.client.rpc("is_admin");
      if (error) return serverError(action, error);
      isAdmin = data === true;
    }
    const view: AppStatusView = { ...status, isAdmin };
    return success({ status: view });
  } catch (error) {
    return serverError(action, error);
  }
}
