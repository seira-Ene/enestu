import Link from "next/link";
import {
  levelState,
  nextRankLevel,
  unlockedRankCount,
  XP_PER_CORRECT,
  XP_PER_MINUTE,
  type ProgressTotals,
} from "@/domain/progress";
import type { Remote } from "@/lib/use-remote";
import type { WorldTheme } from "@/themes/types";
import { HEADING, PANEL, SECONDARY_BUTTON } from "./form-styles";
import { useSettings } from "./SettingsProvider";
import { LoadingBlock } from "./LoadingBlock";
import { CountUp } from "./CountUp";
import { displayTitle } from "./title-text";

type Props = {
  theme: WorldTheme;
  remote: Remote<ProgressTotals>;
};

/** レベル・称号・解放されたセリフ。RPGのステータス窓の形にする。 */
export function LevelPanel({ theme, remote }: Props) {
  const { data, error, reload } = remote;
  const { label } = theme.progress;

  return (
    <section aria-label={label} className={PANEL}>
      <h2 className={HEADING}>{label}</h2>
      {error !== null && (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="underline"
          >
            もう一度読み込む
          </button>
        </div>
      )}
      {data === null && error === null && <LoadingBlock />}
      {data !== null && <LevelBody theme={theme} totals={data} />}
      <Link href="/gacha" className={SECONDARY_BUTTON}>
        ガチャを引く
      </Link>
    </section>
  );
}

/** 主人公の名前。まだ決めていなければ、決める画面へ進める。 */
function HeroName() {
  const { data } = useSettings();
  if (data === null) return <span className="opacity-60">…</span>;
  return data.heroName === null ? (
    <Link href="/account#hero" className="text-sm text-accent underline">
      主人公の名前を決める
    </Link>
  ) : (
    <span className="font-display text-lg break-words">{data.heroName}</span>
  );
}

function LevelBody({
  theme,
  totals,
}: {
  theme: WorldTheme;
  totals: ProgressTotals;
}) {
  const { stories } = theme.progress;
  const titleId = useSettings().data?.titleId ?? null;
  const { level, current, needed } = levelState(totals);
  const rankCount = unlockedRankCount(level);
  const nextRank = nextRankLevel(level);

  return (
    <>
      {/* ステータス窓：左に項目、右に値。 */}
      <dl className="status-table">
        <dt>なまえ</dt>
        <dd>
          <HeroName />
        </dd>
        <dt>称号</dt>
        <dd className="flex flex-col items-start gap-0.5">
          <span className="font-display text-xl break-words">
            {displayTitle(theme, titleId, level)}
          </span>
          <Link href="/account#title" className="text-xs text-accent underline">
            称号を変える
          </Link>
        </dd>
        <dt>レベル</dt>
        <dd className="font-display text-xl text-primary tabular-nums">Lv.{level}</dd>
      </dl>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="font-display text-sm text-primary">
            EXP
          </span>
          <div
            role="meter"
            aria-label="次のレベルまで"
            aria-valuemin={0}
            aria-valuemax={needed === 0 ? 1 : needed}
            aria-valuenow={needed === 0 ? 1 : current}
            className="gauge h-4 flex-1"
          >
            <div
              className="meter-fill h-full bg-accent motion-safe:transition-[width] motion-safe:duration-700"
              style={{
                width: `${needed === 0 ? 100 : (current / needed) * 100}%`,
              }}
            />
          </div>
        </div>
        <p className="flex flex-wrap justify-between gap-x-2 text-xs">
          {/* 狭い画面でも、言葉の途中では折り返さない。 */}
          <span>
            <span className="whitespace-nowrap">学習1分＝{XP_PER_MINUTE}、</span>
            <span className="whitespace-nowrap">正解1問＝{XP_PER_CORRECT}、</span>
            <wbr />
            <span className="whitespace-nowrap">素材の交換（券にはならない）</span>
          </span>
          <span className="tabular-nums">
            {needed === 0 ? (
              "最大レベル"
            ) : (
              <CountUp value={needed - current} format={(rest) => `NEXT ${rest}`} />
            )}
          </span>
        </p>
      </div>
      <details>
        <summary className="cursor-pointer text-sm">
          {theme.character.name}との思い出（{rankCount} / {stories.length}）
        </summary>
        <ol className="mt-2 flex flex-col gap-2">
          {stories.slice(0, rankCount).map((story) => (
            <li key={story} className="font-display leading-relaxed">
              「{story}」
            </li>
          ))}
        </ol>
        {nextRank !== null && (
          <p className="mt-2 text-sm opacity-80">
            続きは Lv.{nextRank} で解放されます。
          </p>
        )}
      </details>
    </>
  );
}
