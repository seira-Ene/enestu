import { expect, test, type Locator, type Page } from "@playwright/test";
import { cafe } from "../src/themes/cafe";
import { openFirstTime } from "./helpers";

/** D2：ステータス窓・ゲージ・メッセージウィンドウ。 */

const levelPanel = (page: Page) => page.getByRole("region", { name: cafe.progress.label });

function style(locator: Locator, property: string, part: "" | "::after" = "") {
  return locator.evaluate(
    (element, [name, where]) => getComputedStyle(element, where || null).getPropertyValue(name),
    [property, part] as const,
  );
}

test("レベルのパネルは、項目と値のステータス窓で、EXPのゲージに目盛りがある", async ({ page }) => {
  await openFirstTime(page);
  const panel = levelPanel(page);
  await expect(panel.getByRole("term")).toHaveText(["なまえ", "称号", "レベル"]);
  await expect(panel.getByRole("definition").nth(0)).toContainText("主人公の名前を決める");
  await expect(panel.getByRole("definition").nth(2)).toHaveText("Lv.1");
  await expect(panel.getByText("NEXT 50", { exact: true })).toBeAttached();

  const meter = panel.getByRole("meter", { name: "次のレベルまで" });
  await expect(meter).toHaveClass(/\bgauge\b/);
  // 10等分の目盛り：透明の区間と、色の付いた1pxの線を繰り返す。
  const ticks = await style(meter, "background-image", "::after");
  expect(ticks).toContain("repeating-linear-gradient");
  expect(ticks).toMatch(/calc\(10% - 1px\)/);
  // 透明（rgba(0, 0, 0, 0)）のほかに、線の色がある。
  expect(ticks.replaceAll("rgba(0, 0, 0, 0)", "")).toMatch(
    /\b(rgba?|color|color-mix|oklab|oklch)\(/,
  );
});

test("今日のミッションの進み具合も、同じゲージ", async ({ page }) => {
  await openFirstTime(page);
  const meter = page
    .getByRole("region", { name: "今日のミッション" })
    .getByRole("meter", { name: "15分勉強するの進み具合" });
  await expect(meter).toHaveClass(/\bgauge\b/);
});

test("セリフはメッセージウィンドウ。出し終わってから▼が点滅し、押して全文にするとすぐ出る", async ({
  page,
}) => {
  await openFirstTime(page);
  const window = page.locator(".message-window").first();
  await expect(window).toBeVisible();
  const next = window.locator(".message-next");
  expect(await next.getAttribute("aria-hidden")).toBe("true");
  expect(await style(next, "animation-name")).toBe("next-appear, next-blink");
  // ▼は、1文字ずつ出し終わる時刻から出る。
  const typed = await next.evaluate((element) =>
    getComputedStyle(element).getPropertyValue("--typed-ms").trim(),
  );
  expect(Number.parseInt(typed, 10)).toBeGreaterThan(0);
  expect(await style(next, "animation-delay")).toContain(`${Number.parseInt(typed, 10) / 1000}s`);

  // 押して全文にした（data-typed="skipped"）ら、待たずに出す。
  await window.evaluate((element) => element.setAttribute("data-typed", "skipped"));
  expect(await style(next, "animation-delay")).toBe("0s, 0s");

  // 名前の札は、メインの色の帯。
  expect(await style(window.locator(".message-name"), "clip-path")).not.toBe("none");
});

test("動きを減らす設定では、▼は点滅せずに出ている", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openFirstTime(page);
  const next = page.locator(".message-window .message-next").first();
  await expect(next).toBeVisible();
  expect(await style(next, "animation-name")).toBe("none");
});
