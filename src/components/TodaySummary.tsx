"use client";

import { dailyDay, formatDayLabel, type DailyStatus } from "@/domain/daily";
import { useHydrated } from "@/lib/use-hydrated";
import type { Remote } from "@/lib/use-remote";
import { CountUp } from "./CountUp";

/**
 * ホームの見出しに出す、今日の日付と連続ログインの日数、セットした称号。
 * スマホでは説明文の代わりに小さく1行、PC版では見出しとして大きく出す。
 * 日付は朝4時（日本時間）で切り替わる。DBから届くまでは、端末の時計で書く。
 */
export function TodaySummary({
  remote,
  title = null,
}: {
  remote: Remote<DailyStatus>;
  /** 出す称号。まだ届いていなければ null。 */
  title?: string | null;
}) {
  const isHydrated = useHydrated();
  const status = remote.data;
  // サーバーと端末で日付が食い違わないよう、描き終わってから端末の時計を使う。
  const day = status?.day ?? (isHydrated ? dailyDay(new Date()) : null);
  const streak = status?.streak ?? 0;
  return (
    <p
      data-today-summary
      className="flex min-h-4 flex-wrap items-baseline gap-x-3 text-xs text-accent lg:min-h-8 lg:gap-x-4"
    >
      {day !== null && (
        <span className="whitespace-nowrap lg:font-display lg:text-2xl lg:text-primary">{formatDayLabel(day)}</span>
      )}
      {streak > 0 && (
        <span className="whitespace-nowrap lg:rounded-full lg:border lg:border-accent lg:px-3 lg:py-0.5 lg:text-base">
          <CountUp value={streak} format={(days) => `連続ログイン ${days}日`} />
        </span>
      )}
      {/* 狭い画面では2行まで折り返し、それでも収まらない分を省く。 */}
      {title !== null && (
        <span data-title className="line-clamp-2 w-full min-w-0 break-words lg:text-sm">
          称号：{title}
        </span>
      )}
    </p>
  );
}
