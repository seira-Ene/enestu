import { WORLD_IDS, isWorldId, type WorldId } from "@/themes/types";
import { gachaItemId, type OwnedPrize } from "./gacha";
import { RANK_LEVELS, unlockedRankCount } from "./progress";
import { fail, type ParseResult } from "./validation";

/**
 * セットできる称号。
 * rank：レベルで解放した称号（世界線の ranks の何番目か、1から）。
 * item：ガチャで当てた称号（その世界線の TITLE_SLOT の景品）。
 * craft：素材の交換でもらった、その世界線の特別な称号。
 * IDの形は supabase/migrations の user_settings_title_id_check と合わせる。
 */
export type TitleRef =
  | { readonly kind: "rank"; readonly world: WorldId; readonly index: number }
  | { readonly kind: "item" | "craft"; readonly world: WorldId };

/** ガチャの景品のうち、称号の枠。 */
export const TITLE_SLOT = "ssr1";

export function titleId(ref: TitleRef): string {
  switch (ref.kind) {
    case "rank":
      return `rank:${ref.world}:${ref.index}`;
    case "item":
      return `item:${gachaItemId(ref.world, TITLE_SLOT)}`;
    case "craft":
      return `craft:${ref.world}`;
  }
}

/** 称号のIDを読む。決まった形でなければ null。 */
export function parseTitleId(id: string): TitleRef | null {
  const rank = /^rank:([a-z]+):([1-9])$/.exec(id);
  if (rank !== null) {
    const [, world, index] = rank;
    const number = Number(index);
    if (!isWorldId(world) || number > RANK_LEVELS.length) return null;
    return { kind: "rank", world, index: number };
  }
  const item = /^item:([a-z]+)-([a-z0-9]+)$/.exec(id);
  if (item !== null) {
    const [, world, slot] = item;
    if (!isWorldId(world) || slot !== TITLE_SLOT) return null;
    return { kind: "item", world };
  }
  const craft = /^craft:([a-z]+)$/.exec(id);
  if (craft !== null) {
    const [, world] = craft;
    return isWorldId(world) ? { kind: "craft", world } : null;
  }
  return null;
}

/** 持っている称号のID。世界線の順に、レベルの称号、ガチャの称号、特別な称号の順で並べる。 */
export function ownedTitleIds(
  level: number,
  collection: readonly OwnedPrize[],
  /** 特別な称号と交換した世界線。 */
  crafted: readonly WorldId[] = [],
): string[] {
  const ranks = unlockedRankCount(level);
  return WORLD_IDS.flatMap((world) => {
    const ids = Array.from({ length: ranks }, (_, at) =>
      titleId({ kind: "rank", world, index: at + 1 }),
    );
    const item = gachaItemId(world, TITLE_SLOT);
    const hasItem = collection.some((prize) => prize.itemId === item && prize.copies > 0);
    return [
      ...ids,
      ...(hasItem ? [titleId({ kind: "item", world })] : []),
      ...(crafted.includes(world) ? [titleId({ kind: "craft", world })] : []),
    ];
  });
}

/** ガチャの景品名「称号「…」」から、かぎかっこの中だけを取り出す。 */
export function titleFromPrizeName(name: string): string {
  return /^称号「([^「」]+)」$/.exec(name)?.[1] ?? name;
}

/** 保存する称号。null なら、いちばん新しいレベルの称号を自動で出す。 */
export function parseTitleInput(value: unknown): ParseResult<string | null> {
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "string" || parseTitleId(value) === null) {
    return fail("称号の指定が正しくありません。");
  }
  return { ok: true, value };
}
