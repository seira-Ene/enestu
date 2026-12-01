import {
  FRIEND_CODE_CHARS,
  FRIEND_CODE_LENGTH,
  FRIEND_STATES,
  isRequestResult,
  type FriendBlock,
  type FriendLink,
  type LinkAction,
  type RequestResult,
} from "@/domain/friends";
import { deleteResource, getList, postForField, type ApiResult } from "./api-client";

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
