/** 数字を数え上げる時間（ミリ秒）。 */
export const COUNT_UP_MS = 600;

/**
 * 数え上げの途中で見せる数。始めは速く、終わりはゆっくり近づく。
 * elapsed が時間を過ぎたら、ちょうど to にする。
 */
export function countUpValue(
  from: number,
  to: number,
  elapsed: number,
  duration = COUNT_UP_MS,
): number {
  if (elapsed >= duration) return to;
  const progress = Math.max(0, elapsed) / duration;
  const eased = 1 - (1 - progress) ** 3;
  return Math.round(from + (to - from) * eased);
}
