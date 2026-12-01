import { describe, expect, it } from "vitest";
import {
  FRIEND_CODE_CHARS,
  formatFriendCode,
  friendName,
  friendShareUrl,
  incomingCount,
  normalizeFriendCode,
  parseFriendRequest,
  parseLinkAction,
  parseRowId,
  REQUEST_RESULTS,
  requestMessage,
  type FriendLink,
} from "./friends";

describe("コードの文字", () => {
  it("31種で、読み間違えやすい 0・O・1・I・L を使わない", () => {
    expect(FRIEND_CODE_CHARS).toHaveLength(31);
    expect(new Set(FRIEND_CODE_CHARS).size).toBe(31);
    for (const char of "0O1IL") expect(FRIEND_CODE_CHARS).not.toContain(char);
  });
});

describe("normalizeFriendCode", () => {
  it.each([
    ["K7QM-3XPA", "K7QM3XPA"],
    ["k7qm3xpa", "K7QM3XPA"],
    [" K7QM 3XPA ", "K7QM3XPA"],
    ["Ｋ７ＱＭ－３ＸＰＡ", "K7QM3XPA"],
  ])("%j → %s", (input, expected) => {
    expect(normalizeFriendCode(input)).toBe(expected);
  });

  it.each(["K7QM3XP", "K7QM3XPAB", "K7QM3XP0", "K7QM3XPO", "K7QM3XPI", "K7QM3XP!", ""])(
    "%j は形が違う",
    (input) => {
      expect(normalizeFriendCode(input)).toBeNull();
    },
  );
});

describe("見せ方", () => {
  it("4文字ずつ区切り、共有リンクにする", () => {
    expect(formatFriendCode("K7QM3XPA")).toBe("K7QM-3XPA");
    expect(friendShareUrl("https://example.com", "K7QM3XPA")).toBe(
      "https://example.com/friends?code=K7QM-3XPA",
    );
  });

  it("名前を消した人は、決まった呼び方にする", () => {
    expect(friendName("ハナ")).toBe("ハナ");
    expect(friendName(null)).toBe("名前のない主人公");
  });

  it("届いた申請だけを数える", () => {
    const link = (state: FriendLink["state"]): FriendLink => ({
      id: 1,
      state,
      name: null,
      since: "",
    });
    expect(
      incomingCount([link("incoming"), link("friend"), link("outgoing"), link("incoming")]),
    ).toBe(2);
    expect(incomingCount([])).toBe(0);
  });

  it("申請の結果ごとに、違う知らせを出す", () => {
    const messages = REQUEST_RESULTS.map(requestMessage);
    expect(new Set(messages).size).toBe(REQUEST_RESULTS.length);
    expect(requestMessage("too_many")).toContain("100人");
  });
});

describe("入力の検証", () => {
  it("申請のコードを整えて受け付ける", () => {
    expect(parseFriendRequest({ code: "k7qm-3xpa", extra: 1 })).toEqual({
      ok: true,
      value: { code: "K7QM3XPA" },
    });
    expect(parseFriendRequest({ code: "ABC" }).ok).toBe(false);
    expect(parseFriendRequest({ code: 12345678 }).ok).toBe(false);
    expect(parseFriendRequest(null).ok).toBe(false);
  });

  it("操作の種類", () => {
    for (const action of ["accept", "decline", "remove", "block"]) {
      expect(parseLinkAction({ action })).toEqual({ ok: true, value: action });
    }
    expect(parseLinkAction({ action: "delete" }).ok).toBe(false);
    expect(parseLinkAction({}).ok).toBe(false);
  });

  it.each([
    ["1", 1],
    ["42", 42],
    ["0", null],
    ["-1", null],
    ["01", null],
    ["1.5", null],
    ["abc", null],
    ["99999999999999999", null],
  ])("行の番号 %j → %j", (input, expected) => {
    expect(parseRowId(input)).toBe(expected);
  });
});
