import type { QuizMoment } from "./cheer";

/** この数だけ続けて不正解なら、泣き顔にする。 */
export const MISS_STREAK = 3;

/** 最後から数えて、続けて不正解だった数。 */
export function missStreak(answers: readonly boolean[]): number {
  let count = 0;
  for (let index = answers.length - 1; index >= 0 && answers[index] === false; index -= 1) {
    count += 1;
  }
  return count;
}

/**
 * 今の答えで、ちょうど3問続けて不正解になったか。
 * 4問目では出さず、6問・9問と、もう一度3問続けたら出す。
 */
export function isMissStreak(answers: readonly boolean[]): boolean {
  const count = missStreak(answers);
  return count > 0 && count % MISS_STREAK === 0;
}

/** テストの場面で、丸い顔を替える表情の絵。替えないなら null。 */
export function quizFace(moment: QuizMoment): "happy" | "sad" | null {
  if (moment === "correct") return "happy";
  if (moment === "missStreak") return "sad";
  return null;
}

/** セリフを1文字出す間隔（ミリ秒）。 */
export const TYPE_STEP_MS = 30;

/**
 * セリフの1文字ずつの出る時刻（ミリ秒）。行が複数なら、前の行の後に続ける。
 * 絵文字などの2つで1文字の字も、1文字として数える。
 */
export function typeDelays(lines: readonly string[]): number[][] {
  let next = 0;
  return lines.map((line) =>
    Array.from(line, () => {
      const delay = next;
      next += TYPE_STEP_MS;
      return delay;
    }),
  );
}

/** すべての文字が出終わるまでの時間（ミリ秒）。 */
export function typeDuration(lines: readonly string[]): number {
  return lines.reduce((sum, line) => sum + Array.from(line).length, 0) * TYPE_STEP_MS;
}
