import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  GACHA_RARITIES,
  highestRarity,
  parseItemId,
  pullSummary,
  rarityRank,
  ticketShortage,
  type Pull,
  type PullCount,
  type RarityId,
} from "@/domain/gacha";
import {
  CARD_PROMOTION_MS,
  CUTIN_MS,
  flashesOnFlip,
  ORB_PROMOTION_AT_MS,
  planPromotion,
  rarityBelow,
  revealScenes,
} from "@/domain/gacha-reveal";
import type { WorldTheme } from "@/themes/types";
import { CharacterArt } from "./CharacterArt";
import { ALERT, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./form-styles";
import { holdBgmDuck } from "@/lib/sound-engine";
import { PrizeCard } from "./PrizeCard";
import { useSound } from "./SoundProvider";

export type RevealedPull = Pull & { readonly isNew: boolean };

type Props = {
  theme: WorldTheme;
  /** null なら閉じている。 */
  pulls: readonly RevealedPull[] | null;
  /** 引くたびに変わる番号。同じ結果が続いても、演出を最初からやり直す。 */
  drawId: number;
  onClose: () => void;
  /** 閉じずに、続けて引くため。 */
  again: Again;
};

/** 結果の画面から、続けて引く。 */
type Again = {
  /** 今の券の枚数。 */
  readonly tickets: number;
  readonly isPulling: boolean;
  /** 続けて引けなかったときの知らせ。 */
  readonly error: string | null;
  readonly onPull: (count: PullCount) => void;
};

/** ためる → めくる → SSRのカットインとウルトラレア以上のスポットライトを1枚ずつ → まとめ。 */
type Stage =
  | { readonly kind: "charge" }
  | { readonly kind: "flip" }
  /** index は、revealScenes の何番目か。 */
  | { readonly kind: "scene"; readonly index: number }
  | { readonly kind: "done" };

/** 光がたまる時間。 */
export const CHARGE_MS = 1400;
/** 1枚めくるごとの間。 */
export const FLIP_STEP_MS = 140;
const FLIP_MS = 500;

/** 引いたときの演出。動きを減らす設定なら、すぐにまとめを見せる。 */
export function GachaReveal({ theme, pulls, drawId, onClose, again }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = pulls !== null;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  // 演出の間は、BGMを少し下げ続ける。
  useEffect(() => {
    holdBgmDuck(isOpen);
    return () => holdBgmDuck(false);
  }, [isOpen]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="gacha-reveal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="panel m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto p-4 text-text backdrop:bg-background/90"
    >
      {/* 引くたびに最初から演出する。 */}
      {pulls !== null && (
        <Reveal key={drawId} theme={theme} pulls={pulls} onClose={onClose} again={again} />
      )}
    </dialog>
  );
}

function Reveal({
  theme,
  pulls,
  onClose,
  again,
}: {
  theme: WorldTheme;
  pulls: readonly RevealedPull[];
  onClose: () => void;
  again: Again;
}) {
  const [stage, setStage] = useState<Stage>(() =>
    prefersReducedMotion() ? { kind: "done" } : { kind: "charge" },
  );
  // 昇格演出は、開いたときに1回だけ決める（結果は変えない）。
  const [promotion] = useState(() => planPromotion(pulls, Math.random));
  const scenes = useMemo(() => revealScenes(pulls), [pulls]);
  const highest = highestRarity(pulls);
  const { play } = useSound();
  const count = pulls.length;
  const promotionMs = promotion.cardIndex === null ? 0 : CARD_PROMOTION_MS;

  /** その場面に入ったときの音。isFirst は、最初に開いた場面か。 */
  const playFor = useCallback(
    (next: Stage, isFirst: boolean) => {
      const rank = rarityRank(highest);
      if (next.kind === "charge") {
        play("orb");
        if (promotion.orbFrom !== null) play("rankup", ORB_PROMOTION_AT_MS / 1000);
      }
      if (next.kind === "flip") {
        for (let index = 0; index < count; index += 1) {
          play("flip", (index * FLIP_STEP_MS) / 1000);
        }
        // スペシャルレア以上が混ざっていれば、めくり終わりに鈴を鳴らす。
        if (rank >= rarityRank("sr")) {
          play("rare", (FLIP_STEP_MS * (count - 1) + FLIP_MS + promotionMs) / 1000);
        }
        // 昇格するカードは、幕がはじけるときに鳴らす。
        if (promotion.cardIndex !== null) {
          play(
            "rankup",
            (promotion.cardIndex * FLIP_STEP_MS + FLIP_MS + CARD_PROMOTION_MS) / 1000,
          );
        }
      }
      if (next.kind === "scene") {
        play(scenes[next.index]?.kind === "cutin" ? "cutin" : "fanfare");
      }
      // 演出なしでまとめから見せるときも、珍しいものが出たことは音で伝える。
      if (next.kind === "done" && isFirst) {
        if (rank >= rarityRank("ur")) play("fanfare");
        else if (rank >= rarityRank("sr")) play("rare");
      }
    },
    [play, highest, count, promotion, promotionMs, scenes],
  );

  const goTo = useCallback(
    (next: Stage) => {
      setStage(next);
      playFor(next, false);
    },
    [playFor],
  );

  /** めくったあとの場面を、順に進める。 */
  const nextScene = useCallback(
    (index: number) => goTo(index < scenes.length ? { kind: "scene", index } : { kind: "done" }),
    [goTo, scenes.length],
  );

  // 開いたときの場面の音は、1回だけ鳴らす。
  const hasStarted = useRef(false);
  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    playFor(stage, true);
  }, [playFor, stage]);

  useEffect(() => {
    if (stage.kind === "charge") {
      const timer = setTimeout(() => goTo({ kind: "flip" }), CHARGE_MS);
      return () => clearTimeout(timer);
    }
    if (stage.kind === "flip") {
      const timer = setTimeout(
        () => nextScene(0),
        FLIP_STEP_MS * (count - 1) + FLIP_MS + promotionMs + 400,
      );
      return () => clearTimeout(timer);
    }
    // カットインは、待っていれば次へ進む。スポットライトは、押すまで待つ。
    if (stage.kind === "scene" && scenes[stage.index]?.kind === "cutin") {
      const timer = setTimeout(() => nextScene(stage.index + 1), CUTIN_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [stage, scenes, count, promotionMs, goTo, nextScene]);

  const skip = () => goTo({ kind: "done" });
  const scene = stage.kind === "scene" ? scenes[stage.index] : undefined;
  const scenePull = scene === undefined ? undefined : pulls[scene.index];

  return (
    <div className="flex flex-col gap-4">
      <h2 id="gacha-reveal-title" className="font-display text-xl text-primary">
        {stage.kind === "done" ? "ガチャの結果" : "ガチャ"}
      </h2>

      {stage.kind === "charge" && (
        <Charge theme={theme} rarity={highest} from={promotion.orbFrom} />
      )}
      {(stage.kind === "flip" || stage.kind === "done") && (
        <Cards
          theme={theme}
          pulls={pulls}
          isFlipping={stage.kind === "flip"}
          promotedIndex={promotion.cardIndex}
        />
      )}
      {stage.kind === "scene" && scene?.kind === "cutin" && scenePull !== undefined && (
        <Cutin
          key={stage.index}
          theme={theme}
          pull={scenePull}
          onNext={() => nextScene(stage.index + 1)}
        />
      )}
      {stage.kind === "scene" && scene?.kind === "spotlight" && (
        <Spotlight
          key={stage.index}
          theme={theme}
          pull={scenePull}
          onNext={() => nextScene(stage.index + 1)}
        />
      )}

      {stage.kind === "done" ? (
        <>
          <p role="status" className="text-sm">
            {pullSummary(pulls)}
          </p>
          <AgainButtons again={again} />
          <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
            閉じる
          </button>
        </>
      ) : (
        <button type="button" onClick={skip} className="self-end text-sm underline">
          飛ばす
        </button>
      )}
    </div>
  );
}

/** 閉じずに、続けて引くボタン。券が足りないボタンは押せず、足りない数を知らせる。 */
function AgainButtons({ again }: { again: Again }) {
  const { tickets, isPulling, error, onPull } = again;
  const shortage = ticketShortage(tickets);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onPull(1)}
          disabled={isPulling || tickets < 1}
          className={SECONDARY_BUTTON}
        >
          <span className="block text-xs">もう一度</span>
          単発
          <span className="block text-xs">券1枚</span>
        </button>
        <button
          type="button"
          onClick={() => onPull(10)}
          disabled={isPulling || tickets < 10}
          className={PRIMARY_BUTTON}
        >
          <span className="block text-xs">続けて</span>
          10連
          <span className="block text-xs">券10枚</span>
        </button>
      </div>
      <p className="text-sm">
        持っている券：<span className="tabular-nums">{tickets}</span>枚
        {shortage !== null && <span className="block text-accent">{shortage}</span>}
      </p>
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </div>
  );
}

