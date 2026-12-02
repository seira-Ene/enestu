import { expect, test, type Locator, type Page } from "@playwright/test";
import { themes } from "../src/themes";
import { WORLD_IDS } from "../src/themes/types";
import { openFirstTime } from "./helpers";

/** D1：内容のパネルのウィンドウ・リボンの見出し・大きなボタンの▶。 */

function pseudo(locator: Locator, part: "::before" | "::after", property: string) {
  return locator.evaluate(
    (element, [where, name]) => getComputedStyle(element, where).getPropertyValue(name),
    [part, property] as const,
  );
}

const missions = (page: Page) => page.getByRole("region", { name: "今日のミッション" });

test("内容のパネルは、模様と四隅の飾りのあるウィンドウ。上の帯とダイアログには付けない", async ({
  page,
}) => {
  await openFirstTime(page);
  const panel = missions(page);
  await expect(panel).toBeVisible();
  expect(await pseudo(panel, "::before", "mask-image")).toContain("data:image/svg+xml");
  expect(await panel.evaluate((element) => getComputedStyle(element).backgroundImage)).toContain(
    "gradient",
  );

  const header = page.locator("header.panel").first();
  expect(await pseudo(header, "::before", "content")).toBe("none");

  await page
    .getByRole("button", { name: /世界線を変える/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await pseudo(dialog, "::before", "mask-image")).toBe("none");
});

test("パネルの見出しは、メインの色の帯（リボン）で、文字は背景の色", async ({ page }) => {
  await openFirstTime(page);
  const heading = missions(page).getByRole("heading", { name: /今日のミッション/ });
  const style = await heading.evaluate((element) => {
    const computed = getComputedStyle(element);
    const root = getComputedStyle(document.documentElement);
    return {
      clipPath: computed.clipPath,
      background: computed.backgroundColor,
      color: computed.color,
      primary: root.getPropertyValue("--theme-primary").trim(),
      page: root.getPropertyValue("--theme-background").trim(),
    };
  });
  expect(style.clipPath).not.toBe("none");
  const hex = (rgb: string) =>
    `#${(rgb.match(/\d+/g) ?? [])
      .slice(0, 3)
      .map((n) => Number(n).toString(16).padStart(2, "0"))
      .join("")}`;
  expect(hex(style.background)).toBe(style.primary);
  expect(hex(style.color)).toBe(style.page);
});

test("押せる大きなボタンにだけ▶を出し、読み上げの名前は変えない", async ({ page }) => {
  await openFirstTime(page);
  const start = page.getByRole("button", { name: /（開始）$/ });
  expect(await pseudo(start, "::before", "content")).toBe('""');
  expect(await pseudo(start, "::before", "clip-path")).toContain("polygon");
  // 名前は文字だけ（▶は入らない）。
  expect(await start.evaluate((element) => element.textContent)).toMatch(/^[^▶]+$/);

  // 押せないボタンには出さない。
  await page.goto("/gacha");
  const single = page.getByRole("region", { name: "ガチャを引く" }).getByRole("button", {
    name: /^単発/,
  });
  await expect(single).toBeDisabled();
  expect(await pseudo(single, "::before", "content")).toBe("none");
  // 小さなボタン（世界線の切り替え）には出さない。
  const world = page.getByRole("button", { name: /世界線を変える/ }).first();
  expect(await pseudo(world, "::before", "content")).toBe("none");
});

test("指を乗せると▶が点滅する。動きを減らす設定では点滅しない", async ({ page }) => {
  await openFirstTime(page);
  const start = page.getByRole("button", { name: /（開始）$/ });
  await start.hover();
  await expect.poll(() => pseudo(start, "::before", "animation-name")).toBe("command-blink");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.mouse.move(0, 0);
  await start.hover();
  expect(await pseudo(start, "::before", "animation-name")).toBe("none");
});

for (const world of WORLD_IDS) {
  test(`${themes[world].displayName}：幅320pxで、ボタンの文字が▶と1行に収まり、横にはみ出さない`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await openFirstTime(page, "/", themes[world].displayName);
    const start = page.getByRole("button", { name: /（開始）$/ });
    const lineHeight = await start.evaluate((element) =>
      parseFloat(getComputedStyle(element).lineHeight),
    );
    const height = await start.evaluate((element) => element.clientHeight);
    const padding = await start.evaluate(
      (element) =>
        parseFloat(getComputedStyle(element).paddingTop) +
        parseFloat(getComputedStyle(element).paddingBottom),
    );
    expect(height - padding).toBeLessThan(lineHeight * 1.5);
    // 見出しのリボンも、パネルからはみ出さない。
    const heading = missions(page).getByRole("heading").first();
    const [headingBox, panelBox] = [
      await heading.boundingBox(),
      await missions(page).boundingBox(),
    ];
    expect((headingBox?.x ?? 0) + (headingBox?.width ?? 0)).toBeLessThanOrEqual(
      (panelBox?.x ?? 0) + (panelBox?.width ?? 0),
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
}
