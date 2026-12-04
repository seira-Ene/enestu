import { useState } from "react";
import { VISIBILITY_ITEMS, type FriendVisibility } from "@/domain/friends";
import { fetchVisibility, saveVisibility } from "@/lib/friends-api";
import { useRemote } from "@/lib/use-remote";
import { ALERT, HEADING, PANEL, PRIMARY_BUTTON } from "./form-styles";
import { LoadingBlock } from "./LoadingBlock";

/** フレンドに見せる項目。ログインした人だけに出す。主人公の名前は、いつも見える。 */
export function VisibilityPanel() {
  const { data, error } = useRemote(fetchVisibility);
  return (
    <section aria-labelledby="visibility-title" id="visibility" className={PANEL}>
      <h2 id="visibility-title" className={HEADING}>
        フレンドに見せる項目
      </h2>
      <p className="text-sm">
        チェックを外した項目は、フレンドに「非公開」と見えます。主人公の名前は、いつも見えます。
      </p>
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
      {data === null && error === null && <LoadingBlock />}
      {data !== null && <VisibilityForm initial={data} />}
    </section>
  );
}

function VisibilityForm({ initial }: { initial: FriendVisibility }) {
  const [visibility, setVisibility] = useState(initial);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setIsSaving(true);
    setNotice(null);
    setError(null);
    const result = await saveVisibility(visibility);
    setIsSaving(false);
    if (result.ok) setNotice("保存しました。");
    else setError(result.error);
  }

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">見せる項目</legend>
        {VISIBILITY_ITEMS.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={visibility[key]}
              onChange={(event) =>
                setVisibility((current) => ({ ...current, [key]: event.target.checked }))
              }
              className="size-5"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        onClick={() => void save()}
        disabled={isSaving}
        className={PRIMARY_BUTTON}
      >
        見せる項目を保存
      </button>
      {notice !== null && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </div>
  );
}