/** 光の玉がたまる。色で、いちばん珍しいレアリティをほのめかす。from があれば、その色から途中で変わる。 */
function Charge({
  theme,
  rarity,
  from,
}: {
  theme: WorldTheme;
  rarity: RarityId;
  from: RarityId | null;
}) {
  const { images, name } = theme.character;
  const [isPromoted, setIsPromoted] = useState(false);
  useEffect(() => {
    if (from === null) return undefined;
    const timer = setTimeout(() => setIsPromoted(true), ORB_PROMOTION_AT_MS);
    return () => clearTimeout(timer);
  }, [from]);
  const shown = from !== null && !isPromoted ? from : rarity;
  const rank = rarityRank(shown);
  const message = isPromoted
    ? "……あれ？ 光が強くなった！"
    : rank >= rarityRank("ur")
      ? "まぶしい……！ これは、すごいよ！"
      : rank >= rarityRank("sr")
        ? "光ってる……！"
        : "なにが出るかな……";
  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <div
        className={`gacha-orb prize-frame ${isPromoted ? "gacha-orb-promote" : ""}`}
        data-rarity={shown}
        data-promoted={isPromoted ? "" : undefined}
        aria-hidden="true"
      />
      <p className="flex items-center gap-2 font-display">
        {images !== null && (
          <Image
            src={images.face}
            alt=""
            width={40}
            height={40}
            // 演出は短いので、後回しにせず読み込む。
            loading="eager"
            className="size-10 rounded-full"
          />
        )}
        <span>
          {name}：{message}
        </span>
      </p>
    </div>
  );
}

