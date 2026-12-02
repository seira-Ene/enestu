import { describe, expect, it } from "vitest";
import {
  ADMIN_NOTE_MAX,
  isSupportStatus,
  parseAdminSupportUpdate,
  parseSupportFilter,
  supportKindLabel,
  supportNotification,
  supportStatusLabel,
  webhookKind,
} from "./admin";

describe("状態と種類", () => {
  it("状態は3つ。名前を日本語で出す", () => {
    expect(["new", "in_progress", "done"].every(isSupportStatus)).toBe(true);
    expect(isSupportStatus("closed")).toBe(false);
    expect(supportStatusLabel("in_progress")).toBe("対応中");
    expect(supportKindLabel("request")).toBe("ご要望・アイデア");
    expect(supportKindLabel("unknown")).toBe("unknown");
  });
});

describe("parseSupportFilter", () => {
  it.each([
    ["", { status: null, before: null }],
    ["?status=done&before=120", { status: "done", before: 120 }],
    ["?status=closed&before=0", { status: null, before: null }],
    ["?before=-1", { status: null, before: null }],
    ["?before=1.5", { status: null, before: null }],
  ])("%s", (query, expected) => {
    expect(parseSupportFilter(new URLSearchParams(query))).toEqual(expected);
  });
});

describe("parseAdminSupportUpdate", () => {
  it("状態とメモを受け付け、メモの前後の空白を除く。メモがなければ空", () => {
    expect(parseAdminSupportUpdate({ status: "done", note: "  直しました \n" })).toEqual({
      ok: true,
      value: { status: "done", note: "直しました" },
    });
    expect(parseAdminSupportUpdate({ status: "new" })).toEqual({
      ok: true,
      value: { status: "new", note: "" },
    });
    expect(parseAdminSupportUpdate({ status: "new", note: "あ".repeat(ADMIN_NOTE_MAX) }).ok).toBe(
      true,
    );
  });

  it.each([
    [null, "送信内容の形式が正しくありません。"],
    [{ status: "closed" }, "状態が正しくありません。"],
    [{ status: "done", note: 1 }, "メモの形式が正しくありません。"],
    [
      { status: "done", note: "あ".repeat(ADMIN_NOTE_MAX + 1) },
      "メモは2000文字以内で書いてください。",
    ],
  ])("正しくない内容は断る（%j）", (body, error) => {
    expect(parseAdminSupportUpdate(body)).toEqual({ ok: false, error });
  });
});

describe("通知", () => {
  it("Slack の Incoming Webhook と、それ以外（Discord）を見分ける。URLでなければ送らない", () => {
    expect(webhookKind("https://hooks.slack.com/services/T/B/X")).toBe("slack");
    expect(webhookKind("https://discord.com/api/webhooks/1/abc")).toBe("discord");
    expect(webhookKind("http://localhost:54999/webhook")).toBe("discord");
    expect(webhookKind("not a url")).toBeNull();
    expect(webhookKind("ftp://example.com/hook")).toBeNull();
  });

  it("種類・送った人の種類・管理画面のリンクだけを送る。形は送り先に合わせる", () => {
    const discord = supportNotification("bug", false, "https://enestu.vercel.app/admin", "discord");
    expect(discord).toEqual({
      content:
        "📮 新しいお問い合わせ：不具合の報告（未ログインの端末から）\n管理画面：https://enestu.vercel.app/admin",
    });
    const slack = supportNotification("request", true, "https://x.example/admin", "slack");
    expect(slack).toEqual({
      text: "📮 新しいお問い合わせ：ご要望・アイデア（ログインした人から）\n管理画面：https://x.example/admin",
    });
  });
});
