import { describe, expect, it } from "vitest";
import {
  homeMood,
  formatDayLabel,
  canClaim,
  dailyDay,
  dailyDayStart,
  daysBetween,
  fillDays,
  greetingFor,
  isDailyKind,
  LOGIN_REWARD,
  loginReward,
  MISSED_DAYS,
  missionProgress,
  parseDailyClaimRequest,
  PRAISE_STREAK,
  SULKY_GAP_DAYS,
  STREAK_BONUS_REWARD,
  type DailyStatus,
} from "./daily";

const status = (overrides: Partial<DailyStatus> = {}): DailyStatus => ({
  day: "2026-11-28",
  claimed: [],
  studySeconds: 0,
  answers: 0,
  explanations: 0,
  streak: 0,
  lastVisit: null,
  ...overrides,
});

describe("dailyDay", () => {
  it.each([
    ["2026-11-28T03:59:59+09:00", "2026-11-27"],
    ["2026-11-28T04:00:00+09:00", "2026-11-28"],
    ["2026-11-27T19:30:00Z", "2026-11-28"],
    ["2026-12-31T23:59:59+09:00", "2026-12-31"],
    ["2027-01-01T04:00:00+09:00", "2027-01-01"],
  ])("%s は %s", (at, day) => {
    expect(dailyDay(new Date(at))).toBe(day);
  });
});

describe("dailyDayStart", () => {
  it.each([
    ["2026-11-28T03:59:59+09:00", "2026-11-27T04:00:00+09:00"],
    ["2026-11-28T04:00:00+09:00", "2026-11-28T04:00:00+09:00"],
    ["2026-11-28T23:59:59+09:00", "2026-11-28T04:00:00+09:00"],
    ["2027-01-01T00:30:00+09:00", "2026-12-31T04:00:00+09:00"],
  ])("%s の日は %s から", (at, start) => {
    expect(dailyDayStart(new Date(at)).getTime()).toBe(Date.parse(start));
  });
});

describe("formatDayLabel", () => {
  it.each([
    ["2026-11-29", "11月29日（日）"],
    ["2026-11-30", "11月30日（月）"],
    ["2026-12-05", "12月5日（土）"],
    ["2027-01-01", "1月1日（金）"],
    ["2028-02-29", "2月29日（火）"],
  ])("%s は %s", (day, label) => {
    expect(formatDayLabel(day)).toBe(label);
  });

  it("端末の時間帯がどこでも、同じ曜日になる", () => {
    const original = process.env.TZ;
    try {
      // 日本より西（日付が前の日になる）の時間帯でも、ずれない。
      process.env.TZ = "America/Los_Angeles";
      expect(formatDayLabel("2026-11-29")).toBe("11月29日（日）");
    } finally {
      process.env.TZ = original;
    }
  });

  it("朝4時より前は、前の日として書く", () => {
    expect(formatDayLabel(dailyDay(new Date("2026-11-30T03:59:00+09:00")))).toBe("11月29日（日）");
    expect(formatDayLabel(dailyDay(new Date("2026-11-30T04:00:00+09:00")))).toBe("11月30日（月）");
  });
});

describe("daysBetween", () => {
  it("月や年をまたいでも数える", () => {
    expect(daysBetween("2026-11-28", "2026-11-28")).toBe(0);
    expect(daysBetween("2026-11-30", "2026-12-03")).toBe(3);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
  });
});

describe("loginReward", () => {
  it("ふだんは券1枚、7日ごとに券3枚とレアの素材", () => {
    expect(loginReward(1)).toBe(LOGIN_REWARD);
    expect(loginReward(6)).toBe(LOGIN_REWARD);
    expect(loginReward(7)).toBe(STREAK_BONUS_REWARD);
    expect(loginReward(8)).toBe(LOGIN_REWARD);
    expect(loginReward(14)).toBe(STREAK_BONUS_REWARD);
  });
});

describe("greetingFor", () => {
  it(`前回から${MISSED_DAYS}日以上空いたら、さびしがる`, () => {
    expect(greetingFor(status({ lastVisit: "2026-11-26" }))).toBeNull();
    expect(greetingFor(status({ lastVisit: "2026-11-25" }))).toEqual({
      kind: "missed",
      days: 3,
    });
  });

  it("今日で節目の連続日数になれば、喜ぶ", () => {
    expect(greetingFor(status({ streak: 2, lastVisit: "2026-11-27" }))).toEqual({
      kind: "milestone",
      days: 3,
    });
    expect(greetingFor(status({ streak: 3, lastVisit: "2026-11-27" }))).toBeNull();
    expect(greetingFor(status({ streak: 6, lastVisit: "2026-11-27" }))).toEqual({
      kind: "milestone",
      days: 7,
    });
  });

  it("初めての日と、今日もう受け取った後は、何もしない", () => {
    expect(greetingFor(status())).toBeNull();
    expect(
      greetingFor(status({ lastVisit: "2026-11-20", claimed: ["login"] })),
    ).toBeNull();
  });
});

