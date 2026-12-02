import { useId, useState, type FormEvent } from "react";
import {
  parseSupportInput,
  SUPPORT_BODY_MAX,
  SUPPORT_EMAIL_MAX,
  SUPPORT_KINDS,
  type SupportKind,
} from "@/domain/support";
import { postJson } from "@/lib/api-client";
import { ALERT, HEADING, PANEL, PRIMARY_BUTTON, TEXT_INPUT } from "./form-styles";

/** お問い合わせ・ご要望。未ログインでも送れる（ログインできないときの報告のため）。 */
export function SupportPanel() {
  const ids = useId();
  const [kind, setKind] = useState<SupportKind | "">("");
  const [body, setBody] = useState("");
  const [email, setEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setError(null);
    const input = parseSupportInput({
      kind,
      body,
      replyEmail: email,
      // どの画面から送ったか。不具合を調べる手がかりにする。
      page: window.location.pathname,
    });
    if (!input.ok) {
      setError(input.error);
      return;
    }
    setIsSending(true);
    const result = await postJson("/api/support", input.value);
    if (result.ok) {
      setNotice("送りました。ありがとうございます。");
      setKind("");
      setBody("");
      setEmail("");
    } else {
      setError(result.error);
    }
    setIsSending(false);
  }

  return (
    <section aria-labelledby={`${ids}-title`} id="support" className={PANEL}>
      <h2 id={`${ids}-title`} className={HEADING}>
        お問い合わせ・ご要望
      </h2>
      <p className="text-sm">
        不具合やご要望を、開発者に送れます。ログインしていなくても送れます。
      </p>
      <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-accent">種類</span>
          <select
            value={kind}
            onChange={(event) => {
              const found = SUPPORT_KINDS.find(({ id }) => id === event.target.value);
              setKind(found?.id ?? "");
            }}
            className={TEXT_INPUT}
          >
            <option value="">選んでください</option>
            {SUPPORT_KINDS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-accent">内容</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={SUPPORT_BODY_MAX}
            rows={5}
            placeholder="例：テストの画面で、答えを送ると止まってしまいます。"
            aria-describedby={`${ids}-count`}
            className={TEXT_INPUT}
          />
          <span id={`${ids}-count`} className="self-end text-xs tabular-nums">
            {body.length} / {SUPPORT_BODY_MAX}文字
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-accent">返信用のメールアドレス（任意）</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={SUPPORT_EMAIL_MAX}
            autoComplete="email"
            placeholder="返信が必要なときだけ"
            className={TEXT_INPUT}
          />
        </label>
        <button type="submit" disabled={isSending} className={PRIMARY_BUTTON}>
          送る
        </button>
      </form>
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
    </section>
  );
}
