import { expect, test, type Page } from "@playwright/test";
import { titleText } from "../src/components/title-text";
import { RANK_LEVELS } from "../src/domain/progress";
import { ownedTitleIds, parseTitleId, titleFromPrizeName } from "../src/domain/titles";
import { themes } from "../src/themes";
import { cafe } from "../src/themes/cafe";
import { WORLD_IDS } from "../src/themes/types";
import { addPrize, addStudy, openFirstTime } from "./helpers";

const panel = (page: Page) => page.getByRole("region", { name: "称号" });
const headerTitle = (page: Page) => page.locator("[data-title]");
const levelPanel = (page: Page) => page.getByRole("region", { name: cafe.progress.label });
const gachaTitle = (world: (typeof WORLD_IDS)[number]) =>
  titleFromPrizeName(themes[world].gacha.prizes.ssr1.name);

/** レベル3（称号2つ）で、カフェの称号を当てた端末。端末IDを返す。 */
async function openWithTitles(page: Page, items: readonly string[] = ["cafe-ssr1"]) {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  // 経験値150（75分）でレベル3。
  await addStudy({ device }, 75);
  for (const item of items) await addPrize(device, item);
  await openFirstTime(page);
  return device;
}

async function choose(page: Page, name: string | RegExp) {
  await page.goto("/account#title");
  await panel(page).getByRole("radio", { name }).check();
  await panel(page).getByRole("button", { name: "この称号にする" }).click();
  await expect(panel(page).getByRole("status")).toBeVisible();
}

test("持っている称号を選ぶと、レベルのパネルとホームの見出しに出る", async ({
  page,
}) => {
  await openWithTitles(page);
  const [first, second] = cafe.progress.ranks;
  // 何も選んでいなければ、いちばん新しいレベルの称号。
  await expect(headerTitle(page)).toHaveText(`称号：${second}`);

  await page.goto("/account#title");
  await expect(panel(page).getByRole("radio", { name: `自動（今は「${second}」）` })).toBeChecked();
  const cafeGroup = panel(page).getByRole("group", { name: cafe.displayName });
  await expect(cafeGroup.getByRole("radio")).toHaveCount(3);
  await expect(cafeGroup).toContainText(first);
  // 当てていない世界線は、レベルの称号だけ。
  await expect(
    panel(page).getByRole("group", { name: themes.dungeon.displayName }).getByRole("radio"),
  ).toHaveCount(2);
  // まだ解放していない称号は出さない。
  await expect(panel(page)).not.toContainText(cafe.progress.ranks[2]);

  const title = gachaTitle("cafe");
  await choose(page, `${title}（ガチャ）`);
  await expect(panel(page).getByRole("status")).toHaveText(`称号を「${title}」にしました。`);

  await page.goto("/");
  await expect(headerTitle(page)).toHaveText(`称号：${title}`);
  await expect(levelPanel(page)).toContainText(title);
  await expect(levelPanel(page)).not.toContainText(second);
});

test("ほかの世界線の称号も選べ、自動に戻せる。レベルのパネルから選びに行ける", async ({ page }) => {
  await openWithTitles(page);
  const second = cafe.progress.ranks[1];
  await choose(page, themes.live.progress.ranks[0]);
  await page.goto("/");
  await expect(headerTitle(page)).toHaveText(`称号：${themes.live.progress.ranks[0]}`);

  await choose(page, /^自動/);
  await page.goto("/");
  await expect(headerTitle(page)).toHaveText(`称号：${second}`);
  await levelPanel(page).getByRole("link", { name: "称号を変える" }).click();
  await expect(page).toHaveURL(/\/account#title$/);
});

test("ボタンを使わずに送っても、持っていない称号はセットできない", async ({
  page,
  request,
}) => {
  const device = await openWithTitles(page);
  const send = (titleId: unknown) =>
    request.post("/api/settings", { headers: { "x-device-id": device }, data: { titleId } });

  for (const titleId of ["item:dungeon-ssr1", `rank:cafe:3`]) {
    const response = await send(titleId);
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ error: "まだ持っていない称号です。" });
  }
  expect((await send("rank:cafe:9")).status()).toBe(400);
  expect((await send("item:cafe-ssr1")).status()).toBe(201);
  expect((await send(null)).status()).toBe(201);
});

test("いちばん長い称号でも、幅320pxで見出しが崩れない", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  // 経験値5400（2700分）でレベル15。すべての称号を持つ。
  await addStudy({ device }, 2700);
  for (const world of WORLD_IDS) await addPrize(device, `${world}-ssr1`);
  await openFirstTime(page);
  const all = ownedTitleIds(RANK_LEVELS[RANK_LEVELS.length - 1] ?? 1, [
    ...WORLD_IDS.map((world) => ({ itemId: `${world}-ssr1`, copies: 1 })),
  ]);
  expect(all).toHaveLength(WORLD_IDS.length * (RANK_LEVELS.length + 1));
  const [longest] = all.sort(
    (a, b) => [...(titleText(b) ?? "")].length - [...(titleText(a) ?? "")].length,
  );
  if (longest === undefined) throw new Error("称号がない");
  const text = titleText(longest) ?? "";
  await choose(page, parseTitleId(longest)?.kind === "item" ? `${text}（ガチャ）` : text);

  await page.goto("/");
  await expect(headerTitle(page)).toHaveText(`称号：${text}`);
  const box = await headerTitle(page).boundingBox();
  const lineHeight = await headerTitle(page).evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).lineHeight),
  );
  // 2行までで、省かれずに全部見え、画面からはみ出さない。
  expect(box?.height ?? 0).toBeLessThanOrEqual(lineHeight * 2 + 1);
  expect(
    await headerTitle(page).evaluate(
      (element) =>
        element.scrollHeight <= element.clientHeight + 1 &&
        element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // 375pxなら、見出しの横の空きを使って1行に収まる。
  await page.setViewportSize({ width: 375, height: 700 });
  await expect
    .poll(async () => (await headerTitle(page).boundingBox())?.height ?? 0)
    .toBeLessThanOrEqual(lineHeight + 1);
});
