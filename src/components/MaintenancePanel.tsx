import { useState } from "react";
import { NOTICE_MAX, parseStatusUpdate, type AppStatusView } from "@/domain/app-status";
import { fetchAppStatus, saveAppStatus } from "@/lib/app-status-api";
import { useRemote } from "@/lib/use-remote";
import { ALERT, HEADING, PANEL, PRIMARY_BUTTON, TEXT_INPUT } from "./form-styles";
import { LoadingBlock } from "./LoadingBlock";

/** 管理の画面の、メンテナンスとお知らせの切り替え。 */
export function MaintenancePanel() {
  const { data, error, reload } = useRemote(fetchAppStatus);
  return (
    <section aria-labelledby="maintenance-panel-title" className={PANEL}>
      <h2 id="maintenance-panel-title" className={HEADING}>
        メンテナンスとお知らせ
      </h2>
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
      {data === null && error === null && <LoadingBlock />}
      {/* 読み直したら、入力欄も新しい値にする。 */}
      {data !== null && (
        <StatusForm key={`${data.maintenance}:${data.notice}`} current={data} onSaved={reload} />
      )}
    </section>
  );
}

function StatusForm({
  current,
  onSaved,
}: {
  current: AppStatusView;
  onSaved: () => Promise<void>;
}) {
  const [maintenance, setMaintenance] = useState(current.maintenance);
  const [notice, setNotice] = useState(current.notice ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setMessage(null);
    setError(null);
    const input = parseStatusUpdate({ maintenance, notice });
    if (!input.ok) {
      setError(input.error);
      return;
    }
    // メンテナンスを始めるときは、みんなが使えなくなるので確かめる。
    if (
      input.value.maintenance &&
      !current.maintenance &&
      !window.confirm("メンテナンスを始めますか？\n管理者のほかは、アプリを使えなくなります。")
    ) {
      return;
    }
    setIsSaving(true);
    const result = await saveAppStatus(input.value.maintenance, input.value.notice);
    setIsSaving(false);
    if (result.ok) {
      setMessage("保存しました。");
      await onSaved();
    } else {
      setError(result.error);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        今：{current.maintenance ? "メンテナンス中" : "いつもどおり"}
        {current.notice !== null && `・お知らせ「${current.notice}」`}
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={maintenance}
          onChange={(event) => setMaintenance(event.target.checked)}
          className="size-5"
        />
        メンテナンス中にする
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-accent">お知らせ（空なら出さない）</span>
        <input
          type="text"
          value={notice}
          onChange={(event) => setNotice(event.target.value)}
          maxLength={NOTICE_MAX}
          placeholder="例：21時から30分ほど、メンテナンスで止めます。"
          className={TEXT_INPUT}
        />
      </label>
      <p className="text-xs">切り替えが全員に届くまで、最大30秒ほどかかります。</p>
      <button
        type="button"
        onClick={() => void save()}
        disabled={isSaving}
        className={PRIMARY_BUTTON}
      >
        保存する
      </button>
      {message !== null && (
        <p role="status" className="text-sm">
          {message}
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
