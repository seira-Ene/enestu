import {
  GACHA_RARITIES,
  highestRarity,
  PITY_FLOOR,
  rarityRank,
  type Pull,
  type RarityId,
} from "./gacha";

/**
 * ガチャの演出の、見せ方だけを決める。引いた結果は変えない。
 * 乱数は引数で受け取る（テストで決められるように）。
 */

/** カットインで見せるレアリティ。ウルトラレア以上は、スポットライトで見せる。 */
export const CUTIN_RARITY: RarityId = "ssr";
/** カットインが自然に次へ進むまで。 */
export const CUTIN_MS = 2400;

/** 光の玉の昇格：SSR以上が入っているとき、この確率で起こる。 */
export const ORB_PROMOTION_CHANCE = 0.3;
/** 玉の色が変わるまで（光がたまる時間の途中）。 */
export const ORB_PROMOTION_AT_MS = 800;
/** カードの昇格：SR以上のカードがあるとき、この確率で、1枚だけ起こる。 */
export const CARD_PROMOTION_CHANCE = 0.25;
/** 昇格するカードの幕が、めくれてからはじけるまで。 */
export const CARD_PROMOTION_MS = 600;

/** カードを光らせるレアリティ（金色の光の筋）。 */
export function flashesOnFlip(rarity: RarityId): boolean {
  return rarity === "sr" || rarity === "ssr";
}

/** めくったあとに1枚ずつ見せる場面。SSRのカットインを先に、ウルトラレア以上のスポットライトを後にする。 */
export type RevealScene =
  | { readonly kind: "cutin"; readonly index: number }
  | { readonly kind: "spotlight"; readonly index: number };

export function revealScenes(pulls: readonly Pull[]): RevealScene[] {
  const cutins = pulls.flatMap((pull, index) =>
    pull.rarity === CUTIN_RARITY ? [{ kind: "cutin" as const, index }] : [],
  );
  const spotlights = pulls.flatMap((pull, index) =>
    rarityRank(pull.rarity) >= rarityRank(PITY_FLOOR)
      ? [{ kind: "spotlight" as const, index }]
      : [],
  );
  return [...cutins, ...spotlights];
}

/** 1段下のレアリティ。ノーマルはノーマルのまま。 */
export function rarityBelow(rarity: RarityId): RarityId {
  const index = GACHA_RARITIES.findIndex(({ id }) => id === rarity);
  return GACHA_RARITIES[Math.max(0, index - 1)]?.id ?? rarity;
}

/** 昇格演出の予定。どちらも、なければ null。 */
export type Promotion = {
  /** 光の玉が、最初に見せる色（1段下）。 */
  readonly orbFrom: RarityId | null;
  /** 1段下の色の幕をかけて、めくるカードの番号。 */
  readonly cardIndex: number | null;
};

/** random は 0以上1未満を返す。 */
export function planPromotion(pulls: readonly Pull[], random: () => number): Promotion {
  const highest = highestRarity(pulls);
  const orbFrom =
    rarityRank(highest) >= rarityRank("ssr") && random() < ORB_PROMOTION_CHANCE
      ? rarityBelow(highest)
      : null;
  const candidates = pulls.flatMap((pull, index) =>
    rarityRank(pull.rarity) >= rarityRank("sr") ? [index] : [],
  );
  if (candidates.length === 0 || random() >= CARD_PROMOTION_CHANCE) {
    return { orbFrom, cardIndex: null };
  }
  const pick = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return { orbFrom, cardIndex: candidates[pick] ?? null };
}
