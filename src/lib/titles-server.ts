import "server-only";
import { levelState } from "@/domain/progress";
import { ownedTitleIds } from "@/domain/titles";
import { isWorldId, type WorldId } from "@/themes/types";
import type { Owner } from "./owner";

/** 持ち主が、その称号を持っているか。今のレベル・図鑑・交換で確かめる。読めなければ例外。 */
export async function ownsTitle(owner: Owner, id: string): Promise<boolean> {
  const [totals, collection, crafted] = await Promise.all([
    owner.kind === "user"
      ? owner.db.rpc("my_progress_totals")
      : owner.db.rpc("progress_totals", { p_device_id: owner.id }),
    owner.kind === "user"
      ? owner.db.rpc("my_gacha_collection")
      : owner.db.rpc("gacha_collection", { p_device_id: owner.id }),
    readCraftedWorlds(owner),
  ]);
  if (totals.error) throw totals.error;
  if (collection.error) throw collection.error;
  const row = totals.data[0];
  const { level } = levelState({
    studySeconds: row?.study_seconds ?? 0,
    correctCount: row?.correct_count ?? 0,
    materialXp: row?.material_xp ?? 0,
  });
  const owned = collection.data.map((item) => ({
    itemId: item.item_id,
    copies: item.copies,
  }));
  return ownedTitleIds(level, owned, crafted).includes(id);
}

/** 特別な称号と交換した世界線。読めなければ例外。 */
export async function readCraftedWorlds(owner: Owner): Promise<WorldId[]> {
  const { data, error } = await owner.db
    .from("material_exchanges")
    .select("world_id")
    .eq("kind", "title")
    .eq(owner.column, owner.id);
  if (error) throw error;
  return [...new Set(data.map((row) => row.world_id).filter(isWorldId))];
}
