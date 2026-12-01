import { describe, expect, it } from "vitest";
import {
  canExchangeTitle,
  EXCHANGES,
  isXpExchange,
  MATERIAL_SLOTS,
  materialStock,
  parseExchangeRequest,
  rarityMaterialCount,
  SPECIAL_TITLE_COST,
  XP_DAILY_LIMIT,
  XP_EXCHANGES,
  xpLeftToday,
} from "./exchange";
import { prizeKind, type OwnedPrize } from "./gacha";

const owned = (items: Readonly<Record<string, number>>): OwnedPrize[] =>
  Object.entries(items).map(([itemId, copies]) => ({ itemId, copies }));

describe("素材の枠", () => {
  it("交換に使えるのは、ノーマルとレアの素材6種だけ", () => {
    expect(MATERIAL_SLOTS).toEqual(["n1", "n2", "n3", "r1", "r2", "r3"]);
    for (const slot of MATERIAL_SLOTS) expect(prizeKind(slot)).toBe("material");
  });

  it("レートは、ノーマル10個・レア5個で券1枚、称号は3個ずつ", () => {
    expect(EXCHANGES).toEqual({
      ticket_n: { rarity: "n", count: 10, tickets: 1 },
      ticket_r: { rarity: "r", count: 5, tickets: 1 },
    });
    expect(SPECIAL_TITLE_COST).toBe(3);
  });

  it("経験値は、ノーマル5個で25・レア2個で30、1日100まで", () => {
    expect(XP_EXCHANGES).toEqual({
      xp_n: { rarity: "n", count: 5, xp: 25 },
      xp_r: { rarity: "r", count: 2, xp: 30 },
    });
    expect(XP_DAILY_LIMIT).toBe(100);
  });
});

describe("経験値との交換", () => {
  it("経験値の交換かどうか", () => {
    expect(isXpExchange("xp_n")).toBe(true);
    expect(isXpExchange("xp_r")).toBe(true);
    expect(isXpExchange("ticket_n")).toBe(false);
    expect(isXpExchange("title")).toBe(false);
  });

  it("今日あと交換できる経験値。上限を超えていても0", () => {
    expect(xpLeftToday(0)).toBe(100);
    expect(xpLeftToday(90)).toBe(10);
    expect(xpLeftToday(100)).toBe(0);
    expect(xpLeftToday(130)).toBe(0);
  });
});

describe("materialStock と rarityMaterialCount", () => {
  const collection = owned({
    "cafe-n1": 4,
    "cafe-n3": 7,
    "cafe-r2": 2,
    "cafe-sr1": 9,
    "live-n1": 50,
  });

  it("その世界線の素材6種の数。持っていなければ0", () => {
    expect(materialStock("cafe", collection)).toEqual([
      { slot: "n1", rarity: "n", count: 4 },
      { slot: "n2", rarity: "n", count: 0 },
      { slot: "n3", rarity: "n", count: 7 },
      { slot: "r1", rarity: "r", count: 0 },
      { slot: "r2", rarity: "r", count: 2 },
      { slot: "r3", rarity: "r", count: 0 },
    ]);
  });

  it("券や経験値の交換には、そのレアリティの合計を数える", () => {
    expect(rarityMaterialCount("cafe", collection, "n")).toBe(11);
    expect(rarityMaterialCount("cafe", collection, "r")).toBe(2);
    expect(rarityMaterialCount("otome", collection, "n")).toBe(0);
  });
});

describe("canExchangeTitle", () => {
  const all = (count: number) =>
    owned(Object.fromEntries(MATERIAL_SLOTS.map((slot) => [`otome-${slot}`, count])));

  it("6種すべてが3個以上なら交換できる", () => {
    expect(canExchangeTitle("otome", all(SPECIAL_TITLE_COST))).toBe(true);
    expect(canExchangeTitle("otome", all(SPECIAL_TITLE_COST - 1))).toBe(false);
    expect(canExchangeTitle("cafe", all(SPECIAL_TITLE_COST))).toBe(false);
    const missingOne = all(9).filter(({ itemId }) => itemId !== "otome-r3");
    expect(canExchangeTitle("otome", missingOne)).toBe(false);
  });
});

describe("parseExchangeRequest", () => {
  it.each(["ticket_n", "ticket_r", "xp_n", "xp_r", "title"])("%s を受け付ける", (kind) => {
    expect(parseExchangeRequest({ kind, world: "cafe", extra: 1 })).toEqual({
      ok: true,
      value: { kind, world: "cafe" },
    });
  });

  it.each([
    [null, "送信内容の形式が正しくありません。"],
    [{ kind: "ticket_sr", world: "cafe" }, "交換の種類が正しくありません。"],
    [{ kind: "xp_sr", world: "cafe" }, "交換の種類が正しくありません。"],
    [{ kind: "toString", world: "cafe" }, "交換の種類が正しくありません。"],
    [{ world: "cafe" }, "交換の種類が正しくありません。"],
    [{ kind: "title", world: "mars" }, "世界線が正しくありません。"],
  ])("正しくない内容は断る（%j）", (body, error) => {
    expect(parseExchangeRequest(body)).toEqual({ ok: false, error });
  });
});
