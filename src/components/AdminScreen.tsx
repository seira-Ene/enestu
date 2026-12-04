"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ADMIN_NOTE_MAX,
  ADMIN_PAGE_SIZE,
  isSupportStatus,
  SUPPORT_STATUSES,
  supportKindLabel,
  type AdminSupportCounts,
  type AdminSupportMessage,
  type SupportStatus,
} from "@/domain/admin";
import { fetchAdminSupport, updateAdminSupport, type AdminSupportPage } from "@/lib/admin-api";
import type { ApiResult } from "@/lib/api-client";
import { ALERT, HEADING, ITEM, PANEL, TEXT_INPUT } from "./form-styles";
import { LoadingBlock } from "./LoadingBlock";
import { MaintenancePanel } from "./MaintenancePanel";
import { ScreenHeader } from "./ScreenHeader";
import { ScreenLayout } from "./ScreenLayout";

type Loaded = {
  readonly messages: readonly AdminSupportMessage[];
  readonly counts: AdminSupportCounts;
  /** まだ続きがありそうか。 */
  readonly hasMore: boolean;
};

/** 管理者だけの画面。管理者でなければ、APIが404を返すので「ページが見つかりません」を出す。 */
export function AdminScreen() {
  const [filter, setFilter] = useState<SupportStatus | null>("new");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  /** 絞り込みをすばやく変えたとき、古い読み込みの結果を捨てるための番号。 */
  const latest = useRef(0);

  /** 読み込んだ結果を反映する。previous があれば、その後ろに続ける。 */
  const apply = useCallback(
    (requestId: number, result: ApiResult<AdminSupportPage>, previous: Loaded | null) => {
      if (requestId !== latest.current) return;
      if (result.ok) {
        const { messages, counts } = result.value;
        setLoaded({
          messages: [...(previous?.messages ?? []), ...messages],
          counts,
          hasMore: messages.length === ADMIN_PAGE_SIZE,
        });
        setError(null);
      } else {
        setError(result.error);
      }
      setIsLoading(false);
    },
    [],
  );

  const load = useCallback(
    (status: SupportStatus | null, before: number | null, previous: Loaded | null) => {
      const requestId = ++latest.current;
      void fetchAdminSupport(status, before).then((result) => apply(requestId, result, previous));
    },
    [apply],
  );

  useEffect(() => {
    // 絞り込みを変えたら、最初から読み直す。
    const requestId = ++latest.current;
    void fetchAdminSupport(filter, null).then((result) => apply(requestId, result, null));
  }, [filter, apply]);

  if (error !== null && loaded === null) {
    return (
      <ScreenLayout>
        <p role="alert" className={`panel ${ALERT}`}>
          {error}
        </p>
      </ScreenLayout>
    );
  }

  const last = loaded?.messages.at(-1);
  return (
    <ScreenLayout>
      <ScreenHeader title="管理" subtitle="お問い合わせとメンテナンス" />
      {/* 管理者だと分かってから（お問い合わせを読めてから）出す。 */}
      {loaded !== null && <MaintenancePanel />}
      <section aria-labelledby="admin-support-title" className={PANEL}>
        <h2 id="admin-support-title" className={HEADING}>
          お問い合わせ
        </h2>
        <div role="group" aria-label="状態で絞り込む" className="flex flex-wrap gap-2">
          {[{ id: null, label: "すべて" }, ...SUPPORT_STATUSES].map(({ id, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`rounded-full border-2 border-accent px-3 py-1 text-sm ${
                filter === id ? "bg-accent text-background" : ""
              }`}
            >
              {label}
              {id !== null && loaded !== null && (
                <span className="ml-1 tabular-nums">（{loaded.counts[id]}）</span>
              )}
            </button>
          ))}
        </div>
        {loaded === null && <LoadingBlock />}
        {loaded !== null && loaded.messages.length === 0 && (
          <p className="text-sm opacity-80">お問い合わせはありません。</p>
        )}
        {loaded !== null && (
          <ol className="flex flex-col gap-3">
            {loaded.messages.map((message) => (
              <li key={message.id}>
                <SupportItem message={message} onSaved={() => load(filter, null, null)} />
              </li>
            ))}
          </ol>
        )}
        {error !== null && (
          <p role="alert" className={ALERT}>
            {error}
          </p>
        )}
        {loaded?.hasMore === true && last !== undefined && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => {
              setIsLoading(true);
              load(filter, last.id, loaded);
            }}
            className="self-center underline disabled:opacity-50"
          >
            もっと見る
          </button>
        )}
      </section>
    </ScreenLayout>
  );
}

function SupportItem({ message, onSaved }: { message: AdminSupportMessage; onSaved: () => void }) {
  const [status, setStatus] = useState<SupportStatus>(message.status);
  const [note, setNote] = useState(message.adminNote ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setIsSaving(true);
    setNotice(null);
    setError(null);
    const result = await updateAdminSupport(message.id, status, note);
    setIsSaving(false);
    if (result.ok) {
      setNotice("保存しました。");
      onSaved();
    } else {
      setError(result.error);
    }
  }

  return (
    <article aria-label={`お問い合わせ ${message.id}`} className={`${ITEM} flex flex-col gap-2`}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="font-bold">{supportKindLabel(message.kind)}</span>
        <span className="tabular-nums">{formatDateTime(message.createdAt)}</span>
        <span>{message.byUser ? "ログインした人" : "未ログインの端末"}</span>
        {message.page !== null && <span>画面：{message.page}</span>}
      </p>
      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{message.body}</p>
      {message.replyEmail !== null && (
        <p className="text-sm break-all">
          返信先：
          <a href={`mailto:${message.replyEmail}`} className="text-accent underline">
            {message.replyEmail}
          </a>
        </p>
      )}
      <div className="flex flex-col gap-2 min-[480px]:flex-row min-[480px]:items-start">
        <label className="flex flex-col gap-1 text-xs min-[480px]:w-36">
          状態
          <select
            value={status}
            onChange={(event) => {
              if (isSupportStatus(event.target.value)) setStatus(event.target.value);
            }}
            className={TEXT_INPUT}
          >
            {SUPPORT_STATUSES.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-xs">
          メモ
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={ADMIN_NOTE_MAX}
            rows={2}
            className={TEXT_INPUT}
          />
        </label>
      </div>
      <button
        type="button"
        onClick={() => void save()}
        disabled={isSaving}
        aria-label={`お問い合わせ ${message.id} を保存`}
        className="button-primary self-end px-4 py-2 text-sm disabled:opacity-50"
      >
        保存
      </button>
      {notice !== null && (
        <p role="status" className="text-xs">
          {notice}
        </p>
      )}
      {error !== null && (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </article>
  );
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
