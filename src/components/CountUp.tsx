"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { COUNT_UP_MS, countUpValue } from "@/domain/count-up";

/**
 * 値が変わったとき、前の値から数え上げて見せる数。
 * 最初に描くときは、そのままの値（読み込みのたびに0から数えない）。
 * 動きを減らす設定では、すぐに新しい値にする。
 */
export function useCountUp(value: number): number {
  const isReduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    const duration = isReduced ? 0 : COUNT_UP_MS;
    let start: number | null = null;
    let frame = 0;
    const step = (time: number) => {
      start ??= time;
      const next = countUpValue(from, value, time - start, duration);
      shownRef.current = next;
      setShown(next);
      if (next !== value) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, isReduced]);

  // 動きを減らす設定では、数えている途中の数を一度も見せない。
  return isReduced ? value : shown;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION).matches;
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * 数え上げる数。読み上げと検索には、数えている途中でも新しい値を伝える。
 * format で、数のまわりの文字（「枚」など）も含めて書く。
 */
export function CountUp({
  value,
  format = String,
}: {
  value: number;
  format?: (value: number) => string;
}) {
  const shown = useCountUp(value);
  if (shown === value) return <>{format(value)}</>;
  return (
    <>
      <span aria-hidden="true" data-counting>
        {format(shown)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
