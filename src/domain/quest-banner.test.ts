import { describe, expect, it } from "vitest";
import type { DailyStatus } from "./daily";
import { achievedQuests, newlyAchieved, QUEST_BANNER_MS, questBanner } from "./quest-banner";

const status = (fields: Partial<DailyStatus> = {}): DailyStatus => ({
  day: "2026-12-04",
  claimed: [],
  studySeconds: 0,
  answers: 0,
  explanations: 0,
  streak: 0,
  lastVisit: null,
  ...fields,
});

describe("achievedQuests", () => {
  it("目標に届いたミッションだけ。受け取り済みも、達成として数える", () => {
    expect(achievedQuests(status(), false)).toEqual([]);
    expect(achievedQuests(status({ studySeconds: 15 * 60 - 1, answers: 5 }), false)).toEqual([
      "answers",
    ]);
    expect(achievedQuests(status({ studySeconds: 15 * 60, claimed: ["study"] }), false)).toEqual([
      "study",
    ]);
  });

  it("全部達成ボーナスは、3つとも受け取ったら。今日のクエストは、達成していれば", () => {
    const all = status({
      studySeconds: 900,
      answers: 5,
      explanations: 1,
      claimed: ["study", "answers", "explain"],
    });
    expect(achievedQuests(all, true)).toEqual([
      "study",
      "answers",
      "explain",
      "all_clear",
      "quest",
    ]);
    expect(achievedQuests(status({ claimed: ["all_clear"] }), false)).toEqual(["all_clear"]);
  });
});

describe("newlyAchieved", () => {
  const snap = (day: string, achieved: Parameters<typeof newlyAchieved>[1]["achieved"]) => ({
    day,
    achieved,
  });

  it("前になかったものだけ。同じ様子のままなら、もう知らせない", () => {
    const before = snap("2026-12-04", ["study"]);
    const after = snap("2026-12-04", ["study", "answers", "quest"]);
    expect(newlyAchieved(before, after)).toEqual(["answers", "quest"]);
    expect(newlyAchieved(after, after)).toEqual([]);
  });

  it("開いたばかり（前の様子がない）なら、もう達成していても知らせない", () => {
    expect(newlyAchieved(null, snap("2026-12-04", ["study", "explain"]))).toEqual([]);
  });

  it("日が変わったら、前の日の達成とは比べない", () => {
    const before = snap("2026-12-03", ["study"]);
    expect(newlyAchieved(before, snap("2026-12-04", ["study"]))).toEqual(["study"]);
  });
});

describe("questBanner", () => {
  it("ミッションは、名前と報酬を出し、ホームのミッションへ移る", () => {
    expect(questBanner("study", "今日の探索", null)).toEqual({
      key: "study",
      label: "15分勉強する",
      reward: { tickets: 1, material: null },
      href: "/#missions",
    });
    expect(questBanner("all_clear", "今日の探索", null)).toMatchObject({
      label: "全部達成ボーナス",
      reward: { tickets: 1, material: null },
      href: "/#missions",
    });
  });

  it("今日のクエストは、世界線の呼び方で出す。報酬は苦手と学習不足のときだけ", () => {
    expect(questBanner("quest", "今日の探索", { kind: "weak", subject: "数学" })).toEqual({
      key: "quest",
      label: "今日の探索",
      reward: { tickets: 0, material: "r" },
      href: "/#quest",
    });
    expect(questBanner("quest", "今日の探索", { kind: "starter" }).reward).toBeNull();
    expect(questBanner("quest", "今日の探索", null).reward).toBeNull();
  });

  it("5秒で消える", () => {
    expect(QUEST_BANNER_MS).toBe(5000);
  });
});
