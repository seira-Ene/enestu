import Link from "next/link";
import { useState } from "react";
import {
  canExchangeTitle,
  EXCHANGES,
  materialStock,
  SPECIAL_TITLE_COST,
  ticketMaterialCount,
  type ExchangeKind,
  type TicketExchange,
} from "@/domain/exchange";
import { GACHA_RARITIES } from "@/domain/gacha";
import { exchangeMaterials, type GachaState } from "@/lib/gacha-api";
import type { Remote } from "@/lib/use-remote";
import type { WorldTheme } from "@/themes/types";
import { useCelebration } from "./Celebration";
import { ALERT, HEADING, ITEM, PANEL } from "./form-styles";
import { useSound } from "./SoundProvider";

const TICKET_EXCHANGES: readonly TicketExchange[] = ["ticket_n", "ticket_r"];

const rarityLabel = (kind: TicketExchange) =>
  GACHA_RARITIES.find(({ id }) => id === EXCHANGES[kind].rarity)?.label ?? "";

/** 今の世界線の素材を、券か特別な称号と交換する。足りるか・どれを使うかはDBが決める。 */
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
    const result = await exchangeMaterials(kind, theme.id);
    if (result.ok) {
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

  return (
    <section aria-label="交換所" className={PANEL}>
      <h2 className={HEADING}>交換所</h2>
      <p className="text-sm">{theme.displayName}の素材を、券や特別な称号と交換できます。</p>
      <ul className="flex flex-col gap-2">
        {TICKET_EXCHANGES.map((kind) => {
          const { count, tickets } = EXCHANGES[kind];
          const have = ticketMaterialCount(theme.id, collection, kind);
          const label = `${rarityLabel(kind)}の素材${count}個を券${tickets}枚と交換する`;
          return (
            <li key={kind} className={`${ITEM} flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                {/* 狭い画面でも、言葉の途中では折り返さない。 */}
                <p className="text-sm font-bold min-[400px]:text-base">
                  <span className="whitespace-nowrap">{rarityLabel(kind)}の素材</span>
                  <wbr />
                  <span className="whitespace-nowrap">{count}個</span>{" "}
                  <span className="whitespace-nowrap">→ 券{tickets}枚</span>
                </p>
                <p className="text-xs tabular-nums">
                  持っている数：{have}個
                  {have < count && `（あと${count - have}個）`}
                </p>
              </div>
              <ExchangeButton
                label={label}
                isReady={have >= count}
                isBusy={busy !== null}
                onExchange={() => void handleExchange(kind)}
              />
            </li>
          );
        })}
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
                isReady={canExchangeTitle(theme.id, collection)}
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

function ExchangeButton({
  label,
  isReady,
  isBusy,
  onExchange,
}: {
  label: string;
  isReady: boolean;
  isBusy: boolean;
  onExchange: () => void;
}) {
  if (!isReady) return <span className="shrink-0 text-xs opacity-60">素材が足りません</span>;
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
