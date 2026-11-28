import { describe, expect, it } from "vitest";
import { COUNT_UP_MS, countUpValue } from "./count-up";

describe("countUpValue", () => {
  it("始めは前の数で、時間が過ぎたら、ちょうど新しい数になる", () => {
    expect(countUpValue(10, 40, 0)).toBe(10);
    expect(countUpValue(10, 40, COUNT_UP_MS)).toBe(40);
    expect(countUpValue(10, 40, COUNT_UP_MS * 2)).toBe(40);
    expect(countUpValue(10, 40, -50)).toBe(10);
  });

  it("途中は、始めに速く進み、整数で見せる", () => {
    // 半分の時間で、差の 1 - 0.5^3 = 87.5% まで進む。
    expect(countUpValue(0, 40, COUNT_UP_MS / 2)).toBe(35);
    expect(countUpValue(0, 40, COUNT_UP_MS / 4)).toBe(23);
    const values = [0, 100, 200, 300, 400, 500, 600].map((ms) => countUpValue(0, 100, ms));
    expect(values).toEqual([...values].sort((a, b) => a - b));
    for (const value of values) expect(Number.isInteger(value)).toBe(true);
  });

  it("減るときも、同じように数える", () => {
    expect(countUpValue(40, 10, COUNT_UP_MS / 2)).toBe(14);
    expect(countUpValue(40, 10, COUNT_UP_MS)).toBe(10);
  });

  it("時間を指定できる", () => {
    expect(countUpValue(0, 10, 100, 100)).toBe(10);
    expect(countUpValue(0, 10, 50, 100)).toBe(9);
  });
});
