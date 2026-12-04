import {
  FRIEND_CODE_CHARS,
  FRIEND_CODE_LENGTH,
  FRIEND_STATES,
  isRequestResult,
  VISIBILITY_ITEMS,
  type FriendBlock,
  type FriendLink,
  type FriendProfile,
  type FriendVisibility,
  type LinkAction,
  type RequestResult,
} from "@/domain/friends";
import {
  deleteResource,
  getField,
  getList,
  postForField,
  postJson,
  type ApiResult,
} from "./api-client";

export function fetchFriends(): Promise<ApiResult<FriendLink[]>> {
  return getList("/api/friends", "links", isFriendLink);
}

/** 自分のコード。なければ作る。renew なら作り直す。 */
export function fetchFriendCode(renew: boolean): Promise<ApiResult<string>> {
  return postForField("/api/friends/code", { renew }, "code", isFriendCode);
}

export function sendFriendRequest(code: string): Promise<ApiResult<RequestResult>> {
  return postForField("/api/friends/requests", { code }, "result", isRequestResult);
}

export function actOnFriend(id: number, action: LinkAction): Promise<ApiResult<string>> {
  return postForField(
    `/api/friends/links/${id}`,
    { action },
    "result",
    (value): value is string => typeof value === "string",
  );
}

export function fetchBlocks(): Promise<ApiResult<FriendBlock[]>> {
  return getList("/api/friends/blocks", "blocks", isFriendBlock);
}

export function unblock(id: number): Promise<ApiResult<null>> {
  return deleteResource(`/api/friends/blocks/${id}`);
}

/** 自分と、承認済みのフレンドのカード。 */
export function fetchFriendProfiles(): Promise<ApiResult<FriendProfile[]>> {
  return getList("/api/friends/profiles", "profiles", isFriendProfile);
}

export function fetchVisibility(): Promise<ApiResult<FriendVisibility>> {
  return getField("/api/friends/visibility", "visibility", isVisibility);
}

export function saveVisibility(visibility: FriendVisibility): Promise<ApiResult<null>> {
  return postJson("/api/friends/visibility", visibility);
}

function isFriendProfile(value: unknown): value is FriendProfile {
  if (typeof value !== "object" || value === null) return false;
  const fields: Partial<Record<keyof FriendProfile, unknown>> = value;
  const text = (field: unknown) => field === null || typeof field === "string";
  const count = (field: unknown) =>
    field === null || (typeof field === "number" && Number.isInteger(field) && field >= 0);
  return (
    (fields.linkId === null || isRowId(fields.linkId)) &&
    typeof fields.isMe === "boolean" &&
    text(fields.name) &&
    text(fields.world) &&
    text(fields.titleId) &&
    count(fields.level) &&
    count(fields.todaySeconds) &&
    count(fields.streak) &&
    count(fields.weekSeconds)
  );
}

function isVisibility(value: unknown): value is FriendVisibility {
  if (typeof value !== "object" || value === null) return false;
  const fields: Partial<Record<string, unknown>> = value;
  return VISIBILITY_ITEMS.every(({ key }) => typeof fields[key] === "boolean");
}

function isFriendCode(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length === FRIEND_CODE_LENGTH &&
    [...value].every((char) => FRIEND_CODE_CHARS.includes(char))
  );
}

function isFriendLink(value: unknown): value is FriendLink {
  if (typeof value !== "object" || value === null) return false;
  const { id, state, name, since }: Partial<Record<keyof FriendLink, unknown>> = value;
  return (
    isRowId(id) &&
    FRIEND_STATES.some((item) => item === state) &&
    (name === null || typeof name === "string") &&
    typeof since === "string"
  );
}

function isFriendBlock(value: unknown): value is FriendBlock {
  if (typeof value !== "object" || value === null) return false;
  const { id, name, blockedAt }: Partial<Record<keyof FriendBlock, unknown>> = value;
  return (
    isRowId(id) && (name === null || typeof name === "string") && typeof blockedAt === "string"
  );
}

function isRowId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
