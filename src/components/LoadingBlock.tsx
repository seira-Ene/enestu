/** 帯の長さ（%）。順にくり返す。 */
const WIDTHS = [100, 82, 64];

/**
 * 読み込み中の仮表示。薄い帯を並べ、光をゆっくり流す（動きを減らす設定では流さない）。
 * 読み上げでは「読み込んでいます…」と伝える。
 */
export function LoadingBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-2 py-1" data-loading>
      <p className="sr-only">読み込んでいます…</p>
      {Array.from({ length: lines }, (_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className="loading-bar"
          style={{ width: `${WIDTHS[index % WIDTHS.length]}%` }}
        />
      ))}
    </div>
  );
}
