import { describe, expect, it } from "vitest";
import {
  parseSupportInput,
  SUPPORT_BODY_MAX,
  SUPPORT_DAILY_LIMIT,
  SUPPORT_KINDS,
  SUPPORT_TOTAL_DAILY_LIMIT,
} from "./support";

const valid = { kind: "bug", body: "止まります", replyEmail: "", page: "/account" };

describe("決まり", () => {
  it("種類は3つ、上限は1人5件・全体200件・1000文字", () => {
    expect(SUPPORT_KINDS.map(({ label }) => label)).toEqual([
      "不具合の報告",
      "ご要望・アイデア",
      "その他",
    ]);
    expect(SUPPORT_DAILY_LIMIT).toBe(5);
    expect(SUPPORT_TOTAL_DAILY_LIMIT).toBe(200);
    expect(SUPPORT_BODY_MAX).toBe(1000);
  });
});

describe("parseSupportInput", () => {
  it("前後の空白を除き、メールを書かなければ null にする", () => {
    expect(parseSupportInput({ ...valid, body: "  止まります\n2行目  " })).toEqual({
      ok: true,
      value: { kind: "bug", body: "止まります\n2行目", replyEmail: null, page: "/account" },
    });
    expect(parseSupportInput({ ...valid, replyEmail: null }).ok).toBe(true);
    expect(parseSupportInput({ kind: "other", body: "x" })).toEqual({
      ok: true,
      value: { kind: "other", body: "x", replyEmail: null, page: null },
    });
  });

  it("返信用のメールアドレスは、前後の空白を除いて受け付ける", () => {
    expect(parseSupportInput({ ...valid, replyEmail: " hana@example.com " })).toMatchObject({
      ok: true,
      value: { replyEmail: "hana@example.com" },
    });
  });

  it("1000文字ちょうどは受け付け、1001文字は断る", () => {
    expect(parseSupportInput({ ...valid, body: "あ".repeat(SUPPORT_BODY_MAX) }).ok).toBe(true);
    expect(parseSupportInput({ ...valid, body: "あ".repeat(SUPPORT_BODY_MAX + 1) })).toEqual({
      ok: false,
      error: "内容は1000文字以内で書いてください。",
    });
  });

  it.each([
    [null, "送信内容の形式が正しくありません。"],
    [{ ...valid, kind: "praise" }, "お問い合わせの種類を選んでください。"],
    [{ ...valid, kind: "" }, "お問い合わせの種類を選んでください。"],
    [{ ...valid, body: " \n\t " }, "内容を書いてください。"],
    [{ ...valid, body: 1 }, "内容を書いてください。"],
    [{ ...valid, body: "止まり\u0000ます" }, "内容に使えない文字が含まれています。"],
    [{ ...valid, body: "止まり\u007fます" }, "内容に使えない文字が含まれています。"],
    [{ ...valid, replyEmail: "hana@example" }, "返信用のメールアドレスの形式が正しくありません。"],
    [
      { ...valid, replyEmail: "hana ko@example.com" },
      "返信用のメールアドレスの形式が正しくありません。",
    ],
    [
      { ...valid, replyEmail: `${"a".repeat(250)}@x.jp` },
      "返信用のメールアドレスの形式が正しくありません。",
    ],
    [{ ...valid, replyEmail: 1 }, "返信用のメールアドレスの形式が正しくありません。"],
  ])("正しくない内容は断る（%j）", (body, error) => {
    expect(parseSupportInput(body)).toEqual({ ok: false, error });
  });

  it("タブと改行は使える", () => {
    expect(parseSupportInput({ ...valid, body: "a\tb\r\nc" }).ok).toBe(true);
  });

  it("画面の場所の形が違えば、送るのは止めずに捨てる", () => {
    for (const page of ["https://evil.example", "/Account", `/${"a".repeat(100)}`, 1]) {
      expect(parseSupportInput({ ...valid, page })).toMatchObject({
        ok: true,
        value: { page: null },
      });
    }
  });
});
