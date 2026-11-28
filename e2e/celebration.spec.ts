import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PARTICLE_COUNTS } from "../src/domain/celebration";
import { addStudy, openFirstTime, recordStudy, screen } from "./helpers";

const overlay = (page: Page) => page.locator("[data-celebration]");

async function withNewDevice(page: Page): Promise<string> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  return device;
}

/** お祝いの粒の、クラス名の一覧。 */
const pieces = (page: Page) =>
  overlay(page)
    .locator(".cel-particle")
    .evaluateAll((els) => els.map((el) => [...el.classList].join(" ")));

/**
 * お祝いが一度でも出たかを、記録しておく。
 * 「出ない」ことは、後から数えると消えた後と見分けられないため、出た瞬間に記録する。
 */
async function watchCelebrations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.assign(window, { __celebrated: false });
    new MutationObserver(() => {
      if (document.querySelector("[data-celebration]") !== null) {
        Object.assign(window, { __celebrated: true });
      }
    }).observe(document, { subtree: true, childList: true });
  });
}

const hasCelebrated = (page: Page) =>
  page.evaluate(() => (window as unknown as { __celebrated: boolean }).__celebrated);

test("勉強を記録すると、小さめにお祝いし、しばらくして消える。お祝いの間も操作できる", async ({
  page,
}) => {
  await openFirstTime(page);
  await recordStudy(page, "数学");
  await expect(overlay(page)).toHaveAttribute("data-celebration", "cafe");
  await expect(overlay(page)).toHaveAttribute("data-size", "small");
  await expect(overlay(page)).toHaveAttribute("aria-hidden", "true");
  expect(await pieces(page)).toHaveLength(PARTICLE_COUNTS.small);

  // 重なっていても、下のボタンを押せる（位置で押す。重なりが受け止めると、押したことにならない）。
  const soundButton = screen(page).getByRole("button", { name: "音", exact: true });
  await soundButton.scrollIntoViewIfNeeded();
  const box = await soundButton.boundingBox();
  if (box === null) throw new Error("音のボタンが見えない");
  await expect(overlay(page)).toHaveCount(1);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog", { name: "音の設定" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "閉じる" }).click();

  await expect(overlay(page)).toHaveCount(0, { timeout: 4_000 });
});

test("レベルが上がると、大きめにお祝いする", async ({ page }) => {
  const device = await withNewDevice(page);
  await openFirstTime(page);
  // 開いた後に、別の端末で学習したことにする（記録するとレベルが上がる）。
  await addStudy({ device }, 120);
  await recordStudy(page, "数学");
  await expect(page.getByRole("status").filter({ hasText: "Lv." })).toBeVisible();
  await expect(overlay(page)).toHaveAttribute("data-size", "big");
  expect(await pieces(page)).toHaveLength(PARTICLE_COUNTS.big);
});

async function startQuiz(page: Page, request: APIRequestContext, count: number): Promise<void> {
  const device = await withNewDevice(page);
  await request.post("/api/cards/bulk", {
    headers: { "x-device-id": device },
    data: {
      cards: Array.from({ length: count }, (_, index) => ({
        id: crypto.randomUUID(),
        subject: "数学",
        question: `問${index + 1}`,
        answer: "答え",
      })),
    },
  });
  await openFirstTime(page, "/quiz");
  await screen(page).getByRole("button", { name: /（最大/ }).click();
}

/** 答えて、次へ進む。最後の問題なら、解き終える。 */
async function answerAndNext(page: Page, value: string): Promise<void> {
  const quiz = screen(page);
  await quiz.getByRole("textbox").fill(value);
  await quiz.getByRole("button", { name: "答える" }).click();
  await quiz.getByRole("button", { name: /^(次へ|結果を見る)$/ }).click();
}

test("テストで全問正解すると、大きめにお祝いする", async ({ page, request }) => {
  await startQuiz(page, request, 2);
  await answerAndNext(page, "答え");
  await expect(overlay(page)).toHaveCount(0);
  await answerAndNext(page, "答え");
  await expect(overlay(page)).toHaveAttribute("data-size", "big");
});

test("全問正解でなくても、解き終えたら小さめにお祝いする", async ({ page, request }) => {
  await startQuiz(page, request, 3);
  await answerAndNext(page, "答え");
  await answerAndNext(page, "答え");
  await answerAndNext(page, "ちがう");
  await expect(overlay(page)).toHaveAttribute("data-size", "small");
});

test("結果が「もう一度」のときは、お祝いしない", async ({ page, request }) => {
  await watchCelebrations(page);
  await startQuiz(page, request, 2);
  await answerAndNext(page, "ちがう");
  await answerAndNext(page, "ちがう");
  // 結果の画面（もう一度のボタン）が出るまで待ってから、一度も出なかったことを確かめる。
  await expect(screen(page).getByRole("button", { name: /^もう一度/ })).toBeVisible();
  await page.waitForTimeout(800);
  expect(await hasCelebrated(page)).toBe(false);
});

test("動きを減らす設定では、お祝いしない", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await watchCelebrations(page);
  await openFirstTime(page);
  await recordStudy(page, "数学");
  await page.waitForTimeout(800);
  expect(await hasCelebrated(page)).toBe(false);
});

const WORLDS = [
  ["ダンジョン", "dungeon", ["cel-spark", "spark-rise"]],
  ["乙女", "otome", ["cel-petal", "petal-burst"]],
  ["探偵", "detective", ["cel-star", "star-twinkle"]],
  ["ライブ", "live", ["cel-confetti", "confetti-fall"]],
  ["カフェ", "cafe", ["cel-bean", "bean-pop"]],
] as const;

for (const [label, id, [className, animation]] of WORLDS) {
  test(`${label}では、その世界線のお祝いが出る`, async ({ page }) => {
    await openFirstTime(page, "/", label);
    await recordStudy(page, "数学");
    await expect(overlay(page)).toHaveAttribute("data-celebration", id);
    const first = overlay(page).locator(`.${className}`).first();
    expect(await first.evaluate((el) => getComputedStyle(el).animationName)).toBe(animation);
  });
}

test("カフェでは、コーヒー豆・ハート・湯気が混ざる", async ({ page }) => {
  await openFirstTime(page);
  await recordStudy(page, "数学");
  const classes = (await pieces(page)).join(" ");
  for (const kind of ["cel-bean", "cel-heart", "cel-steam"]) expect(classes).toContain(kind);
});

test("探偵の背景は、ランプの明かりが揺れ、ほこりが漂う", async ({ page }) => {
  await openFirstTime(page, "/", "探偵");
  const lamp = page.locator(".scene-lamp");
  expect(await lamp.evaluate((el) => getComputedStyle(el).animationName)).toBe("lamp");
  const dust = page.locator(".scene-dust");
  await expect(dust).toHaveCount(6);
  expect(await dust.first().evaluate((el) => getComputedStyle(el).animationName)).toBe("dust");

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await lamp.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
