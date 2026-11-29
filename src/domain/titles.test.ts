import { describe, expect, it } from "vitest";
import { WORLD_IDS } from "@/themes/types";
import { prizeKind } from "./gacha";
import { RANK_LEVELS } from "./progress";
import {
  ownedTitleIds,
  parseTitleId,
  parseTitleInput,
  TITLE_SLOT,
  titleFromPrizeName,
  titleId,
} from "./titles";

describe("titleId と parseTitleId", () => {
  it("称号の枠は、ガチャの称号の景品", () => {
    expect(prizeKind(TITLE_SLOT)).toBe("title");
  });

  it.each([
    [{ kind: "rank", world: "cafe", index: 1 }, "rank:cafe:1"],
    [{ kind: "rank", world: "otome", index: RANK_LEVELS.length }, "rank:otome:5"],
    [{ kind: "item", world: "dungeon" }, "item:dungeon-ssr1"],
    [{ kind: "craft", world: "live" }, "craft:live"],
  ] as const)("%j は %s で、読み戻せる", (ref, id) => {
    expect(titleId(ref)).toBe(id);
    expect(parseTitleId(id)).toEqual(ref);
  });

  it.each([
    "",
    "rank:cafe:0",
    "rank:cafe:6",
    "rank:cafe:10",
    "rank:mars:1",
    "rank:cafe",
    "item:cafe-ssr2",
    "item:cafe-n1",
    "item:mars-ssr1",
    "item:cafe-ssr1-x",
    "RANK:cafe:1",
    " rank:cafe:1",
    "craft:mars",
    "craft:",
    "craft:cafe:1",
  ])("%j は読まない", (id) => {
    expect(parseTitleId(id)).toBeNull();
  });
});

describe("ownedTitleIds", () => {
  it("レベル1なら、各世界線の最初の称号だけ", () => {
    expect(ownedTitleIds(1, [])).toEqual(WORLD_IDS.map((world) => `rank:${world}:1`));
  });

  it("解放したレベルの称号と、持っているガチャの称号を、世界線の順に並べる", () => {
    const ids = ownedTitleIds(RANK_LEVELS[1], [
      { itemId: "live-ssr1", copies: 2 },
      { itemId: "live-ssr2", copies: 1 },
      { itemId: "cafe-ssr1", copies: 0 },
    ]);
    expect(ids.filter((id) => id.startsWith("item:"))).toEqual(["item:live-ssr1"]);
    expect(ids.filter((id) => id.includes(":live"))).toEqual([
      "rank:live:1",
      "rank:live:2",
      "item:live-ssr1",
    ]);
    expect(ids).toHaveLength(WORLD_IDS.length * 2 + 1);
    expect(ids[0]).toBe(`rank:${WORLD_IDS[0]}:1`);
  });

  it("特別な称号と交換した世界線は、その世界線のいちばん後ろに加える", () => {
    const ids = ownedTitleIds(1, [{ itemId: "cafe-ssr1", copies: 1 }], ["cafe", "otome"]);
    expect(ids.filter((id) => id.includes("cafe"))).toEqual([
      "rank:cafe:1",
      "item:cafe-ssr1",
      "craft:cafe",
    ]);
    // 世界線の順に並ぶ。
    expect(ids.filter((id) => id.startsWith("craft:"))).toEqual(
      WORLD_IDS.filter((world) => world === "cafe" || world === "otome").map(
        (world) => `craft:${world}`,
      ),
    );
    expect(ids).toHaveLength(WORLD_IDS.length + 3);
  });

  it("最大まで解放すると、5つずつ", () => {
    const ids = ownedTitleIds(RANK_LEVELS[RANK_LEVELS.length - 1], []);
    expect(ids).toHaveLength(WORLD_IDS.length * RANK_LEVELS.length);
  });
});

describe("titleFromPrizeName", () => {
  it.each([
    ["称号「迷宮の灯し手」", "迷宮の灯し手"],
    ["思い出「はじめての階層」", "思い出「はじめての階層」"],
    ["称号「」", "称号「」"],
  ])("%s → %s", (name, title) => {
    expect(titleFromPrizeName(name)).toBe(title);
  });
});

describe("parseTitleInput", () => {
  it("null は自動、正しい形のIDは受け付ける", () => {
    expect(parseTitleInput(null)).toEqual({ ok: true, value: null });
    expect(parseTitleInput("rank:cafe:2")).toEqual({ ok: true, value: "rank:cafe:2" });
  });

  it.each([undefined, 1, "rank:cafe:9", {}])("%j は断る", (value) => {
    expect(parseTitleInput(value).ok).toBe(false);
  });
});