describe("ミッション", () => {
  it("目標に届いたら、受け取れる", () => {
    expect(missionProgress(status({ studySeconds: 899 }), "study")).toEqual({
      current: 899,
      goal: 900,
      isDone: false,
    });
    expect(missionProgress(status({ studySeconds: 5000 }), "study")).toEqual({
      current: 900,
      goal: 900,
      isDone: true,
    });
    expect(canClaim(status({ answers: 4 }), "answers")).toBe(false);
    expect(canClaim(status({ answers: 5 }), "answers")).toBe(true);
    expect(canClaim(status({ explanations: 1 }), "explain")).toBe(true);
  });

  it("受け取った後は、もう受け取れない", () => {
    expect(canClaim(status({ claimed: ["login"] }), "login")).toBe(false);
    expect(
      canClaim(status({ answers: 9, claimed: ["answers"] }), "answers"),
    ).toBe(false);
  });

  it("全部の報酬は、3つとも受け取ってから", () => {
    expect(canClaim(status({ claimed: ["study", "answers"] }), "all_clear")).toBe(
      false,
    );
    expect(
      canClaim(status({ claimed: ["study", "answers", "explain"] }), "all_clear"),
    ).toBe(true);
  });

  it("知らない種類は受け付けない", () => {
    expect(isDailyKind("login")).toBe(true);
    expect(isDailyKind("cheat")).toBe(false);
  });
});

describe("fillDays", () => {
  it("{days} に日数を入れる", () => {
    expect(fillDays("{days}日連続！ {days}日目", 7)).toBe("7日連続！ 7日目");
  });
});

describe("parseDailyClaimRequest", () => {
  it("種類と世界線を受け付ける", () => {
    expect(parseDailyClaimRequest({ kind: "login", world: "cafe" })).toEqual({
      ok: true,
      value: { kind: "login", world: "cafe" },
    });
  });

  it("クエストは、種類と科目も受け付ける。ほかの種類では、クエストを無視する", () => {
    expect(
      parseDailyClaimRequest({
        kind: "quest",
        world: "live",
        quest: { kind: "neglected", subject: " 英語 ", extra: 1 },
      }),
    ).toEqual({
      ok: true,
      value: { kind: "quest", world: "live", quest: { kind: "neglected", subject: "英語" } },
    });
    expect(
      parseDailyClaimRequest({ kind: "study", world: "cafe", quest: { kind: "weak" } }),
    ).toEqual({ ok: true, value: { kind: "study", world: "cafe" } });
  });

  it.each([
    [{ kind: "quest", world: "cafe" }, "クエストの内容が正しくありません。"],
    [{ kind: "quest", world: "cafe", quest: null }, "クエストの内容が正しくありません。"],
    [
      { kind: "quest", world: "cafe", quest: { kind: "starter", subject: "数学" } },
      "クエストの内容が正しくありません。",
    ],
    [
      { kind: "quest", world: "mars", quest: { kind: "weak", subject: "数学" } },
      "世界線が正しくありません。",
    ],
  ])("正しくないクエストは断る（%j）", (body, error) => {
    expect(parseDailyClaimRequest(body)).toEqual({ ok: false, error });
  });

  it("クエストの科目が空なら断る", () => {
    const result = parseDailyClaimRequest({
      kind: "quest",
      world: "cafe",
      quest: { kind: "weak", subject: "  " },
    });
    expect(result.ok).toBe(false);
  });

  it.each([
    [null, "送信内容の形式が正しくありません。"],
    [{ kind: "cheat", world: "cafe" }, "受け取る種類が正しくありません。"],
    [{ kind: "login", world: "mars" }, "世界線が正しくありません。"],
  ])("正しくない内容は断る（%j）", (body, error) => {
    expect(parseDailyClaimRequest(body)).toEqual({ ok: false, error });
  });
});

describe("homeMood", () => {
  const base: DailyStatus = {
    day: "2026-11-29",
    claimed: [],
    studySeconds: 0,
    answers: 0,
    explanations: 0,
    streak: 0,
    lastVisit: null,
  };

  it("1日休んだ（2日以上空いた）日は、受け取ったあとも、その日ずっと拗ねる", () => {
    expect(SULKY_GAP_DAYS).toBe(2);
    expect(homeMood({ ...base, lastVisit: "2026-11-27" })).toEqual({ kind: "sulky" });
    expect(homeMood({ ...base, lastVisit: "2026-11-20" })).toEqual({ kind: "sulky" });
    expect(homeMood({ ...base, lastVisit: "2026-11-27", claimed: ["login"], streak: 1 })).toEqual({
      kind: "sulky",
    });
    // 昨日も来ていれば、拗ねない。
    expect(homeMood({ ...base, lastVisit: "2026-11-28" })).toBeNull();
  });

  it("今日を含めて2日以上続いた日は、その日ずっと褒める", () => {
    expect(PRAISE_STREAK).toBe(2);
    // 受け取る前は、昨日までの1日に今日を足して2日。
    expect(homeMood({ ...base, lastVisit: "2026-11-28", streak: 1 })).toEqual({ kind: "praise", days: 2 });
    // 昨日の分が途切れていれば（streak 0）、今日だけで1日。
    expect(homeMood({ ...base, streak: 0 })).toBeNull();
    // 受け取った後は、DBの日数が今日の分も含む。
    expect(homeMood({ ...base, lastVisit: "2026-11-28", claimed: ["login"], streak: 2 })).toEqual({ kind: "praise", days: 2 });
    expect(homeMood({ ...base, claimed: ["login"], streak: 1 })).toBeNull();
    expect(homeMood({ ...base, claimed: ["login", "study"], streak: 10 })).toEqual({ kind: "praise", days: 10 });
  });

  it("初めての日は、どちらでもない", () => {
    expect(homeMood(base)).toBeNull();
  });
});
