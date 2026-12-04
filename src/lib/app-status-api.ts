import type { AppStatusView } from "@/domain/app-status";
import { getField, postJson, type ApiResult } from "./api-client";

/** 管理者が切り替えたときに、画面の帯を読み直すための合図。 */
export const APP_STATUS_CHANGED_EVENT = "enestu:app-status-changed";

export function fetchAppStatus(): Promise<ApiResult<AppStatusView>> {
  return getField("/api/status", "status", isView);
}

export async function saveAppStatus(
  maintenance: boolean,
  notice: string,
): Promise<ApiResult<null>> {
  const result = await postJson("/api/admin/status", { maintenance, notice });
  if (result.ok) window.dispatchEvent(new Event(APP_STATUS_CHANGED_EVENT));
  return result;
}

function isView(value: unknown): value is AppStatusView {
  if (typeof value !== "object" || value === null) return false;
  const { maintenance, notice, isAdmin }: Partial<Record<keyof AppStatusView, unknown>> = value;
  return (
    typeof maintenance === "boolean" &&
    (notice === null || typeof notice === "string") &&
    typeof isAdmin === "boolean"
  );
}
