import { isWorldId, type WorldId } from "@/themes/types";
import { parseHeroName } from "./hero-name";
import { parseTitleInput } from "./titles";
import { fail, type ParseResult } from "./validation";

/** 保存してある設定。まだ選んでいなければ null。 */
export type Settings = {
  readonly worldId: WorldId | null;
  readonly heroName: string | null;
  /** セットした称号のID。null なら、いちばん新しいレベルの称号を自動で出す。 */
  readonly titleId: string | null;
};

/** 変える項目だけを含む。 */
export type SettingsInput = {
  readonly worldId?: WorldId;
  /** null なら、名前を消す。 */
  readonly heroName?: string | null;
  /** null なら、自動に戻す。 */
  readonly titleId?: string | null;
};

export function parseSettingsInput(body: unknown): ParseResult<SettingsInput> {
  if (typeof body !== "object" || body === null) {
    return fail("送信内容の形式が正しくありません。");
  }
  const {
    worldId,
    heroName,
    titleId,
  }: Partial<Record<keyof SettingsInput, unknown>> = body;
  if (worldId === undefined && heroName === undefined && titleId === undefined) {
    return fail("変える設定がありません。");
  }
  if (worldId !== undefined && !isWorldId(worldId)) {
    return fail("世界線の指定が正しくありません。");
  }
  const name = heroName === undefined ? undefined : parseHeroName(heroName);
  if (name !== undefined && !name.ok) return name;
  const title = titleId === undefined ? undefined : parseTitleInput(titleId);
  if (title !== undefined && !title.ok) return title;
  return {
    ok: true,
    value: {
      ...(worldId !== undefined && { worldId }),
      ...(name !== undefined && { heroName: name.value }),
      ...(title !== undefined && { titleId: title.value }),
    },
  };
}
