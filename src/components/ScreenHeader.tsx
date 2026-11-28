import type { ReactNode } from "react";
import { AccountLink } from "./AccountLink";
import { GachaLink } from "./GachaLink";
import { SoundButton } from "./SoundButton";
import { WorldButton } from "./WorldButton";

type Props = {
  title: string;
  subtitle: string;
  /**
   * 説明文の代わりに出すもの（ホームの、今日の日付と連続日数）。
   * PC版では、左メニューと重なる見出し（title）を読み上げ用だけにして、これを見出しとして見せる。
   */
  summary?: ReactNode;
};

/**
 * 全画面共通の見出し。右上から世界線、下の行からアカウント・ガチャ・音の設定へ進める。
 * PC版では、どれも左メニューにあるため出さない。
 */
export function ScreenHeader({ title, subtitle, summary }: Props) {
  return (
    <header className="panel flex flex-col gap-2 px-4 py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1
            className={`font-display text-xl whitespace-nowrap text-primary min-[360px]:text-2xl ${
              summary === undefined ? "" : "lg:sr-only"
            }`}
          >
            {title}
          </h1>
          {summary ?? <p className="text-xs text-accent">{subtitle}</p>}
        </div>
        <div className="contents lg:hidden">
          <WorldButton />
        </div>
      </div>
      <div className="flex items-center gap-2 lg:hidden">
        <div className="min-w-0 flex-1">
          <AccountLink />
        </div>
        <GachaLink />
        <SoundButton />
      </div>
    </header>
  );
}
