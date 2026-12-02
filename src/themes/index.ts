import { cafe } from "./cafe";
import { detective } from "./detective";
import { dungeon } from "./dungeon";
import { live } from "./live";
import { otome } from "./otome";
import { WORLD_IDS, type WorldId, type WorldTheme } from "./types";

export const themes: Readonly<Record<WorldId, WorldTheme>> = {
  dungeon,
  otome,
  detective,
  live,
  cafe,
};

export const DEFAULT_WORLD_ID: WorldId = "dungeon";

/** 四隅の飾りの CSS マスク。左上に描いたパスを、裏返してほかの角にも置く。 */
export function cornerMask(path: string, count: 1 | 4): string {
  const placements = [
    ["top left", ""],
    ["top right", "translate(24 0) scale(-1 1)"],
    ["bottom left", "translate(0 24) scale(1 -1)"],
    ["bottom right", "translate(24 24) scale(-1 -1)"],
  ].slice(0, count);
  return placements
    .map(([position, transform]) => {
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill-rule='evenodd' transform='${transform}' d='${path}'/></svg>`;
      return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${position} / 16px 16px no-repeat`;
    })
    .join(", ");
}

/** 世界線の見た目を、globals.css が参照するCSSの宣言にする。 */
export function themeToCssVars({
  colors,
  decor,
}: WorldTheme): Readonly<Record<string, string>> {
  return {
    "--theme-primary": colors.primary,
    "--theme-background": colors.background,
    "--theme-surface": colors.surface,
    "--theme-text": colors.text,
    "--theme-accent": colors.accent,
    "--decor-radius": decor.radius,
    "--decor-button-radius": decor.buttonRadius,
    "--decor-panel-border": decor.panelBorder,
    "--decor-panel-shadow": decor.panelShadow,
    "--decor-button-shadow": decor.buttonShadow,
    "--decor-ornament": `"${decor.ornament}"`,
    "--decor-panel-texture": decor.panelTexture,
    "--decor-corner-mask": cornerMask(decor.corner, decor.cornerCount),
    "--decor-ribbon": decor.ribbon,
    "color-scheme": decor.colorScheme,
  };
}

/**
 * 全世界線の見た目を、data-world 属性で切り替わるCSSにする。
 * 属性を変えるだけで切り替わるため、描画前に選択を反映できる。
 */
export function worldsToCss(): string {
  return WORLD_IDS.map((id) => {
    const declarations = Object.entries(themeToCssVars(themes[id]))
      .map(([name, value]) => `${name}:${value}`)
      .join(";");
    return `[data-world="${id}"]{${declarations}}`;
  }).join("\n");
}
