"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  achievedQuests,
  newlyAchieved,
  QUEST_BANNER_MS,
  questBanner,
  type QuestBanner as Banner,
  type QuestSnapshot,
} from "@/domain/quest-banner";
import { questProgress, type Quest } from "@/domain/weakness";
import { fetchDailyStatus } from "@/lib/daily-api";
import { PROGRESS_SAVED_EVENT } from "@/lib/progress-events";
import { fetchStats } from "@/lib/stats-api";
import { rewardPreview } from "./reward-text";
import { useSound } from "./SoundProvider";
import { useWorld } from "./WorldProvider";

/** 今日の達成の様子と、今日のクエスト。読めなければ null。 */
async function readSnapshot(): Promise<{
  readonly snapshot: QuestSnapshot;
  readonly quest: Quest | null;
} | null> {
  const daily = await fetchDailyStatus();
  if (!daily.ok) return null;
  const stats = await fetchStats();
  const quest = stats.ok ? stats.value.quest : null;
  const isQuestDone =
    stats.ok && (questProgress(stats.value.quest, stats.value.stats)?.isAchieved ?? false);
  return {
    snapshot: { day: daily.value.day, achieved: achievedQuests(daily.value, isQuestDone) },
    quest,
  };
}

/**
 * クエスト達成の通知バナー。学習・解答・説明・受け取りを保存したら、達成の様子を読み直し、
 * 新しく達成したものを上から知らせる。押すとホームのミッションへ。5秒で消え、×でも閉じられる。
 * 開いたときにもう達成しているものは知らせない（その瞬間だけ知らせる）。
 */
export function QuestBanner() {
  const { theme } = useWorld();
  const { play } = useSound();
  const [queue, setQueue] = useState<readonly Banner[]>([]);
  /** 前に読んだ様子。新しく達成したものを見つけるために比べる。 */
  const before = useRef<QuestSnapshot | null>(null);
  const questTitle = theme.quest.title;

  /** 達成の様子を読み直し、前と比べて新しく達成したものを知らせる。最初の1回は、比べる元を作るだけ。 */
  const check = useCallback(async () => {
    const read = await readSnapshot();
    if (read === null) return;
    const { snapshot, quest } = read;
    const fresh = newlyAchieved(before.current, snapshot);
    before.current = snapshot;
    if (fresh.length === 0) return;
    play("mission");
    setQueue((current) => [...current, ...fresh.map((key) => questBanner(key, questTitle, quest))]);
  }, [play, questTitle]);

  useEffect(() => {
    void check();
    const onSaved = () => void check();
    window.addEventListener(PROGRESS_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(PROGRESS_SAVED_EVENT, onSaved);
  }, [check]);

  const current = queue[0];
  const dismiss = useCallback(() => setQueue((items) => items.slice(1)), []);

  // 5秒で消す。次があれば、続けて出す。
  useEffect(() => {
    if (current === undefined) return undefined;
    const timer = setTimeout(dismiss, QUEST_BANNER_MS);
    return () => clearTimeout(timer);
  }, [current, dismiss]);

  if (current === undefined) return null;
  return (
    <div
      role="status"
      data-quest-banner={current.key}
      className="quest-banner panel fixed inset-x-0 top-2 z-50 mx-auto flex w-[calc(100%-1rem)] max-w-md items-center gap-2 p-3"
    >
      <Link href={current.href} onClick={dismiss} className="flex min-w-0 flex-1 flex-col">
        <span className="font-display text-lg text-primary">クエスト達成！</span>
        <span className="text-sm break-words">
          {current.label}
          {current.reward !== null && `（報酬：${rewardPreview(current.reward)}）`}
        </span>
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="クエスト達成の知らせを閉じる"
        className="shrink-0 rounded-full px-2 py-1 text-lg"
      >
        ×
      </button>
    </div>
  );
}
