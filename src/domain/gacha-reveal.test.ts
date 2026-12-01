import { describe, expect, it } from "vitest";
import type { Pull, RarityId } from "./gacha";
import {
  CARD_PROMOTION_CHANCE,
  flashesOnFlip,
  ORB_PROMOTION_CHANCE,
  planPromotion,
  rarityBelow,
  revealScenes,
} from "./gacha-reveal";

const pullsOf = (...rarities: RarityId[]): Pull[] =>
  rarities.map((rarity, index) => ({ seq: index + 1, itemId: `cafe-n1`, rarity }));

/** 決まった順に値を返す乱数。足りなくなったら失敗させる。 */
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index++];
    if (value === undefined) throw new Error("乱数が足りない");
    return value;
  };
}

describe("revealScenes", () => {
  it("SSRはカットイン、ウルトラレア以上はスポットライト。SSRを先に、出た順に", () => {
    expect(revealScenes(pullsOf("ur", "n", "ssr", "sr", "pr", "ssr"))).toEqual([
      { kind: "cutin", index: 2 },
      { kind: "cutin", index: 5 },
      { kind: "spotlight", index: 0 },
      { kind: "spotlight", index: 4 },
    ]);
  });

  it("SR以下だけなら、場面はない", () => {
    expect(revealScenes(pullsOf("n", "r", "sr", "sr"))).toEqual([]);
  });
});

describe("見せ方の決まり", () => {
  it("めくって光るのは、SRとSSRだけ", () => {
    expect(
      ["n", "r", "sr", "ssr", "ur", "pr"].filter((id) => flashesOnFlip(id as RarityId)),
    ).toEqual(["sr", "ssr"]);
  });

  it("1段下のレアリティ。ノーマルはそのまま", () => {
    expect(rarityBelow("pr")).toBe("ur");
    expect(rarityBelow("ur")).toBe("ssr");
    expect(rarityBelow("ssr")).toBe("sr");
    expect(rarityBelow("sr")).toBe("r");
    expect(rarityBelow("n")).toBe("n");
  });
});

describe("planPromotion", () => {
  it("確率は、玉30%・カード25%", () => {
    expect(ORB_PROMOTION_CHANCE).toBe(0.3);
    expect(CARD_PROMOTION_CHANCE).toBe(0.25);
  });

  it("SSR以上があれば、確率より小さいとき玉が1段下から始まる", () => {
    const pulls = pullsOf("n", "ssr");
    expect(planPromotion(pulls, sequence(0.29, 0.99)).orbFrom).toBe("sr");
    expect(planPromotion(pulls, sequence(0.3, 0.99)).orbFrom).toBeNull();
    expect(planPromotion(pullsOf("pr"), sequence(0, 0.99)).orbFrom).toBe("ur");
  });

  it("SRまでなら、玉は昇格しない（乱数も使わない）", () => {
    expect(planPromotion(pullsOf("sr", "n"), sequence(0.99))).toEqual({
      orbFrom: null,
      cardIndex: null,
    });
  });

  it("SR以上のカードから、1枚だけを選ぶ", () => {
    const pulls = pullsOf("n", "sr", "r", "ssr", "n");
    // 玉は昇格しない → カードは昇格する → 候補（1と3）の後ろの方。
    expect(planPromotion(pulls, sequence(0.5, 0.24, 0.6))).toEqual({
      orbFrom: null,
      cardIndex: 3,
    });
    expect(planPromotion(pulls, sequence(0.5, 0.24, 0))).toEqual({ orbFrom: null, cardIndex: 1 });
    expect(planPromotion(pulls, sequence(0.5, 0.25))).toEqual({ orbFrom: null, cardIndex: null });
  });

  it("SR以上のカードがなければ、カードは昇格しない", () => {
    expect(planPromotion(pullsOf("n", "r"), sequence(0))).toEqual({
      orbFrom: null,
      cardIndex: null,
    });
  });
});
