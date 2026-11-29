import { expect, test, type Page } from "@playwright/test";
import { dailyDay, formatDayLabel } from "../src/domain/daily";
import { cafe } from "../src/themes/cafe";
import { addPastVisits, openFirstTime, screen } from "./helpers";

const header = (page: Page) => screen(page).locator("header");
const summary = (page: Page) => header(page).locator("[data-today-summary]");
const greeting = (page: Page) => page.getByRole("region", { name: "今日のあいさつ" });

async function withNewDevice(page: Page): Promise<string> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  return device;
}

/** 今日の日付の書き方（テストも日本時間で動く）。 */
const today = () => formatDayLabel(dailyDay(new Date()));

test.describe("PC", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("ホームの見出しは、左メニューと重ねず、今日の日付と連続日数にする", async ({ page }) => {
    const device = await withNewDevice(page);
    await addPastVisits(device, [1, 2, 3]);
    await openFirstTime(page);

    await expect(summary(page)).toContainText(today());
    await expect(summary(page)).toContainText("連続ログイン 3日");
    // 「エネスタ」は読み上げ用だけに残し、目に見えるのは左メニューの1つだけ。
    const heading = header(page).getByRole("heading", { level: 1, name: "エネスタ" });
    await expect(heading).toHaveCount(1);
    const box = await heading.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(1);
    // ガチャは左メニューに1つだけ。
    await expect(
      page.getByRole("navigation", { name: "画面の切り替え（左）" }).getByRole("link", { name: /^ガチャ/ }),
    ).toHaveCount(1);

    // ボーナスを受け取ると、連続日数が増える。
    await greeting(page).getByRole("button", { name: "受け取る" }).click();
    await expect(summary(page)).toContainText("連続ログイン 4日");
  });

  test("ほかの画面の見出しは、今までどおり画面名と説明", async ({ page }) => {
    await openFirstTime(page, "/cards");
    await expect(header(page).getByRole("heading", { level: 1 })).toBeVisible();
    await expect(summary(page)).toHaveCount(0);
  });
});

test("スマホのホームでは、説明文の代わりに日付と連続日数を小さく出す", async ({ page }) => {
  const device = await withNewDevice(page);
  await addPastVisits(device, [1, 2]);
  await openFirstTime(page);
  await expect(header(page).getByRole("heading", { level: 1, name: "エネスタ" })).toBeVisible();
  await expect(summary(page)).toContainText(today());
  await expect(summary(page)).toContainText("連続ログイン 2日");
  await expect(header(page)).not.toContainText(cafe.tagline);
});

test("初めての日は連続日数を出さず、ボーナスを受け取ると1日になる", async ({ page }) => {
  await withNewDevice(page);
  await openFirstTime(page);
  await expect(summary(page)).toContainText(today());
  await expect(summary(page)).not.toContainText("連続ログイン");
  await greeting(page).getByRole("button", { name: "受け取る" }).click();
  await expect(summary(page)).toContainText("連続ログイン 1日");
});

const bottomNav = (page: Page) => page.getByRole("navigation", { name: "画面の切り替え" });

test("スマホでは、下のメニューの6つ目からガチャへ行け、見出しにはガチャボタンを置かない", async ({
  page,
}) => {
  await openFirstTime(page, "/cards");
  await expect(bottomNav(page).getByRole("link")).toHaveCount(6);
  const tab = bottomNav(page).getByRole("link", { name: /^ガチャ/ });
  await expect(tab).not.toHaveAttribute("aria-current", "page");
  await expect(header(page).getByRole("link", { name: "ガチャ", exact: true })).toHaveCount(0);
  await tab.click();
  await expect(page).toHaveURL(/\/gacha$/);
  await expect(bottomNav(page).getByRole("link", { name: /^ガチャ/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test.describe("幅320px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("下のメニューの6つが押しやすい広さで1行に並び、横にはみ出さない", async ({ page }) => {
    await openFirstTime(page);
    const boxes = await bottomNav(page)
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()));
    expect(boxes).toHaveLength(6);
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(box.top - boxes[0].top)).toBeLessThan(2);
    }
    // 見出しの2段目（ログインと音）も1行のまま。
    const login = await header(page).getByRole("link", { name: /ログイン/ }).boundingBox();
    const sound = await header(page).getByRole("button", { name: "音", exact: true }).boundingBox();
    if (login === null || sound === null) throw new Error("見えない");
    expect(Math.abs(login.y + login.height / 2 - (sound.y + sound.height / 2))).toBeLessThan(4);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
