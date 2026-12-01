import { MATERIAL_SLOTS } from "@/domain/exchange";
import { GACHA_RARITIES, GACHA_SLOTS, gachaItemId, type OwnedPrize } from "@/domain/gacha";
import { themes } from "@/themes";
import { WORLD_IDS, type WorldId } from "@/themes/types";
import { HEADING, ITEM, PANEL } from "./form-styles";

/** 素材の枠と、そのレアリティ。 */
const MATERIALS = GACHA_SLOTS.filter(({ slot }) => MATERIAL_SLOTS.includes(slot));

/**
 * すべての世界線の素材と、その数。今の世界線を最初に開いておく。
 * 持ったことのない素材は名前を伏せ、使い切った素材は 0 と出す。
 */
export function MaterialsPanel({
  current,
  collection,
}: {
  current: WorldId;
  collection: readonly OwnedPrize[];
}) {
  const copiesOf = (world: WorldId, slot: (typeof MATERIALS)[number]["slot"]) =>
    collection.find((item) => item.itemId === gachaItemId(world, slot))?.copies ?? null;
  const worlds = [current, ...WORLD_IDS.filter((world) => world !== current)];

  return (
    <section aria-label="持っている素材" className={PANEL}>
      <h2 className={HEADING}>持っている素材</h2>
      <p className="text-sm">素材は、世界線ごとの交換所で使えます。</p>
      <div className="flex flex-col gap-2">
        {worlds.map((world) => {
          const total = (rarity: "n" | "r") =>
            MATERIALS.filter((item) => item.rarity === rarity).reduce(
              (sum, { slot }) => sum + (copiesOf(world, slot) ?? 0),
              0,
            );
          return (
            <details key={world} open={world === current} className={ITEM}>
              <summary className="cursor-pointer font-bold">
                {themes[world].displayName}
                <span className="ml-2 inline-block text-xs font-normal whitespace-nowrap tabular-nums">
                  ノーマル{total("n")}個・レア{total("r")}個
                </span>
              </summary>
              <ul
                aria-label={`${themes[world].displayName}の素材`}
                className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm min-[400px]:grid-cols-2"
              >
                {MATERIALS.map(({ slot, rarity }) => {
                  const copies = copiesOf(world, slot);
                  const short = GACHA_RARITIES.find(({ id }) => id === rarity)?.short;
                  return (
                    <li key={slot} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 rounded-full border border-accent px-1.5 text-xs">
                          {short}
                        </span>
                        <span className={`truncate ${copies === null ? "opacity-60" : ""}`}>
                          {copies === null ? "？？？" : themes[world].gacha.prizes[slot].name}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">{copies ?? 0}個</span>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
    </section>
  );
}
