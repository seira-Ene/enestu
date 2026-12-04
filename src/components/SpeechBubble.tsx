"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { typeDelays, typeDuration } from "@/domain/expression";

type Props = {
  name: string;
  lines: readonly string[];
  className: string;
  /** 話しかけられるときだけ渡す。 */
  onTalk?: () => void;
};

/**
 * キャラクターのセリフ。1文字ずつ出す（動きを減らす設定では、すぐ全文）。
 * 文字は最初から全部置き、見た目だけを1文字ずつ出すので、読み上げには最初から全文が届く。
 * 出している途中に吹き出しを押すと、すぐ全文にする。出し終わっていれば、話しかける。
 * 見た目は RPG のメッセージウィンドウ。出し終わると、右下で「▼」が点滅する。
 */
export function SpeechBubble({ name, lines, className, onTalk }: Props) {
  const key = lines.join("\n");
  /** 全文にしたセリフ。セリフが変わったら、また1文字ずつ出す。 */
  const [skipped, setSkipped] = useState<string | null>(null);
  const isSkipped = skipped === key;
  /** 出し終わる時刻。描き直しには使わないので、状態にしない。 */
  const typedUntil = useRef(0);
  // セリフの中身が変わったときだけ数え直す（同じセリフで描き直しても、延ばさない）。
  useEffect(() => {
    typedUntil.current = performance.now() + typeDuration(key.split("\n"));
  }, [key]);

  function isTyping(): boolean {
    if (isSkipped) return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return performance.now() < typedUntil.current;
  }

  function handleBubble() {
    if (isTyping()) setSkipped(key);
    else onTalk?.();
  }

  const delays = typeDelays(lines);
  return (
    <div
      className={`panel message-window relative px-4 pt-5 pb-5 ${className}`}
      data-typed={isSkipped ? "skipped" : undefined}
      onClick={onTalk === undefined ? handleBubble : undefined}
    >
      <span className="message-name absolute -top-3 left-3 px-3 py-0.5 text-xs font-bold">
        {name}
      </span>
      <div aria-live="polite" className="font-display leading-relaxed">
        {lines.map((line, lineIndex) => (
          // セリフが変わったら、1文字目から出し直す。
          <p key={`${key}\n${lineIndex}`}>
            {Array.from(line, (char, index) => (
              <span
                key={index}
                className="type-char"
                style={{ animationDelay: `${delays[lineIndex]?.[index] ?? 0}ms` }}
              >
                {char}
              </span>
            ))}
          </p>
        ))}
      </div>
      {/* 出し終わったら（全文にしたら、すぐ）出す、次をうながす印。飾りなので読み上げない。 */}
      <span
        aria-hidden="true"
        className="message-next"
        style={{ "--typed-ms": `${typeDuration(lines)}ms` } as CSSProperties}
      />
      {onTalk !== undefined && (
        <>
          {/* 吹き出し全体を押せるようにする。読み上げとキー操作は、下のボタンが受け持つ。 */}
          <span
            aria-hidden="true"
            onClick={handleBubble}
            className="absolute inset-0 cursor-pointer"
          />
          <button
            type="button"
            onClick={onTalk}
            aria-label={`${name}に話しかける`}
            className="absolute -top-3 right-3 rounded-full border border-primary bg-surface px-3 py-0.5 text-xs text-text"
          >
            話しかける
          </button>
        </>
      )}
    </div>
  );
}
