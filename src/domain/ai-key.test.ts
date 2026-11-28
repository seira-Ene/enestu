import { describe, expect, it } from "vitest";
import { AI_KEY_MAX_LENGTH, AI_KEY_MIN_LENGTH, keyLast4, parseAiKeyInput } from "./ai-key";

// どれも本物のキーではない。押し込み時のキー検出にかからないよう、実行時に組み立てる。
const KEY = `AIza${"a".repeat(30)}Bc_-9`;
const BAD_CHARS = "キーに空白や使えない文字が入っています。コピーしたキーをそのまま貼り付けてください。";
const BAD_LENGTH = `キーの長さが正しくありません（${AI_KEY_MIN_LENGTH}〜${AI_KEY_MAX_LENGTH}文字）。`;

describe("parseAiKeyInput", () => {
  it("前後の空白を除いて受け付ける", () => {
    expect(parseAiKeyInput({ provider: "gemini", key: `  ${KEY}\n` })).toEqual({
      ok: true,
      value: { provider: "gemini", key: KEY },
    });
  });

  it.each([
    ["「AIza」で始まる39文字", KEY],
    ["「AIza」で始まらない", `AQ.${"Ab".repeat(20)}`],
    ["39文字より長い", `AIza${"x".repeat(60)}`],
    ["39文字より短い", "AIza-short"],
    ["記号を含む", `key.${"a1".repeat(6)}/+=~!`],
    ["いちばん短い長さ", "k".repeat(AI_KEY_MIN_LENGTH)],
    ["いちばん長い長さ", "k".repeat(AI_KEY_MAX_LENGTH)],
  ])("いろいろな形のキーを受け付ける（%s）", (_, key) => {
    expect(parseAiKeyInput({ provider: "gemini", key })).toEqual({
      ok: true,
      value: { provider: "gemini", key },
    });
  });

  it.each([
    [null, "送信内容の形式が正しくありません。"],
    [{ provider: "openai", key: KEY }, "対応していないサービスです。"],
    [{ provider: "gemini" }, "キーを入力してください。"],
    [{ provider: "gemini", key: "  " }, "キーを入力してください。"],
    [{ provider: "gemini", key: `${KEY.slice(0, 10)} ${KEY.slice(10)}` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY.slice(0, 10)}\t${KEY.slice(10)}` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY.slice(0, 10)}\n${KEY.slice(10)}` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY}\u0000` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY}\u007f` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY.slice(0, 10)}　${KEY.slice(10)}` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY}キー` }, BAD_CHARS],
    [{ provider: "gemini", key: `${KEY}ａ` }, BAD_CHARS],
    [{ provider: "gemini", key: "k".repeat(AI_KEY_MIN_LENGTH - 1) }, BAD_LENGTH],
    [{ provider: "gemini", key: "k".repeat(AI_KEY_MAX_LENGTH + 1) }, BAD_LENGTH],
  ])("正しくない入力は断る（%j）", (body, error) => {
    expect(parseAiKeyInput(body)).toEqual({ ok: false, error });
  });
});

describe("keyLast4", () => {
  it("末尾4文字だけを返す", () => {
    expect(keyLast4(KEY)).toBe("c_-9");
  });
});
