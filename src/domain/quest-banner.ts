import {
  ALL_CLEAR_REWARD,
  canClaim,
  MISSIONS,
  missionProgress,
  QUEST_REWARD,
  type DailyReward,
  type DailyStatus,
  type MissionKind,
} from "./daily";
import type { Quest } from "./weakness";

/**
 * クエスト達成の通知バナー。条件を満たした瞬間に、上から知らせる。
 * 対象は、今日のミッション3つ・全部達成ボーナス・今日のクエスト。
 * 1日の中で達成は減らないので、前に読んだ様子と比べれば、同じものを2回知らせることはない。
 */

export type QuestKey = MissionKind | "all_clear" | "quest";

/** 通知バナーを出しておく長さ。 */
export const QUEST_BANNER_MS = 5000;

/** 今日の達成の様子。day は朝4時区切りの日。 */
export type QuestSnapshot = {
  readonly day: string;
  readonly achieved: readonly QuestKey[];
};

/** 達成している（受け取り済みを含む）もの。 */
export function achievedQuests(status: DailyStatus, isQuestDone: boolean): QuestKey[] {
  const missions = MISSIONS.filter(({ kind }) => missionProgress(status, kind).isDone).map(
    ({ kind }) => kind,
  );
  const allClear =
    status.claimed.includes("all_clear") || canClaim(status, "all_clear")
      ? ["all_clear" as const]
      : [];
  return [...missions, ...allClear, ...(isQuestDone ? ["quest" as const] : [])];
}

/**
 * 前の様子と比べて、新しく達成したもの。
 * 前の様子がなければ（開いたばかり）、何も知らせない（もう達成していたものを、今知らせない）。
 * 日が変わっていたら、前の日の達成とは比べない（昨日の達成を、今日のものと取り違えない）。
 */
export function newlyAchieved(before: QuestSnapshot | null, after: QuestSnapshot): QuestKey[] {
  if (before === null) return [];
  const previous = before.day === after.day ? before.achieved : [];
  return after.achieved.filter((key) => !previous.includes(key));
}

/** 通知バナーの中身。 */
export type QuestBanner = {
  readonly key: QuestKey;
  readonly label: string;
  /** 報酬がなければ null。 */
  readonly reward: DailyReward | null;
  /** 押したときに移る場所（ホームのミッションか、今日のクエスト）。 */
  readonly href: string;
};

/** questTitle は世界線ごとの「今日のクエスト」の呼び方。 */
export function questBanner(key: QuestKey, questTitle: string, quest: Quest | null): QuestBanner {
  if (key === "quest") {
    // 報酬があるのは、目標のある苦手（weak）と学習不足（neglected）のクエストだけ。
    const hasReward = quest?.kind === "weak" || quest?.kind === "neglected";
    return { key, label: questTitle, reward: hasReward ? QUEST_REWARD : null, href: "/#quest" };
  }
  if (key === "all_clear") {
    return { key, label: "全部達成ボーナス", reward: ALL_CLEAR_REWARD, href: "/#missions" };
  }
  const mission = MISSIONS.find((item) => item.kind === key);
  return {
    key,
    label: mission?.label ?? key,
    reward: mission?.reward ?? null,
    href: "/#missions",
  };
}
