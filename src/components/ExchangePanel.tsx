import Link from "next/link";
import { useState } from "react";
import {
  canExchangeTitle,
  EXCHANGES,
  isXpExchange,
  materialStock,
  rarityMaterialCount,
  SPECIAL_TITLE_COST,
  XP_EXCHANGES,
  xpLeftToday,
  type ExchangeKind,
  type TicketExchange,
  type XpExchange,
} from "@/domain/exchange";
import { GACHA_RARITIES, type RarityId } from "@/domain/gacha";
import { levelState, unlockedRankCount } from "@/domain/progress";
import { exchangeMaterials, type GachaState } from "@/lib/gacha-api";
import { fetchProgress } from "@/lib/progress-api";
import type { Remote } from "@/lib/use-remote";
import type { WorldTheme } from "@/themes/types";
import { useCelebration } from "./Celebration";
import { ALERT, HEADING, ITEM, PANEL } from "./form-styles";
import { useSound } from "./SoundProvider";

const TICKET_EXCHANGES: readonly TicketExchange[] = ["ticket_n", "ticket_r"];
const XP_KINDS: readonly XpExchange[] = ["xp_n", "xp_r"];

const rarityLabel = (rarity: RarityId) =>
  GACHA_RARITIES.find(({ id }) => id === rarity)?.label ?? "";

/** 今のレベル。読めなければ null（レベルアップの知らせを出さないだけ）。 */
async function currentLevel(): Promise<number | null> {
  const result = await fetchProgress();
  return result.ok ? levelState(result.value).level : null;
}

/**
 * 今の世界線の素材を、券・経験値・特別な称号と交換する。
 * 足りるか・どれを使うか・1日の経験値の上限は、DBが決める。
 */
