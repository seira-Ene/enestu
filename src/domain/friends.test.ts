import { describe, expect, it } from "vitest";
import {
  ALL_VISIBLE,
  FRIEND_CODE_CHARS,
  formatFriendCode,
  friendName,
  friendShareUrl,
  incomingCount,
  normalizeFriendCode,
  parseFriendRequest,
  parseLinkAction,
  parseRowId,
  parseVisibility,
  REQUEST_RESULTS,
  requestMessage,
  VISIBILITY_ITEMS,
  weekBars,
  type FriendLink,
  type FriendProfile,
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

describe("見せる項目", () => {
  it("5項目で、最初はすべて見せる", () => {
    expect(VISIBILITY_ITEMS.map(({ label }) => label)).toEqual([
      "世界線",
      "レベルと称号",
      "今日の学習時間",
      "連続日数",
      "今週の学習時間",
    ]);
    expect(Object.values(ALL_VISIBLE)).toEqual([true, true, true, true, true]);
  });

  it("5項目すべてが true か false のときだけ受け付ける", () => {
    const value = { world: true, level: false, today: true, streak: false, week: true };
    expect(parseVisibility({ ...value, extra: 1 })).toEqual({ ok: true, value });
    expect(parseVisibility({ ...value, week: "yes" }).ok).toBe(false);
    expect(parseVisibility({ ...value, streak: undefined }).ok).toBe(false);
    expect(parseVisibility(null).ok).toBe(false);
  });
});

describe("weekBars", () => {
  const profile = (weekSeconds: number | null): FriendProfile => ({
    linkId: 1,
    isMe: false,
    name: null,
    world: null,
    titleId: null,
    level: null,
    todaySeconds: null,
    streak: null,
    weekSeconds,
  });

  it("いちばん多い人を100%にし、並び順は変えない。隠した人は null", () => {
    expect(weekBars([profile(300), profile(1200), profile(null), profile(0)])).toEqual([
      25,
      100,
      null,
      0,
    ]);
  });

  it("みんな0か非公開なら、棒は0", () => {
    expect(weekBars([profile(0), profile(null)])).toEqual([0, null]);
    expect(weekBars([])).toEqual([]);
  });
});
