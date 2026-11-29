import { isWorldId, type WorldId } from "@/themes/types";
import { GACHA_SLOTS, gachaItemId, type GachaSlot, type OwnedPrize, type RarityId } from "./gacha";
import { fail, type ParseResult } from "./validation";

/**
 * 素材の交換。値は supabase/migrations の material_exchange_for と合わせる。
 * 券：同じ世界線の、そのレアリティの素材を count 個（種類は混ぜてよい）で1枚。
 * 特別な称号：その世界線の素材6種を SPECIAL_TITLE_COST 個ずつ。世界線ごとに1回だけ。
 */
export const EXCHANGES = {
  ticket_n: { rarity: "n", count: 10, tickets: 1 },
  ticket_r: { rarity: "r", count: 5, tickets: 1 },
} as const satisfies Record<
  string,
  { readonly rarity: RarityId; readonly count: number; readonly tickets: number }
>;

export type TicketExchange = keyof typeof EXCHANGES;
export type ExchangeKind = TicketExchange | "title";

export const EXCHANGE_KINDS: readonly ExchangeKind[] = ["ticket_n", "ticket_r", "title"];

export const SPECIAL_TITLE_COST = 3;

/** 1人（未ログインなら1端末）が24時間に交換できる回数。普段の使い方では届かない値。 */
export const EXCHANGE_DAILY_LIMIT = 100;

/** 交換に使える素材の枠（ノーマルとレア）。 */
export const MATERIAL_SLOTS: readonly GachaSlot[] = GACHA_SLOTS.filter(
  ({ rarity }) => rarity === "n" || rarity === "r",
).map(({ slot }) => slot);

/** その世界線の素材ごとの、今の数。 */
export function materialStock(
  world: WorldId,
  collection: readonly OwnedPrize[],
): { readonly slot: GachaSlot; readonly rarity: RarityId; readonly count: number }[] {
  return GACHA_SLOTS.filter(({ slot }) => MATERIAL_SLOTS.includes(slot)).map(
    ({ slot, rarity }) => ({
      slot,
      rarity,
      count:
        collection.find((item) => item.itemId === gachaItemId(world, slot))?.copies ?? 0,
    }),
  );
}

/** 券と交換するのに、そのレアリティの素材がいくつあるか。 */
export function ticketMaterialCount(
  world: WorldId,
  collection: readonly OwnedPrize[],
  kind: TicketExchange,
): number {
  return materialStock(world, collection)
    .filter(({ rarity }) => rarity === EXCHANGES[kind].rarity)
    .reduce((total, { count }) => total + count, 0);
}

/** 特別な称号と交換できるだけ、6種がそろっているか。 */
export function canExchangeTitle(world: WorldId, collection: readonly OwnedPrize[]): boolean {
  return materialStock(world, collection).every(({ count }) => count >= SPECIAL_TITLE_COST);
}

export type ExchangeRequest = { readonly kind: ExchangeKind; readonly world: WorldId };

export function parseExchangeRequest(body: unknown): ParseResult<ExchangeRequest> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const { kind, world }: Partial<Record<keyof ExchangeRequest, unknown>> = body;
  const found = EXCHANGE_KINDS.find((item) => item === kind);
  if (found === undefined) return fail("交換の種類が正しくありません。");
  if (!isWorldId(world)) return fail("世界線が正しくありません。");
  return { ok: true, value: { kind: found, world } };
}

/** 交換の結果。 */
export type ExchangeResult = {
  readonly kind: ExchangeKind;
  readonly tickets: number;
  /** 特別な称号なら、そのID（craft:<世界線>）。 */
  readonly titleId: string | null;
};
