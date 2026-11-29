import { expect, test, type Page } from "@playwright/test";
import { fillDays } from "../src/domain/daily";
import { cafe } from "../src/themes/cafe";
import { addPastVisits, openFirstTime, startStudy } from "./helpers";

const hero = (page: Page) => page.getByRole("region", { name: /の応援$/ });
const art = (page: Page) => hero(page).locator("[data-expression], .panel").first();
const artImage = (page: Page) => hero(page).locator("img").first();
const speech = (page: Page) => hero(page).locator("[aria-live]");
const greeting = (page: Page) => page.getByRole("region", { name: "今日のあいさつ" });
const { sulky, praise } = cafe.character.homeMoods;

/** その日数前に来たことにした端末で、ホームを開く。 */
async function openAfterVisits(page: Page, daysAgo: readonly number[]): Promise<void> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  if (daysAgo.length > 0) await addPastVisits(device, daysAgo);
  await openFirstTime(page);
}

test("3日以上空いた日は、ボーナスを受け取るまで拗ねた絵と拗ねたセリフ", async ({ page }) => {
  await openAfterVisits(page, [4]);
  await expect(art(page)).toHaveAttribute("data-expression", "sad");
  await expect(artImage(page)).toHaveAttribute("src", /cafe-sad/);
  expect(sulky).toContain(await speech(page).innerText());

  await greeting(page).getByRole("button", { name: "受け取る" }).click();
  await expect(hero(page).locator("[data-expression]")).toHaveCount(0);
  await expect(artImage(page)).toHaveAttribute("src", /cafe-scene/);
  expect(sulky).not.toContain(await speech(page).innerText());
});

test("2日空いただけなら、拗ねない", async ({ page }) => {
  await openAfterVisits(page, [2]);
  await expect(greeting(page)).toBeVisible();
  await expect(artImage(page)).toHaveAttribute("src", /cafe-scene/);
  await expect(hero(page).locator("[data-expression]")).toHaveCount(0);
});

test("今日で3日連続なら、笑顔の絵と、日数入りで褒めるセリフ。受け取った後もその日はそのまま", async ({
  page,
}) => {
  await openAfterVisits(page, [1, 2]);
  await expect(art(page)).toHaveAttribute("data-expression", "happy");
  await expect(artImage(page)).toHaveAttribute("src", /cafe-happy/);
  const lines = praise.map((line) => fillDays(line, 3));
  expect(lines).toContain(await speech(page).innerText());

  await greeting(page).getByRole("button", { name: "受け取る" }).click();
  await expect(greeting(page).getByRole("status")).toBeVisible();
  await expect(art(page)).toHaveAttribute("data-expression", "happy");
});

test("今日で2日連続なら、いつもの絵", async ({ page }) => {
  await openAfterVisits(page, [1]);
  await expect(greeting(page)).toBeVisible();
  await expect(artImage(page)).toHaveAttribute("src", /cafe-scene/);
});

test("勉強を始めたら、いつもの絵とセリフに戻す", async ({ page }) => {
  await openAfterVisits(page, [1, 2]);
  await expect(art(page)).toHaveAttribute("data-expression", "happy");
  await startStudy(page, "数学");
  await expect(hero(page).locator("[data-expression]")).toHaveCount(0);
  await expect(artImage(page)).toHaveAttribute("src", /cafe-scene/);
  const praised = praise.map((line) => fillDays(line, 3));
  expect(praised).not.toContain(await speech(page).innerText());
});
