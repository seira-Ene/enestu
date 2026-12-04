import { describe, expect, it } from "vitest";
import {
  isWriteMethod,
  NOTICE_MAX,
  parseStatusUpdate,
  showsMaintenanceScreen,
  type AppStatusView,
} from "./app-status";

const view = (maintenance: boolean, isAdmin = false): AppStatusView => ({
  maintenance,
  notice: null,
  isAdmin,
});

describe("isWriteMethod", () => {
  it("保存の操作だけを止める", () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE", "post"]) {
      expect(isWriteMethod(method)).toBe(true);
    }
    for (const method of ["GET", "HEAD", "OPTIONS", "get"])
      expect(isWriteMethod(method)).toBe(false);
  });
});

describe("showsMaintenanceScreen", () => {
  it("メンテナンス中は、一般の人の画面を案内に置き換える", () => {
    for (const path of ["/", "/quiz", "/gacha", "/friends", "/accounts"]) {
      expect(showsMaintenanceScreen(path, view(true))).toBe(true);
    }
  });

  it("アカウント画面と管理の画面は、置き換えない（お問い合わせとログインのため）", () => {
    for (const path of ["/account", "/account/", "/admin", "/admin/x"]) {
      expect(showsMaintenanceScreen(path, view(true))).toBe(false);
    }
  });

  it("管理者と、メンテナンスでないときは置き換えない", () => {
    expect(showsMaintenanceScreen("/", view(true, true))).toBe(false);
    expect(showsMaintenanceScreen("/", view(false))).toBe(false);
  });
});

describe("parseStatusUpdate", () => {
  it("前後の空白を除き、お知らせがなければ空にする", () => {
    expect(parseStatusUpdate({ maintenance: true, notice: "  止めます  " })).toEqual({
      ok: true,
      value: { maintenance: true, notice: "止めます" },
    });
    expect(parseStatusUpdate({ maintenance: false })).toEqual({
      ok: true,
      value: { maintenance: false, notice: "" },
    });
    expect(parseStatusUpdate({ maintenance: false, notice: "あ".repeat(NOTICE_MAX) }).ok).toBe(
      true,
    );
  });

  it.each([
    [null, "送信内容の形式が正しくありません。"],
    [{ maintenance: "yes" }, "メンテナンスの切り替えが正しくありません。"],
    [{ maintenance: true, notice: 1 }, "お知らせの形式が正しくありません。"],
    [
      { maintenance: true, notice: "あ".repeat(NOTICE_MAX + 1) },
      "お知らせは200文字以内で書いてください。",
    ],
    [{ maintenance: true, notice: "1行目\n2行目" }, "お知らせは1行で書いてください。"],
    [{ maintenance: true, notice: "止め\u0007ます" }, "お知らせは1行で書いてください。"],
  ])("正しくない内容は断る（%j）", (body, error) => {
    expect(parseStatusUpdate(body)).toEqual({ ok: false, error });
  });
});
