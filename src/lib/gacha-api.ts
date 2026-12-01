import {
  isRarityId,
  type GachaStatus,
  type OwnedPrize,
  type Pull,
  type PullCount,
} from "@/domain/gacha";
import { EXCHANGE_KINDS, type ExchangeKind, type ExchangeResult } from "@/domain/exchange";
import { isWorldId, type WorldId } from "@/themes/types";
import { getField, postForField, type ApiResult } from "./api-client";

export type GachaState = {
  readonly status: GachaStatus;
  /** 持っている景品。交換で使い切った素材は 0 で残る。 */
  readonly collection: readonly OwnedPrize[];
  /** 特別な称号と交換した世界線。 */
  readonly crafted: readonly WorldId[];
  /** 今日（朝4時から）素材と交換した経験値。 */
  readonly xpToday: number;
};

export function fetchGacha(): Promise<ApiResult<GachaState>> {
  return getField("/api/gacha", "gacha", isGachaState);
}

export function pullGacha(
  world: WorldId,
  count: PullCount,
): Promise<ApiResult<Pull[]>> {
  return postForField(
    "/api/gacha",
    { world, count },
    "pulls",
    (value): value is Pull[] => Array.isArray(value) && value.every(isPull),
  );
}

/** 素材を交換する。足りるか・どれを使うかはDBが決める。 */
export function exchangeMaterials(
  kind: ExchangeKind,
  world: WorldId,
): Promise<ApiResult<ExchangeResult>> {
  return postForField("/api/gacha/exchange", { kind, world }, "exchange", isExchangeResult);
}

function isExchangeResult(value: unknown): value is ExchangeResult {
  if (typeof value !== "object" || value === null) return false;
  const { kind, tickets, titleId }: Partial<Record<keyof ExchangeResult, unknown>> = value;
  return (
    EXCHANGE_KINDS.some((item) => item === kind) &&
    isCount(tickets) &&
    (titleId === null || typeof titleId === "string")
  );
}

function isGachaState(value: unknown): value is GachaState {
  if (typeof value !== "object" || value === null) return false;
  const { status, collection, crafted, xpToday }: Partial<Record<keyof GachaState, unknown>> =
    value;
  return (
    isStatus(status) &&
    Array.isArray(collection) &&
    collection.every(isOwned) &&
    Array.isArray(crafted) &&
    crafted.every(isWorldId) &&
    isCount(xpToday)
  );
}

function isStatus(value: unknown): value is GachaStatus {
  if (typeof value !== "object" || value === null) return false;
  const fields: Partial<Record<keyof GachaStatus, unknown>> = value;
  return (
    isCount(fields.earned) && isCount(fields.spent) && isCount(fields.sinceTop)
  );
}

function isOwned(value: unknown): value is OwnedPrize {
  if (typeof value !== "object" || value === null) return false;
  const { itemId, copies }: Partial<Record<keyof OwnedPrize, unknown>> = value;
  return typeof itemId === "string" && isCount(copies);
}

function isPull(value: unknown): value is Pull {
  if (typeof value !== "object" || value === null) return false;
  const { seq, itemId, rarity }: Partial<Record<keyof Pull, unknown>> = value;
  return isCount(seq) && typeof itemId === "string" && isRarityId(rarity);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
