import { friendName, weekBars, type FriendProfile } from "@/domain/friends";
import { unlockedRankCount } from "@/domain/progress";
import { formatDuration } from "@/domain/study-time";
import type { Remote } from "@/lib/use-remote";
import { themes } from "@/themes";
import { isWorldId } from "@/themes/types";
import { HEADING, PANEL } from "./form-styles";
import { LoadingBlock } from "./LoadingBlock";
import { titleText } from "./title-text";

const HIDDEN = "非公開";

/** フレンドの称号。セットしていなければ、その世界線のレベルの称号。分からなければ空。 */
function profileTitle(profile: FriendProfile): string {
  if (profile.level === null) return "";
  if (profile.titleId !== null) return titleText(profile.titleId) ?? "";
  if (profile.world === null || !isWorldId(profile.world)) return "";
  return themes[profile.world].progress.ranks[unlockedRankCount(profile.level) - 1] ?? "";
}

/** フレンドのカードの中身。隠された項目は「非公開」と出す。 */
export function ProfileDetails({ profile }: { profile: FriendProfile }) {
  const world = profile.world !== null && isWorldId(profile.world) ? profile.world : null;
  const title = profileTitle(profile);
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
      <dt className="text-accent">世界線</dt>
      <dd>{world === null ? HIDDEN : themes[world].displayName}</dd>
      <dt className="text-accent">レベル</dt>
      <dd className="break-words">
        {profile.level === null ? HIDDEN : `Lv.${profile.level}${title === "" ? "" : `・${title}`}`}
      </dd>
      <dt className="text-accent">今日</dt>
      <dd>{profile.todaySeconds === null ? HIDDEN : formatDuration(profile.todaySeconds)}</dd>
      <dt className="text-accent">連続</dt>
      <dd>{profile.streak === null ? HIDDEN : `${profile.streak}日`}</dd>
    </dl>
  );
}

/**
 * 今週のがんばり。自分を先頭に、フレンドを名前の順に並べる（多い順にしない・順位を出さない）。
 * 棒は、並んだ中でいちばん多い人を最大にする。
 */
export function WeekPanel({ remote }: { remote: Remote<FriendProfile[]> }) {
  const { data, error } = remote;
  const bars = data === null ? [] : weekBars(data);
  return (
    <section aria-labelledby="week-title" className={PANEL}>
      <h2 id="week-title" className={HEADING}>
        今週のがんばり
      </h2>
      <p className="text-xs">月曜の朝4時からの学習時間です。順位はつけません。</p>
      {error !== null && <p role="alert">{error}</p>}
      {data === null && error === null && <LoadingBlock />}
      {data !== null && (
        <ul aria-label="今週の学習時間" className="flex flex-col gap-3">
          {data.map((profile, index) => {
            const percent = bars[index] ?? null;
            const name = profile.isMe ? "あなた" : friendName(profile.name);
            return (
              <li key={profile.linkId ?? "me"} className="flex flex-col gap-1">
                <p className="flex justify-between gap-2 text-sm">
                  <span className="min-w-0 break-words">{name}</span>
                  <span className="shrink-0 tabular-nums">
                    {profile.weekSeconds === null ? HIDDEN : formatDuration(profile.weekSeconds)}
                  </span>
                </p>
                <div
                  role="meter"
                  aria-label={`${name}の今週の学習時間`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent ?? 0}
                  aria-valuetext={
                    profile.weekSeconds === null ? HIDDEN : formatDuration(profile.weekSeconds)
                  }
                  className={`gauge h-3 overflow-hidden rounded-full border border-accent bg-background ${percent === null ? "opacity-40" : ""}`}
                >
                  <div
                    className="meter-fill h-full bg-accent"
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
