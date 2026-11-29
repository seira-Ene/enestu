import { describe, expect, it } from "vitest";
import { WORLD_IDS } from "@/themes/types";
import { parseSettingsInput } from "./settings-input";

describe("parseSettingsInput", () => {
  it.each(WORLD_IDS)("%s を受け取り、余分な項目は捨てる", (worldId) => {
    expect(parseSettingsInput({ worldId, extra: 1 })).toEqual({
      ok: true,
      value: { worldId },
    });
  });

  it.each([
    [{ heroName: " そら " }, { heroName: "そら" }],
    [{ heroName: null }, { heroName: null }],
    [{ heroName: "" }, { heroName: null }],
    [
      { worldId: "cafe", heroName: "そら" },
      { worldId: "cafe", heroName: "そら" },
    ],
  ])("%j から、変える項目だけを取り出す", (body, value) => {
    expect(parseSettingsInput(body)).toEqual({ ok: true, value });
  });

  it.each([
    null,
    undefined,
    "cafe",
    [],
    {},
    { worldId: "space" },
    { worldId: 1 },
    { worldId: null },
    { heroName: 1 },
    { heroName: "あ".repeat(13) },
    { worldId: "space", heroName: "そら" },
    { worldId: "cafe", heroName: "そ\nら" },
  ])("%j を拒否する", (body) => {
    expect(parseSettingsInput(body).ok).toBe(false);
  });
});

describe("parseSettingsInput の称号", () => {
  it.each([
    [{ titleId: "rank:cafe:1" }, { titleId: "rank:cafe:1" }],
    [{ titleId: "item:dungeon-ssr1" }, { titleId: "item:dungeon-ssr1" }],
    [{ titleId: null }, { titleId: null }],
    [
      { heroName: "そら", titleId: "rank:live:5" },
      { heroName: "そら", titleId: "rank:live:5" },
    ],
  ])("%j を受け取る", (body, value) => {
    expect(parseSettingsInput(body)).toEqual({ ok: true, value });
  });

  it.each([
    { titleId: "" },
    { titleId: 1 },
    { titleId: "rank:cafe:6" },
    { titleId: "rank:cafe:0" },
    { titleId: "rank:mars:1" },
    { titleId: "item:cafe-ssr2" },
    { titleId: "item:cafe-ssr1 " },
    { worldId: "cafe", titleId: "称号" },
  ])("%j を拒否する", (body) => {
    expect(parseSettingsInput(body)).toEqual({
      ok: false,
      error: "称号の指定が正しくありません。",
    });
  });
});
