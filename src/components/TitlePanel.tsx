import { useState, type FormEvent } from "react";
import { levelState } from "@/domain/progress";
import { ownedTitleIds, parseTitleId } from "@/domain/titles";
import { fetchGacha } from "@/lib/gacha-api";
import { fetchProgress } from "@/lib/progress-api";
import { saveTitle } from "@/lib/settings-api";
import { useRemote } from "@/lib/use-remote";
import { themes } from "@/themes";
import { WORLD_IDS, type WorldId } from "@/themes/types";
import { ALERT, HEADING, PANEL, PRIMARY_BUTTON } from "./form-styles";
import { LoadingBlock } from "./LoadingBlock";
import { useSettings } from "./SettingsProvider";
import { displayTitle, titleText } from "./title-text";
import { useWorld } from "./WorldProvider";

/** ラジオボタンで「自動」を表す値。 */
const AUTO = "auto";

/** 持っている称号から1つ選び、レベルのパネルとホームの見出しに出す。 */
export function TitlePanel() {
  const { theme } = useWorld();
  const settings = useSettings();
  const progress = useRemote(fetchProgress);
  const gacha = useRemote(fetchGacha);
  /** 選び中の称号。触るまでは、セットしてある称号。 */
  const [picked, setPicked] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadError = progress.error ?? gacha.error ?? settings.error;
  const isLoaded =
    progress.data !== null && gacha.data !== null && settings.data !== null;
  const level = progress.data === null ? 1 : levelState(progress.data).level;
  const owned =
    gacha.data === null
      ? []
      : ownedTitleIds(level, gacha.data.collection, gacha.data.crafted);
  const saved = settings.data?.titleId ?? null;
  const current = picked ?? saved ?? AUTO;
  // 今の世界線を先頭に。
  const worlds: WorldId[] = [theme.id, ...WORLD_IDS.filter((id) => id !== theme.id)];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    const titleId = current === AUTO ? null : current;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    const result = await saveTitle(titleId);
    if (result.ok) {
      await settings.reload();
      setPicked(null);
      setNotice(
        titleId === null
          ? "称号を自動（いちばん新しいレベルの称号）にしました。"
          : `称号を「${titleText(titleId) ?? ""}」にしました。`,
      );
    } else {
      setError(result.error);
    }
    setIsSaving(false);
  }

  return (
    <section aria-labelledby="title-title" id="title" className={PANEL}>
      <h2 id="title-title" className={HEADING}>
        称号
      </h2>
      <p>持っている称号から1つ選ぶと、レベルのパネルとホームの見出しに出ます。</p>
      {loadError !== null && (
        <p role="alert" className={ALERT}>
          {loadError}
        </p>
      )}
      {!isLoaded && loadError === null && <LoadingBlock />}
      {isLoaded && (
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3">
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="title"
              value={AUTO}
              checked={current === AUTO}
              onChange={() => setPicked(AUTO)}
              className="mt-1"
            />
            <span className="min-w-0 break-words">
              自動（今は「{displayTitle(theme, null, level)}」）
            </span>
          </label>
          {worlds.map((world) => {
            const ids = owned.filter((id) => parseTitleId(id)?.world === world);
            return (
              <fieldset key={world} className="flex flex-col gap-2">
                <legend className="mb-1 text-sm text-accent">
                  {themes[world].displayName}
                </legend>
                {ids.map((id) => (
                  <label key={id} className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="title"
                      value={id}
                      checked={current === id}
                      onChange={() => setPicked(id)}
                      className="mt-1"
                    />
                    <span className="min-w-0 break-words">
                      {titleText(id)}
                      <TitleSource id={id} />
                    </span>
                  </label>
                ))}
              </fieldset>
            );
          })}
          {error !== null && (
            <p role="alert" className={ALERT}>
              {error}
            </p>
          )}
          {notice !== null && (
            <p role="status" className={ALERT}>
              {notice}
            </p>
          )}
          <button type="submit" disabled={isSaving} className={PRIMARY_BUTTON}>
            {isSaving ? "保存しています…" : "この称号にする"}
          </button>
        </form>
      )}
    </section>
  );
}

/** レベルの称号には何も付けず、ガチャと交換の称号には、出どころを小さく添える。 */
function TitleSource({ id }: { id: string }) {
  const kind = parseTitleId(id)?.kind;
  if (kind !== "item" && kind !== "craft") return null;
  return (
    <span className="ml-1 text-xs opacity-80">{kind === "item" ? "（ガチャ）" : "（交換）"}</span>
  );
}
