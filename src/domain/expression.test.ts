import { describe, expect, it } from "vitest";
import {
  isMissStreak,
  missStreak,
  quizFace,
  TYPE_STEP_MS,
  typeDelays,
  typeDuration,
} from "./expression";

describe("missStreak", () => {
  it.each([
    [[], 0],
    [[true], 0],
    [[false], 1],
    [[true, false, false], 2],
    [[false, false, true], 0],
    [[false, true, false, false, false], 3],
  ])("%j は %d 問続けて不正解", (answers, count) => {
    expect(missStreak(answers)).toBe(count);
  });
});

describe("isMissStreak", () => {
  it("ちょうど3問続けて不正解になったときだけ", () => {
    expect(isMissStreak([false, false])).toBe(false);
    expect(isMissStreak([false, false, false])).toBe(true);
    expect(isMissStreak([false, false, false, false])).toBe(false);
    expect(isMissStreak([false, false, false, false, false])).toBe(false);
    expect(isMissStreak(Array(6).fill(false))).toBe(true);
  });

  it("正解をはさむと数え直す", () => {
    expect(isMissStreak([false, false, true, false])).toBe(false);
    expect(isMissStreak([false, false, true, false, false, false])).toBe(true);
    expect(isMissStreak([])).toBe(false);
  });
});

describe("quizFace", () => {
  it.each([
    ["correct", "happy"],
    ["missStreak", "sad"],
    ["incorrect", null],
    ["start", null],
    ["setup", null],
    ["perfect", null],
    ["good", null],
    ["retry", null],
  ] as const)("%s なら %s", (moment, face) => {
    expect(quizFace(moment)).toBe(face);
  });
});

describe("typeDelays", () => {
  it("1文字ずつ遅らせ、次の行は前の行の後に続ける", () => {
    expect(typeDelays(["あい", "う"])).toEqual([
      [0, TYPE_STEP_MS],
      [TYPE_STEP_MS * 2],
    ]);
    expect(typeDuration(["あい", "う"])).toBe(TYPE_STEP_MS * 3);
  });

  it("2つで1文字の字も、1文字として数える", () => {
    expect(typeDelays(["😀a"])).toEqual([[0, TYPE_STEP_MS]]);
    expect(typeDuration(["😀a"])).toBe(TYPE_STEP_MS * 2);
    expect(typeDuration([])).toBe(0);
  });

  it("速めに出す（40文字で1.2秒）", () => {
    expect(typeDuration(["あ".repeat(40)])).toBe(1200);
  });
});
