/**
 * お祝いの演出の、粒の並べ方。
 * 毎回同じ並びになるよう、決まった種から作る（でたらめにしない。テストで確かめられる）。
 * 位置や向きは 0〜1 などの割合で返し、どう動かすかは世界線ごとの見た目が決める。
 */

export type CelebrationSize = "big" | "small";

/** 粒の数。大きめは全問正解とレベルアップ、小さめはテストを解き終えたときと勉強の記録。 */
export const PARTICLE_COUNTS: Readonly<Record<CelebrationSize, number>> = {
  big: 30,
  small: 12,
};

/** 演出の長さ（ミリ秒）。最後の粒が消えるまで。 */
export const CELEBRATION_MS = 1600;
/** 1つの粒が動く長さ（ミリ秒）。残りの時間で、出始めを少しずつずらす。 */
export const PARTICLE_MS = 1200;

export type Particle = {
  /** 横の位置（0〜1）。 */
  readonly x: number;
  /** 縦の位置（0〜1）。 */
  readonly y: number;
  /** 大きさの倍率（0.6〜1.4）。 */
  readonly scale: number;
  /** 出始めの遅れ（ミリ秒、0〜400）。 */
  readonly delay: number;
  /** 横に流れる向きと強さ（-1〜1）。 */
  readonly drift: number;
  /** 回る向きと強さ（-1〜1）。 */
  readonly turn: number;
  /** 粒の種類（0・1・2）。色や形を替えるのに使う。 */
  readonly variant: 0 | 1 | 2;
};

/** 決まった種から、0以上1未満の数を順に作る（mulberry32）。 */
function sequence(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** お祝いの粒を並べる。同じ大きさと種なら、いつも同じ並びになる。 */
export function celebrationParticles(size: CelebrationSize, seed = 1): Particle[] {
  const next = sequence(seed);
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return Array.from({ length: PARTICLE_COUNTS[size] }, (_, index) => ({
    x: round(next()),
    y: round(next()),
    scale: round(0.6 + next() * 0.8),
    delay: Math.round(next() * (CELEBRATION_MS - PARTICLE_MS)),
    drift: round(next() * 2 - 1),
    turn: round(next() * 2 - 1),
    variant: (index % 3) as 0 | 1 | 2,
  }));
}
