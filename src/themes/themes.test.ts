import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillDays } from "@/domain/daily";
import { GACHA_SLOTS } from "@/domain/gacha";
import { RANK_LEVELS } from "@/domain/progress";
import { cornerMask, DEFAULT_WORLD_ID, themes, themeToCssVars, worldsToCss } from "@/themes";
import { fillHeroName, MAX_HERO_NAME_LENGTH } from "@/domain/hero-name";
import { TITLE_SLOT, titleFromPrizeName } from "@/domain/titles";
import { isWorldId, WORLD_IDS, type HexColor } from "@/themes/types";

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(collectStrings);
  }
  return [];
}

/** WCAGの相対輝度。 */
function luminance(color: HexColor): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: HexColor, b: HexColor): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe.each(WORLD_IDS)("世界線 %s", (id) => {
  const theme = themes[id];

  it("登録キーとidが一致する", () => {
    expect(theme.id).toBe(id);
  });

  it("空欄の項目がない", () => {
    const values = collectStrings(theme);
    expect(values.length).toBeGreaterThan(50);
    expect(values.filter((v) => v.trim() === "")).toEqual([]);
  });

  it("配色がすべて6桁の16進カラーである", () => {
    for (const color of Object.values(theme.colors)) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("文字と背景の明暗差が4.5:1以上ある", () => {
    const { primary, background, surface, text, accent } = theme.colors;
    for (const ink of [text, primary, accent]) {
      expect(contrast(ink, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("称号とセリフが、解放されるレベルの数だけあり、重ならない", () => {
    const { ranks, stories } = theme.progress;
    for (const lines of [ranks, stories]) {
      expect(lines).toHaveLength(RANK_LEVELS.length);
      expect(new Set(lines).size).toBe(lines.length);
    }
  });

  it("話しかけたときのセリフが5つ以上あり、長すぎず、重ならない", () => {
    const { talk } = theme.character;
    expect(talk.length).toBeGreaterThanOrEqual(5);
    expect(new Set(talk).size).toBe(talk.length);
    for (const line of talk) expect([...line].length).toBeLessThanOrEqual(40);
  });

  it("連打したときのセリフが4つ以上あり、長すぎず、ふだんのセリフと重ならない", () => {
    const { talk, burstTalk } = theme.character;
    expect(burstTalk.length).toBeGreaterThanOrEqual(4);
    expect(new Set(burstTalk).size).toBe(burstTalk.length);
    for (const line of burstTalk) {
      expect([...line].length).toBeLessThanOrEqual(40);
      expect(talk).not.toContain(line);
    }
  });

  it("名前を呼ぶセリフは、いちばん長い名前でも長すぎず、{name} が残らない", () => {
    const name = "あ".repeat(MAX_HERO_NAME_LENGTH);
    for (const named of [
      theme.character.namedTalk,
      theme.character.namedBurstTalk,
      theme.cheers.namedWelcome,
    ]) {
      for (const line of named) expect(line).toContain("{name}");
      for (const line of fillHeroName(named, name)) {
        expect(line).toContain(name);
        expect(line).not.toContain("{");
        expect([...line].length).toBeLessThanOrEqual(50);
      }
    }
  });

  it("3問続けて不正解のときの励ましが3つ以上あり、ほかと違い、長すぎない", () => {
    const { missStreak, incorrect } = theme.quiz.cheers;
    expect(missStreak.length).toBeGreaterThanOrEqual(3);
    expect(new Set(missStreak).size).toBe(missStreak.length);
    for (const line of missStreak) {
      expect([...line].length).toBeLessThanOrEqual(40);
      expect(incorrect).not.toContain(line);
    }
  });

  it("ホームの立ち絵のセリフ（拗ねる・褒める）が3つ以上あり、あいさつと重ならず、長すぎない", () => {
    const { sulky, praise } = theme.character.homeMoods;
    const { missed, returned, milestone } = theme.character.greeting;
    for (const lines of [sulky, praise]) {
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(new Set(lines).size).toBe(lines.length);
      for (const line of lines) {
        expect([...missed, ...returned, ...milestone]).not.toContain(line);
        const filled = fillDays(line, 999);
        expect(filled).not.toContain("{");
        expect([...filled].length).toBeLessThanOrEqual(40);
      }
    }
    // 拗ねるセリフには、日数を入れない（さぼった日数は数えない）。
    for (const line of sulky) expect(line).not.toContain("{days}");
  });

  it("その日初めて開いたときのセリフが揃っていて、長すぎない", () => {
    const { missed, returned, milestone } = theme.character.greeting;
    expect(missed.length).toBeGreaterThanOrEqual(3);
    expect(returned.length).toBeGreaterThanOrEqual(2);
    expect(milestone.length).toBeGreaterThanOrEqual(3);
    for (const lines of [missed, returned, milestone]) {
      expect(new Set(lines).size).toBe(lines.length);
    }
    for (const line of [...missed, ...returned]) {
      expect([...line].length).toBeLessThanOrEqual(40);
    }
    for (const line of milestone) {
      expect(line).toContain("{days}");
      expect([...fillDays(line, 100)].length).toBeLessThanOrEqual(40);
    }
  });

  it("ガチャの景品が12枠すべてにあり、名前が重ならず、長すぎない", () => {
    const { prizes } = theme.gacha;
    expect(Object.keys(prizes).sort()).toEqual(
      GACHA_SLOTS.map(({ slot }) => slot).sort(),
    );
    const list = Object.values(prizes);
    expect(new Set(list.map(({ name }) => name)).size).toBe(list.length);
    for (const { name, text, image } of list) {
      expect([...name].length).toBeLessThanOrEqual(16);
      expect([...text].length).toBeLessThanOrEqual(40);
      // セリフの「」は画面が付ける。
      expect(text).not.toMatch(/^「|」$/);
      if (image !== undefined) {
        expect(image).toMatch(/^\/gacha\/[a-z0-9-]+\.webp$/);
        readFileSync(new URL(`../../public${image}`, import.meta.url));
      }
    }
  });

  it("ガチャの称号は「称号「…」」の形で、セットしたときは中身だけを出す", () => {
    const { name } = theme.gacha.prizes[TITLE_SLOT];
    expect(name).toMatch(/^称号「[^「」]+」$/);
    expect(titleFromPrizeName(name)).toBe(name.slice(3, -1));
    // 称号はレベルの称号と重ならない。
    expect(theme.progress.ranks).not.toContain(titleFromPrizeName(name));
  });

  it("特別な称号は短く、ほかの称号と重ならず、セリフは長すぎない", () => {
    const { name, text } = theme.gacha.specialTitle;
    expect([...name].length).toBeLessThanOrEqual(10);
    expect(name).not.toMatch(/[「」]/);
    expect(theme.progress.ranks).not.toContain(name);
    expect(titleFromPrizeName(theme.gacha.prizes[TITLE_SLOT].name)).not.toBe(name);
    expect([...text].length).toBeLessThanOrEqual(40);
    expect(text).not.toMatch(/^「|」$/);
  });

  it("キャラクターの絵が public/ にあり、重すぎない", () => {
    const { images } = theme.character;
    if (images === null) return;
    for (const path of Object.values(images)) {
      expect(path).toMatch(/^\/characters\/[a-z-]+\.webp$/);
      const file = readFileSync(new URL(`../../public${path}`, import.meta.url));
      expect(file.toString("latin1", 8, 12)).toBe("WEBP");
      expect(file.length).toBeLessThan(120 * 1024);
    }
  });

  it("CSSを壊す文字を含まない", () => {
    for (const value of Object.values(themeToCssVars(theme))) {
      expect(value).not.toMatch(/[;{}<\\]/);
    }
  });
});

describe("世界線どうしの違い", () => {
  it("名前・キャラ・配色・飾りが重ならない", () => {
    const all = WORLD_IDS.map((id) => themes[id]);
    for (const pick of [
      all.map((t) => t.displayName),
      all.map((t) => t.character.name),
      all.map((t) => t.colors.primary),
      all.map((t) => t.colors.background),
      all.map((t) => t.decor.ornament),
      all.map((t) => t.decor.panelTexture),
      all.map((t) => t.decor.corner),
      all.map((t) => t.character.images?.scene ?? t.id),
      all.map((t) => t.quiz.stage.gaugeLabel),
      all.map((t) => t.gacha.specialTitle.name),
    ]) {
      expect(new Set(pick).size).toBe(WORLD_IDS.length);
    }
  });
});

describe("ウィンドウとリボンの飾り", () => {
  it.each(WORLD_IDS)("%s の地の模様は、グラデーションだけで、文字を邪魔しない濃さ", (id) => {
    const { panelTexture } = themes[id].decor;
    expect(panelTexture).toMatch(/^(repeating-)?(linear|radial)-gradient\(/);
    // 色は rgb(r g b / a) か transparent だけ。16進や名前の色は使わない。
    expect(panelTexture).not.toMatch(/#[0-9a-f]{3,8}\b|\b(white|black|rgba|hsla?)\b/i);
    const alphas = [...panelTexture.matchAll(/rgb\(\d+ \d+ \d+ \/ ([\d.]+)\)/g)].map((m) =>
      Number(m[1]),
    );
    expect(alphas.length).toBeGreaterThan(0);
    for (const alpha of alphas) expect(alpha).toBeLessThanOrEqual(0.08);
    // 濃さの書いていない rgb() はない。
    expect(panelTexture.match(/rgb\(/g)?.length ?? 0).toBe(alphas.length);
  });

  it.each(WORLD_IDS)("%s の四隅の飾りは SVG のパスだけ、リボンは clip-path の形", (id) => {
    const { corner, cornerCount, ribbon } = themes[id].decor;
    expect(corner).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/);
    expect([1, 4]).toContain(cornerCount);
    expect(ribbon).toMatch(/^(polygon|inset)\(.+\)$/);
  });

  it("四隅の飾りは、数だけの角に、裏返して置く", () => {
    const four = cornerMask("M1 1h2Z", 4);
    expect(four.match(/url\(/g)).toHaveLength(4);
    for (const position of ["top left", "top right", "bottom left", "bottom right"]) {
      expect(four).toContain(`) ${position} / 16px 16px no-repeat`);
    }
    expect(four).toContain(encodeURIComponent("scale(-1 -1)"));
    const one = cornerMask("M1 1h2Z", 1);
    expect(one.match(/url\(/g)).toHaveLength(1);
    expect(one).toContain("top left");
    // HTML の中に置くので、山かっこはそのまま出さない。
    expect(four).not.toMatch(/[<>]/);
  });
});

describe("worldsToCss", () => {
  it("全世界線のCSSを出力する", () => {
    const css = worldsToCss();
    for (const id of WORLD_IDS) {
      expect(css).toContain(`[data-world="${id}"]{`);
      expect(css).toContain(`--theme-primary:${themes[id].colors.primary}`);
      expect(css).toContain(`--decor-ribbon:${themes[id].decor.ribbon}`);
      expect(css).toContain("--decor-corner-mask:url(");
    }
  });
});

describe("isWorldId", () => {
  it("既知の世界線だけを受け付ける", () => {
    expect(WORLD_IDS.every(isWorldId)).toBe(true);
    expect(isWorldId(DEFAULT_WORLD_ID)).toBe(true);
    for (const value of ["", "space", null, undefined, 1, "__proto__"]) {
      expect(isWorldId(value)).toBe(false);
    }
  });
});