export function ExchangePanel({
  theme,
  remote,
}: {
  theme: WorldTheme;
  remote: Remote<GachaState>;
}) {
  const { data } = remote;
  const [busy, setBusy] = useState<ExchangeKind | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** 特別な称号と交換したときの、キャラクターのセリフ。 */
  const [titleLine, setTitleLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { play } = useSound();
  const { celebrate } = useCelebration();
  const { specialTitle } = theme.gacha;

  async function handleExchange(kind: ExchangeKind) {
    setBusy(kind);
    setNotice(null);
    setTitleLine(null);
    setError(null);
    const before = isXpExchange(kind) ? await currentLevel() : null;
    const result = await exchangeMaterials(kind, theme.id);
    if (result.ok && isXpExchange(kind)) {
      const after = await currentLevel();
      const gained = `経験値${XP_EXCHANGES[kind].xp}をもらいました。`;
      if (before !== null && after !== null && after > before) {
        // レベルが上がったら、学習のときと同じく大きめにお祝いする。
        play("levelup");
        celebrate("big");
        const hasNewRank = unlockedRankCount(after) > unlockedRankCount(before);
        setNotice(
          `${gained}Lv.${after}になりました！${hasNewRank ? "新しい称号とセリフ！" : ""}`,
        );
      } else {
        play("mission");
        celebrate("small");
        setNotice(gained);
      }
    } else if (result.ok) {
      play("mission");
      celebrate("small");
      if (kind === "title") {
        setNotice(`称号「${specialTitle.name}」を手に入れました。`);
        setTitleLine(specialTitle.text);
      } else {
        setNotice(`券${result.value.tickets}枚と交換しました。`);
      }
    } else {
      setError(result.error);
    }
    await remote.reload();
    setBusy(null);
  }

  if (data === null) return null;
  const collection = data.collection;
  const hasTitle = data.crafted.includes(theme.id);
  const stock = materialStock(theme.id, collection);
  const xpLeft = xpLeftToday(data.xpToday);

  return (
    <section aria-label="交換所" className={PANEL}>
      <h2 className={HEADING}>交換所</h2>
      <p className="text-sm">
        {theme.displayName}の素材を、券・経験値・特別な称号と交換できます。
      </p>
      <ul className="flex flex-col gap-2">
        {TICKET_EXCHANGES.map((kind) => {
          const { rarity, count, tickets } = EXCHANGES[kind];
          return (
            <li key={kind} className={ITEM}>
              <RateRow
                rarity={rarity}
                count={count}
                reward={`券${tickets}枚`}
                have={rarityMaterialCount(theme.id, collection, rarity)}
                blocked={null}
                isBusy={busy !== null}
                onExchange={() => void handleExchange(kind)}
              />
            </li>
          );
        })}
        <li className={`${ITEM} flex flex-col gap-2`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-bold">経験値と交換</p>
            <p className="text-xs tabular-nums">今日はあと{xpLeft}交換できます</p>
          </div>
          <p className="text-xs">レベルだけが上がります（券にはなりません）。</p>
          <ul aria-label="経験値と交換" className="flex flex-col gap-2">
            {XP_KINDS.map((kind) => {
              const { rarity, count, xp } = XP_EXCHANGES[kind];
              return (
                <li key={kind}>
                  <RateRow
                    rarity={rarity}
                    count={count}
                    reward={`経験値${xp}`}
                    have={rarityMaterialCount(theme.id, collection, rarity)}
                    blocked={xp > xpLeft ? "今日の分は終わりです" : null}
                    isBusy={busy !== null}
                    onExchange={() => void handleExchange(kind)}
                  />
                </li>
              );
            })}
          </ul>
        </li>
        {/* 称号の名前が長いので、名前・必要な素材・ボタンを縦に並べる。 */}
        <li className={`${ITEM} flex flex-col gap-2`}>
          <div className="min-w-0">
            <p className="font-bold">
              特別な称号
              <span className="whitespace-nowrap">「{specialTitle.name}」</span>
            </p>
            <p className="text-xs">
              素材6種を{SPECIAL_TITLE_COST}個ずつ・{theme.displayName}で1回だけ
            </p>
          </div>
          {!hasTitle && (
            <ul
              aria-label="必要な素材"
              className="grid grid-cols-1 gap-x-3 gap-y-1 text-xs min-[400px]:grid-cols-2"
            >
              {stock.map(({ slot, count }) => (
                <li key={slot} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">{theme.gacha.prizes[slot].name}</span>
                  <span
                    className={`shrink-0 tabular-nums ${count >= SPECIAL_TITLE_COST ? "" : "opacity-60"}`}
                  >
                    {Math.min(count, SPECIAL_TITLE_COST)}/{SPECIAL_TITLE_COST}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-end gap-3">
            {hasTitle ? (
              <>
                <span className="text-xs opacity-80">交換済み</span>
                <Link href="/account#title" className="text-xs text-accent underline">
                  称号をセットする
                </Link>
              </>
            ) : (
              <ExchangeButton
                label={`素材を特別な称号「${specialTitle.name}」と交換する`}
                blocked={canExchangeTitle(theme.id, collection) ? null : "素材が足りません"}
                isBusy={busy !== null}
                onExchange={() => void handleExchange("title")}
              />
            )}
          </div>
        </li>
      </ul>
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {titleLine !== null && (
        <p className="font-display leading-relaxed break-words">
          {theme.character.name}「{titleLine}」
        </p>
      )}
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </section>
  );
}

/** 「ノーマルの素材10個 → 券1枚」のような、同じレアリティの素材をまとめて使う交換の1行。 */
function RateRow({
  rarity,
  count,
  reward,
  have,
  blocked,
  isBusy,
  onExchange,
}: {
  rarity: RarityId;
  count: number;
  /** もらえるもの（「券1枚」「経験値25」）。 */
  reward: string;
  have: number;
  /** 素材のほかに、交換できない理由。なければ null。 */
  blocked: string | null;
  isBusy: boolean;
  onExchange: () => void;
}) {
  const material = `${rarityLabel(rarity)}の素材`;
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        {/* 狭い画面でも、言葉の途中では折り返さない。 */}
        <p className="text-sm font-bold min-[400px]:text-base">
          <span className="whitespace-nowrap">{material}</span>
          <wbr />
          <span className="whitespace-nowrap">{count}個</span>{" "}
          <span className="whitespace-nowrap">→ {reward}</span>
        </p>
        <p className="text-xs tabular-nums">
          持っている数：{have}個
          {have < count && `（あと${count - have}個）`}
        </p>
      </div>
      <ExchangeButton
        label={`${material}${count}個を${reward}と交換する`}
        blocked={have < count ? "素材が足りません" : blocked}
        isBusy={isBusy}
        onExchange={onExchange}
      />
    </div>
  );
}

function ExchangeButton({
  label,
  blocked,
  isBusy,
  onExchange,
}: {
  label: string;
  /** 交換できない理由。交換できるなら null。 */
  blocked: string | null;
  isBusy: boolean;
  onExchange: () => void;
}) {
  if (blocked !== null) return <span className="shrink-0 text-xs opacity-60">{blocked}</span>;
  return (
    <button
      type="button"
      onClick={onExchange}
      disabled={isBusy}
      aria-label={label}
      className="button-primary shrink-0 px-3 py-2 text-sm disabled:opacity-50"
    >
      交換する
    </button>
  );
}
