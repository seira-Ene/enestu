import "server-only";
import { levelState } from "@/domain/progress";
import { ownedTitleIds } from "@/domain/titles";
import type { Owner } from "./owner";

/** 持ち主が、その称号を持っているか。今のレベルと図鑑で確かめる。読めなければ例外。 */
export async function ownsTitle(owner: Owner, id: string): Promise<boolean> {
  const [totals, collection] = await Promise.all([
    owner.kind === "user"
      ? owner.db.rpc("my_progress_totals")
      : owner.db.rpc("progress_totals", { p_device_id: owner.id }),
    owner.kind === "user"
      ? owner.db.rpc("my_gacha_collection")
      : owner.db.rpc("gacha_collection", { p_device_id: owner.id }),
  ]);
  if (totals.error) throw totals.error;
  if (collection.error) throw collection.error;
  const row = totals.data[0];
  const { level } = levelState({
    studySeconds: row?.study_seconds ?? 0,
    correctCount: row?.correct_count ?? 0,
  });
  const owned = collection.data.map((item) => ({
    itemId: item.item_id,
    copies: item.copies,
  }));
  return ownedTitleIds(level, owned).includes(id);
}
