import { unlockedRankCount } from "@/domain/progress";
import { parseTitleId, TITLE_SLOT, titleFromPrizeName } from "@/domain/titles";
import { themes } from "@/themes";
import type { WorldTheme } from "@/themes/types";

/** 称号のIDを、画面に出す文字にする。読めないIDなら null。 */
export function titleText(id: string): string | null {
  const ref = parseTitleId(id);
  if (ref === null) return null;
  const theme = themes[ref.world];
  switch (ref.kind) {
    case "rank":
      return theme.progress.ranks[ref.index - 1] ?? null;
    case "item":
      return titleFromPrizeName(theme.gacha.prizes[TITLE_SLOT].name);
    case "craft":
      return theme.gacha.specialTitle.name;
  }
}

/** 出す称号。セットしていなければ、今の世界線の、いちばん新しいレベルの称号。 */
export function displayTitle(
  theme: WorldTheme,
  titleId: string | null,
  level: number,
): string {
  const chosen = titleId === null ? null : titleText(titleId);
  return chosen ?? theme.progress.ranks[unlockedRankCount(level) - 1] ?? "";
}
