import { expect, test, type Page } from "@playwright/test";
import { cafe } from "../src/themes/cafe";
import { addAnswers, addStudy, fillExplanations, openFirstTime, recordStudy } from "./helpers";

/** クエスト達成の通知バナー：条件を満たした瞬間に上から知らせ、同じものは1日1回。 */

const banner = (page: Page) => page.locator("[data-quest-banner]");

async function useDevice(page: Page): Promise<string> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  return device;
}

test("学習を記録して15分に届くと、報酬つきで知らせる。押すとホームのミッションへ移る", async ({
  page,
}) => {
  const device = await useDevice(page);
  await openFirstTime(page);
  // 開いたあとに、別の端末で15分学習したことにする。この画面で記録すると、届く。
  await addStudy({ device }, 15);
  await recordStudy(page, "数学");

  await expect(banner(page)).toHaveAttribute("data-quest-banner", "study");
  await expect(banner(page)).toHaveAttribute("role", "status");
  await expect(banner(page)).toContainText("クエスト達成！");
  await expect(banner(page)).toContainText("15分勉強する（報酬：券1枚）");
  await banner(page).getByRole("link").click();
  await expect(page).toHaveURL(/\/#missions$/);
  await expect(banner(page)).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "今日のミッション" }).getByRole("button", {
      name: "15分勉強するの報酬を受け取る",
    }),
  ).toBeVisible();
});

test("×で閉じられる。同じものは、読み込み直しても、その日もう知らせない", async ({ page }) => {
  const device = await useDevice(page);
  await openFirstTime(page);
  await addStudy({ device }, 15);
  await recordStudy(page, "数学");
  await expect(banner(page)).toBeVisible();
  await page.getByRole("button", { name: "クエスト達成の知らせを閉じる" }).click();
  await expect(banner(page)).toHaveCount(0);

  // 読み込み直して、もう一度記録しても、同じミッションは知らせない。
  await page.reload();
  await recordStudy(page, "英語");
  await page.waitForTimeout(1500);
  await expect(banner(page)).toHaveCount(0);
});

test("一度に届いたものは順に知らせ、3つ受け取ると全部達成ボーナスを知らせる", async ({ page }) => {
  const device = await useDevice(page);
  await openFirstTime(page);
  // 開いたあとに、別の端末で3つとも届くところまで進めたことにする。
  await addStudy({ device }, 15);
  await addAnswers(device, 5);
  await fillExplanations(device, 1);
  await recordStudy(page, "数学");

  // 3つが順に出る（閉じると次が出る）。
  for (const [key, text] of [
    ["study", "15分勉強する"],
    ["answers", "問題を5問解く"],
    ["explain", "用語を1つ説明する"],
  ] as const) {
    await expect(banner(page)).toHaveAttribute("data-quest-banner", key);
    await expect(banner(page)).toContainText(text);
    await page.getByRole("button", { name: "クエスト達成の知らせを閉じる" }).click();
  }
  await expect(banner(page)).toHaveCount(0);

  const missions = page.getByRole("region", { name: "今日のミッション" });
  for (const label of ["15分勉強する", "問題を5問解く", "用語を1つ説明する"]) {
    await missions.getByRole("button", { name: `${label}の報酬を受け取る` }).click();
    await expect(missions.getByRole("button", { name: `${label}の報酬を受け取る` })).toHaveCount(0);
  }
  await expect(banner(page)).toHaveAttribute("data-quest-banner", "all_clear");
  await expect(banner(page)).toContainText("全部達成ボーナス（報酬：券1枚）");
});

test("開いたときにもう達成しているものは知らせない（その瞬間だけ）", async ({ page }) => {
  const device = await useDevice(page);
  await addStudy({ device }, 15);
  // 一瞬でも出たら気づけるよう、出たことを覚えておく（5秒で消えるため、あとからでは見えない）。
  await page.addInitScript(() => {
    const flag = window as unknown as { __questBannerShown: boolean };
    flag.__questBannerShown = false;
    new MutationObserver(() => {
      if (document.querySelector("[data-quest-banner]") !== null) flag.__questBannerShown = true;
    }).observe(document, { childList: true, subtree: true });
  });
  const shown = () =>
    page.evaluate(() => (window as unknown as { __questBannerShown: boolean }).__questBannerShown);
  await openFirstTime(page);
  await expect(page.getByRole("region", { name: "今日のミッション" })).toContainText("15 / 15分");
  // 開いた直後も、記録したあとも、一度も出さない。
  await page.waitForTimeout(1500);
  expect(await shown()).toBe(false);
  await recordStudy(page, "数学");
  await page.waitForTimeout(1500);
  expect(await shown()).toBe(false);
});

test("何もしなければ、5秒で消える。動きを減らす設定では、動かさずに出す", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const device = await useDevice(page);
  await openFirstTime(page);
  await addStudy({ device }, 15);
  await recordStudy(page, "数学");
  await expect(banner(page)).toBeVisible();
  expect(await banner(page).evaluate((element) => getComputedStyle(element).animationName)).toBe(
    "none",
  );
  await expect(banner(page)).toHaveCount(0, { timeout: 7_000 });
});

test("幅320pxでも、知らせが横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const device = await useDevice(page);
  await openFirstTime(page);
  await addStudy({ device }, 15);
  await recordStudy(page, "数学");
  await expect(banner(page)).toBeVisible();
  const box = await banner(page).boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("苦手な科目の問題を5問解いて今日のクエストを達成すると、レアの素材つきで知らせる", async ({
  page,
}) => {
  const device = await useDevice(page);
  await openFirstTime(page);
  // 開いたあとに、別の端末で同じ科目を5問、どれも間違えたことにする（苦手になる）。
  await addAnswers(device, 5, false);
  await recordStudy(page, "数学");

  await expect(banner(page)).toHaveAttribute("data-quest-banner", "answers");
  await page.getByRole("button", { name: "クエスト達成の知らせを閉じる" }).click();
  await expect(banner(page)).toHaveAttribute("data-quest-banner", "quest");
  await expect(banner(page)).toContainText(`${cafe.quest.title}（報酬：レアの素材）`);
  await banner(page).getByRole("link").click();
  await expect(page).toHaveURL(/\/#quest$/);
});