function Cards({
  theme,
  pulls,
  isFlipping,
  promotedIndex,
}: {
  theme: WorldTheme;
  pulls: readonly RevealedPull[];
  isFlipping: boolean;
  /** 1段下の色の幕をかけてめくるカード。なければ null。 */
  promotedIndex: number | null;
}) {
  return (
    <ol className={`grid gap-3 ${pulls.length === 1 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-5"}`}>
      {pulls.map((pull, index) => {
        const parsed = parseItemId(pull.itemId);
        if (parsed === null) return null;
        const flipDelay = index * FLIP_STEP_MS;
        const isPromoted = isFlipping && index === promotedIndex;
        // めくれたあと（昇格するなら、幕がはじけたあと）に光る。
        const flashDelay = flipDelay + FLIP_MS + (isPromoted ? CARD_PROMOTION_MS : 0);
        const flashes = isFlipping && flashesOnFlip(pull.rarity);
        return (
          <li
            key={pull.seq}
            data-rarity={pull.rarity}
            className={isFlipping ? `gacha-flip relative ${flashes ? "gacha-flash" : ""}` : ""}
            style={
              isFlipping
                ? ({
                    animationDelay: `${flipDelay}ms`,
                    "--flash-delay": `${flashDelay}ms`,
                  } as CSSProperties)
                : undefined
            }
          >
            <PrizeCard
              theme={theme}
              slot={parsed.slot}
              rarity={pull.rarity}
              copies={1}
              isNew={pull.isNew}
              isCompact={pulls.length > 1}
              hidesCount
            />
            {isPromoted && (
              <PromotionVeil
                rarity={rarityBelow(pull.rarity)}
                delayMs={flipDelay + FLIP_MS + CARD_PROMOTION_MS}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** 昇格するカードに、1段下の色の幕をかける。幕がはじけると「ランクアップ！」。 */
function PromotionVeil({ rarity, delayMs }: { rarity: RarityId; delayMs: number }) {
  return (
    <div
      data-promotion
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ "--veil-delay": `${delayMs}ms` } as CSSProperties}
    >
      <div className="gacha-veil prize-frame h-full" data-rarity={rarity}>
        <div className="font-display flex h-full items-center justify-center bg-background text-3xl text-primary">
          ？
        </div>
      </div>
      <p className="gacha-rankup font-display rounded-full bg-background px-3 py-0.5 text-sm whitespace-nowrap text-primary">
        ランクアップ！
      </p>
    </div>
  );
}

/** SSRを、キャラクターが割り込むカットインで見せる。待つか、押すと次へ。 */
function Cutin({
  theme,
  pull,
  onNext,
}: {
  theme: WorldTheme;
  pull: RevealedPull;
  onNext: () => void;
}) {
  const parsed = parseItemId(pull.itemId);
  if (parsed === null) return null;
  const prize = theme.gacha.prizes[parsed.slot];
  const label = GACHA_RARITIES.find(({ id }) => id === pull.rarity)?.label;
  return (
    // どこを押しても次へ進める。キーボードでは「次へ」のボタンを押す（押した合図が外の枠に届く）。
    <div
      data-cutin
      onClick={onNext}
      className="gacha-cutin relative flex cursor-pointer flex-col gap-3 overflow-hidden rounded-[min(var(--decor-radius),14px)] p-3"
      data-rarity={pull.rarity}
    >
      <div className="gacha-cutin-band absolute inset-0" aria-hidden="true" />
      <div className="gacha-cutin-art relative overflow-hidden rounded-[min(var(--decor-radius),12px)]">
        <CharacterArt theme={theme} kind="banner" />
      </div>
      <div className="gacha-cutin-text relative flex flex-col gap-1 rounded-[min(var(--decor-radius),12px)] bg-background p-3">
        <p className="font-display text-lg whitespace-nowrap text-primary min-[400px]:text-xl">{label}！</p>
        <p className="font-display break-words">
          {pull.isNew && <span className="mr-2 text-xs text-primary">NEW</span>}
          {prize.name}
        </p>
        <p className="leading-relaxed break-words">
          {theme.character.name}「{prize.text}」
        </p>
      </div>
      {/* 押すと、外の枠の onClick で次へ進む（ここで進めると、2回進めてしまう）。 */}
      <button type="button" className="relative self-end rounded-full bg-background px-4 py-1 text-sm">
        次へ ▶
      </button>
      <div
        className="gacha-cutin-timer absolute bottom-0 left-0 h-1 w-full bg-primary"
        style={{ animationDuration: `${CUTIN_MS}ms` }}
        aria-hidden="true"
      />
    </div>
  );
}

/** ウルトラレア以上を、光の筋の上で大きく見せる。 */
function Spotlight({
  theme,
  pull,
  onNext,
}: {
  theme: WorldTheme;
  pull: RevealedPull | undefined;
  onNext: () => void;
}) {
  const parsed = pull === undefined ? null : parseItemId(pull.itemId);
  if (pull === undefined || parsed === null) return null;
  const label = GACHA_RARITIES.find(({ id }) => id === pull.rarity)?.label;
  return (
    <div className="gacha-burst relative flex flex-col items-center gap-3 overflow-hidden rounded-[min(var(--decor-radius),14px)] p-4" data-rarity={pull.rarity}>
      <p className="font-display relative rounded-full bg-background px-4 py-1 text-2xl text-primary">
        {label}！
      </p>
      <div className="gacha-pop relative w-full max-w-sm">
        <PrizeCard
          theme={theme}
          slot={parsed.slot}
          rarity={pull.rarity}
          copies={1}
          isNew={pull.isNew}
          hidesCount
        />
      </div>
      <button type="button" onClick={onNext} className={`relative ${PRIMARY_BUTTON}`}>
        次へ
      </button>
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
