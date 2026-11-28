"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  CELEBRATION_MS,
  celebrationParticles,
  PARTICLE_MS,
  type CelebrationSize,
  type Particle,
} from "@/domain/celebration";
import type { WorldId } from "@/themes/types";
import { useWorld } from "./WorldProvider";

/**
 * 世界線ごとのお祝い。画面全体に重ねて、約1.6秒で消える。
 * 押せず、読み上げもしない。動きを減らす設定では出さない。
 */

type CelebrationContextValue = {
  /** お祝いする。出ている間に呼ぶと、大きめを優先してやり直す。 */
  readonly celebrate: (size: CelebrationSize) => void;
};

const CelebrationContext = createContext<CelebrationContextValue>({ celebrate: () => {} });

export function useCelebration(): CelebrationContextValue {
  return useContext(CelebrationContext);
}

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const { theme } = useWorld();
  const [shown, setShown] = useState<{ size: CelebrationSize; id: number } | null>(null);
  const count = useRef(0);

  const celebrate = useCallback((size: CelebrationSize) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    count.current += 1;
    const id = count.current;
    // 大きめが出ている間は、そのまま大きめを見せ続ける。それ以外は、新しく出し直す。
    setShown((current) => (current?.size === "big" ? current : { size, id }));
  }, []);

  // 出し終わったら片付ける。
  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(() => setShown(null), CELEBRATION_MS + 100);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <CelebrationContext value={{ celebrate }}>
      {children}
      {shown !== null && (
        <CelebrationLayer key={shown.id} worldId={theme.id} size={shown.size} />
      )}
    </CelebrationContext>
  );
}

function CelebrationLayer({ worldId, size }: { worldId: WorldId; size: CelebrationSize }) {
  const Piece = CELEBRATIONS[worldId];
  return (
    <div
      aria-hidden="true"
      data-celebration={worldId}
      data-size={size}
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {celebrationParticles(size).map((particle, index) => (
        <Piece key={index} particle={particle} />
      ))}
    </div>
  );
}

type PieceProps = { particle: Particle };

/** 粒の共通の書き方。動きの強さは、CSS の変数で渡す。 */
function pieceStyle(
  particle: Particle,
  position: CSSProperties,
  vars: Record<`--${string}`, string | number>,
): CSSProperties {
  return {
    ...position,
    ...vars,
    "--scale": particle.scale,
    animationDelay: `${particle.delay}ms`,
    animationDuration: `${PARTICLE_MS}ms`,
  } as CSSProperties;
}

/** ダンジョン：火の粉が、下から舞い上がる。 */
function Spark({ particle }: PieceProps) {
  return (
    <span
      className="cel-particle cel-spark"
      data-variant={particle.variant}
      style={pieceStyle(
        particle,
        { left: `${particle.x * 100}%`, bottom: "-12px" },
        { "--drift": `${particle.drift * 80}px`, "--rise": `${-(40 + particle.y * 45)}vh` },
      )}
    />
  );
}

/** 乙女：花びらが、中央からふわっと広がって舞い落ちる。 */
function Petal({ particle }: PieceProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="cel-particle cel-petal"
      data-variant={particle.variant}
      style={pieceStyle(
        particle,
        { left: "50%", top: "42%" },
        {
          "--dx": `${particle.drift * 45}vw`,
          "--dy": `${-(8 + particle.y * 28)}vh`,
          "--turn": `${particle.turn * 300}deg`,
        },
      )}
    >
      <path d="M10 1c6 4 8 10 4 17-1-2-3-2-4 0-1-2-3-2-4 0C2 11 4 5 10 1z" />
    </svg>
  );
}

/** 探偵：星形のきらめきが、あちこちで光っては消える。 */
function Sparkle({ particle }: PieceProps) {
  return (
    <span
      className="cel-particle cel-star"
      data-variant={particle.variant}
      style={pieceStyle(
        particle,
        { left: `${4 + particle.x * 92}%`, top: `${6 + particle.y * 84}%` },
        { "--turn": `${particle.turn * 90}deg` },
      )}
    />
  );
}

/** ライブ：ピンク・水色・紫の紙吹雪が、上から降る。 */
function Confetti({ particle }: PieceProps) {
  return (
    <span
      className="cel-particle cel-confetti"
      data-variant={particle.variant}
      style={pieceStyle(
        particle,
        { left: `${particle.x * 100}%`, top: `${-4 - particle.y * 10}%` },
        { "--drift": `${particle.drift * 60}px`, "--turn": `${particle.turn * 720}deg` },
      )}
    />
  );
}

/** カフェ：コーヒー豆が跳ね、ハートと湯気がのぼる。 */
function CafeTreat({ particle }: PieceProps) {
  const kind = ["bean", "heart", "steam"][particle.variant];
  return (
    <span
      className={`cel-particle cel-${kind}`}
      data-variant={particle.variant}
      style={pieceStyle(
        particle,
        { left: `${25 + particle.x * 50}%`, bottom: "-16px" },
        {
          "--drift": `${particle.drift * 25}vw`,
          "--rise": `${-(25 + particle.y * 35)}vh`,
          "--turn": `${particle.turn * 540}deg`,
        },
      )}
    />
  );
}

/** 世界線ごとの、お祝いの粒。世界線を足したら、ここにも足す。 */
const CELEBRATIONS: Readonly<Record<WorldId, ComponentType<PieceProps>>> = {
  dungeon: Spark,
  otome: Petal,
  detective: Sparkle,
  live: Confetti,
  cafe: CafeTreat,
};
