import {
  isSupportStatus,
  SUPPORT_STATUSES,
  type AdminSupportCounts,
  type AdminSupportMessage,
  type SupportStatus,
} from "@/domain/admin";
import { getField, patchJson, type ApiResult } from "./api-client";

export type AdminSupportPage = {
  readonly messages: readonly AdminSupportMessage[];
  readonly counts: AdminSupportCounts;
};

/** お問い合わせの一覧。status が null ならすべて。before より前の番号を続きとして読む。 */
export function fetchAdminSupport(
  status: SupportStatus | null,
  before: number | null,
): Promise<ApiResult<AdminSupportPage>> {
  const params = new URLSearchParams();
  if (status !== null) params.set("status", status);
  if (before !== null) params.set("before", String(before));
  const query = params.size > 0 ? `?${params}` : "";
  return getField(`/api/admin/support${query}`, "support", isPage);
}

export function updateAdminSupport(
  id: number,
  status: SupportStatus,
  note: string,
): Promise<ApiResult<null>> {
  return patchJson(`/api/admin/support/${id}`, { status, note });
}

function isPage(value: unknown): value is AdminSupportPage {
  if (typeof value !== "object" || value === null) return false;
  const { messages, counts }: Partial<Record<keyof AdminSupportPage, unknown>> = value;
  return Array.isArray(messages) && messages.every(isMessage) && isCounts(counts);
}

function isCounts(value: unknown): value is AdminSupportCounts {
  if (typeof value !== "object" || value === null) return false;
  const fields: Partial<Record<SupportStatus, unknown>> = value;
  return SUPPORT_STATUSES.every(({ id }) => {
    const count = fields[id];
    return typeof count === "number" && Number.isInteger(count) && count >= 0;
  });
}

function isMessage(value: unknown): value is AdminSupportMessage {
  if (typeof value !== "object" || value === null) return false;
  const fields: Partial<Record<keyof AdminSupportMessage, unknown>> = value;
  const nullableText = (field: unknown) => field === null || typeof field === "string";
  return (
    typeof fields.id === "number" &&
    typeof fields.kind === "string" &&
    typeof fields.body === "string" &&
    nullableText(fields.replyEmail) &&
    nullableText(fields.page) &&
    isSupportStatus(fields.status) &&
    nullableText(fields.adminNote) &&
    typeof fields.byUser === "boolean" &&
    typeof fields.createdAt === "string" &&
    typeof fields.updatedAt === "string"
  );
}
