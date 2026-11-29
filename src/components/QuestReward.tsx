import { useState } from "react";
import { QUEST_REWARD, type DailyStatus, type RewardQuest } from "@/domain/daily";
import { GACHA_SLOTS, parseItemId } from "@/domain/gacha";
import { claimQuest } from "@/lib/daily-api";
import type { Remote } from "@/lib/use-remote";
import { themes } from "@/themes";
import type { WorldId } from "@/themes/types";
import { useCelebration } from "./Celebration";
import { ALERT } from "./form-styles";
import { PrizeCard } from "./PrizeCard";
import { rewardPreview, rewardText } from "./reward-text";
import { useSound } from "./SoundProvider";

type Props = {
  quest: RewardQuest;
  isAchieved: boolean;
  daily: Remote<DailyStatus>;
  /** 素材を選ぶ世界線。 */
  world: WorldId;
};

/** 今日のクエストの報酬。達成したら、1日1回受け取れる。達成したかはDBが確かめる。 */
export function QuestReward({ quest, isAchieved, daily, world }: Props) {
  const [isClaiming, setIsClaiming] = useState(false);
  const [itemId, setItemId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { play } = useSound();
  const { celebrate } = useCelebration();
  const reward = rewardPreview(QUEST_REWARD);

  async function handleClaim() {
    setIsClaiming(true);
    setError(null);
    const result = await claimQuest(quest, world);
    if (result.ok) {
      play("mission");
      celebrate("small");
      setItemId(result.value.itemId);
      setNotice(`受け取りました：${rewardText(result.value)}`);
    } else {
      setError(result.error);
    }
    await daily.reload();
    setIsClaiming(false);
  }

  const isClaimed = daily.data?.claimed.includes("quest") ?? false;
  const prize = itemId === null ? null : parseItemId(itemId);

  return (
    <div className="flex flex-col gap-2 border-t border-accent pt-3">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm">
          <span className="font-bold">達成の報酬</span>・{reward}
        </p>
        {daily.data !== null && (
          <ClaimState
            isClaimed={isClaimed}
            isAchieved={isAchieved}
            isClaiming={isClaiming}
            onClaim={() => void handleClaim()}
          />
        )}
      </div>
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {prize !== null && (
        <div className="max-w-60">
          <PrizeCard
            theme={themes[prize.world]}
            slot={prize.slot}
            rarity={GACHA_SLOTS.find(({ slot }) => slot === prize.slot)?.rarity ?? "r"}
            copies={1}
            hidesCount
          />
        </div>
      )}
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </div>
  );
}

function ClaimState({
  isClaimed,
  isAchieved,
  isClaiming,
  onClaim,
}: {
  isClaimed: boolean;
  isAchieved: boolean;
  isClaiming: boolean;
  onClaim: () => void;
}) {
  if (isClaimed) {
    return <span className="shrink-0 text-xs opacity-80">受け取り済み</span>;
  }
  if (!isAchieved) return <span className="shrink-0 text-xs opacity-60">未達成</span>;
  return (
    <button
      type="button"
      onClick={onClaim}
      disabled={isClaiming}
      aria-label="今日のクエストの報酬を受け取る"
      className="button-primary shrink-0 px-3 py-2 text-sm disabled:opacity-50"
    >
      受け取る
    </button>
  );
}
