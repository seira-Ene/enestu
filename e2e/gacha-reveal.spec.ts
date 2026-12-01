import { expect, test, type Page } from "@playwright/test";
import type { Pull, RarityId } from "../src/domain/gacha";
import { cafe } from "../src/themes/cafe";
import { addStudy, openFirstTime } from "./helpers";

/**
 * ガチャ①の演出（SSRのカットイン・SRの光・昇格）。
 * くじはDBが引くので、出る景品を決めるため、引いた結果の応答だけをテストの中で差し替える。
 */

const reveal = (page: Page) => page.getByRole("dialog");
const done = (page: Page) => reveal(page).getByRole("heading", { name: "ガチャの結果" });
const cutin = (page: Page) => reveal(page).locator("[data-cutin]");
const { prizes } = cafe.gacha;

/** 券を用意してガチャの画面を開き、次に引いたときの結果を決めておく。 */
async function openWith(
  page: Page,
  slots: readonly (keyof typeof prizes)[],
  options: { readonly random?: number } = {},
): Promise<void> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  // 昇格するかどうかの乱数を決める（0 なら必ず昇格、0.99 なら昇格しない）。
  await page.addInitScript((value) => {
    Math.random = () => value;
  }, options.random ?? 0.99);
  await addStudy({ device }, 10 * 30);
  const pulls: Pull[] = slots.map((slot, index) => ({
    seq: index + 1,
    itemId: `cafe-${slot}`,
    rarity: slot.replace(/\d$/, "") as RarityId,
  }));
  await page.route("**/api/gacha", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({ json: { pulls } });
  });
  await openFirstTime(page, "/gacha");
}

async function pull(page: Page, label: "単発" | "10連"): Promise<void> {
  await page
    .getByRole("region", { name: "ガチャを引く" })
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .click();
}

test("SSRは、キャラクターのセリフ付きのカットインで見せ、待てばまとめに進む", async ({ page }) => {
  await openWith(page, ["ssr1"]);
  await pull(page, "単発");

  await expect(cutin(page)).toBeVisible({ timeout: 10_000 });
  await expect(cutin(page)).toContainText("スペシャルスーパーレア！");
  await expect(cutin(page)).toContainText(prizes.ssr1.name);
  await expect(cutin(page)).toContainText(`${cafe.character.name}「${prizes.ssr1.text}」`);
  // 押さなくても、しばらくすると次へ進む。
  await expect(done(page)).toBeVisible({ timeout: 6_000 });
  await expect(cutin(page)).toHaveCount(0);
});

test("10連では、SRとSSRが光り、SSRのカットインを1枚ずつ見せてから、ウルトラレアを大きく見せる", async ({
  page,
}) => {
  await openWith(page, ["n1", "sr1", "ssr1", "r1", "ur1", "n2", "ssr2", "n3", "r2", "n1"]);
  await pull(page, "10連");

  // めくる場面で、SRとSSRのカードだけが光る。
  await expect(reveal(page).locator("li.gacha-flash")).toHaveCount(3, { timeout: 10_000 });
  // めくる場面は短いので、全部のカードを一度に読む。
  const flashes = await reveal(page)
    .locator("li[data-rarity]")
    .evaluateAll((items) =>
      items.map((item) => [
        item.getAttribute("data-rarity"),
        getComputedStyle(item, "::after").animationName,
      ]),
    );
  expect(flashes.filter(([, name]) => name === "gold-sweep").map(([rarity]) => rarity)).toEqual([
    "sr",
    "ssr",
    "ssr",
  ]);

  // 1枚目のSSR。カットインのどこを押しても次へ進む。
  await expect(cutin(page)).toContainText(prizes.ssr1.name, { timeout: 10_000 });
  await cutin(page).click({ position: { x: 10, y: 10 } });
  // 2枚目のSSR。自然に進む（2.4秒）より早く進んだなら、押して進んだ。
  await expect(cutin(page)).toContainText(prizes.ssr2.name, { timeout: 1_500 });
  // キーボードでも「次へ」のボタンで進める（1枚だけ進む）。
  await cutin(page).getByRole("button", { name: "次へ ▶" }).press("Enter");
  // 最後に、ウルトラレアのスポットライト。
  await expect(reveal(page).getByText("ウルトラレア！")).toBeVisible({ timeout: 1_500 });
  await expect(cutin(page)).toHaveCount(0);
  await reveal(page).getByRole("button", { name: "次へ" }).click();
  await expect(done(page)).toBeVisible();
  await expect(reveal(page).getByRole("status")).toContainText("10枚引きました。");
});

test("昇格するときは、玉の色が変わり、カードの幕がはじけて「ランクアップ！」が出る", async ({
  page,
}) => {
  await openWith(page, ["ssr1"], { random: 0 });
  await pull(page, "単発");

  // 玉は1段下（スペシャルレア）の色から始まり、途中で変わる。
  const orb = reveal(page).locator(".gacha-orb");
  await expect(orb).toHaveAttribute("data-rarity", "sr");
  await expect(orb).toHaveAttribute("data-promoted", "");
  await expect(orb).toHaveAttribute("data-rarity", "ssr");
  await expect(reveal(page)).toContainText("……あれ？ 光が強くなった！");

  const veil = reveal(page).locator("[data-promotion]");
  await expect(veil).toBeAttached({ timeout: 5_000 });
  await expect(veil.locator(".gacha-veil")).toHaveAttribute("data-rarity", "sr");
  await expect(veil).toContainText("ランクアップ！");
  // 幕は、はじけたあと見えなくなる。結果はSSRのまま。
  await expect(veil.locator(".gacha-veil")).toBeHidden({ timeout: 5_000 });
  await expect(cutin(page)).toContainText("スペシャルスーパーレア！", { timeout: 10_000 });
});

test("昇格しないときは、幕も色の変化もない", async ({ page }) => {
  await openWith(page, ["sr1", "ssr2"], { random: 0.99 });
  await pull(page, "単発");
  const orb = reveal(page).locator(".gacha-orb");
  await expect(orb).toHaveAttribute("data-rarity", "ssr");
  await page.waitForTimeout(1_000);
  await expect(orb).not.toHaveAttribute("data-promoted");
  await expect(cutin(page)).toBeVisible({ timeout: 10_000 });
  await expect(orb).toHaveCount(0);
  await expect(reveal(page).locator("[data-promotion]")).toHaveCount(0);
});

test("飛ばすと、カットインの途中でもまとめになる。動きを減らす設定では、カットインを出さない", async ({
  page,
}) => {
  await openWith(page, ["ssr1"]);
  await pull(page, "単発");
  await expect(cutin(page)).toBeVisible({ timeout: 10_000 });
  await reveal(page).getByRole("button", { name: "飛ばす" }).click();
  await expect(done(page)).toBeVisible();
  await reveal(page).getByRole("button", { name: "閉じる" }).click();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await pull(page, "単発");
  await expect(done(page)).toBeVisible({ timeout: 2_000 });
  await expect(cutin(page)).toHaveCount(0);
  await expect(reveal(page).locator("[data-promotion], .gacha-orb")).toHaveCount(0);
});

test("幅320pxでも、カットインが横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openWith(page, ["ssr2"]);
  await pull(page, "単発");
  await expect(cutin(page)).toBeVisible({ timeout: 10_000 });
  // 帯が入り終わるのを待つ。
  await page.waitForTimeout(800);
  const box = await cutin(page).boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  // 折り返さない「スペシャルスーパーレア！」も、文字の枠からはみ出さない。
  for (const target of [cutin(page), cutin(page).locator(".gacha-cutin-text")]) {
    expect(await target.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
      true,
    );
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
