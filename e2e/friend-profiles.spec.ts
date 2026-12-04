import { expect, test, type Browser, type Page } from "@playwright/test";
import { live } from "../src/themes/live";
import { createUser, login, openFirstTime, recordStudy } from "./helpers";

/** フレンド F2：カード・今週のがんばり・見せる項目。 */

async function signedIn(browser: Browser, name: string, world = "カフェ"): Promise<Page> {
  const user = await createUser(name);
  const page = await (await browser.newContext()).newPage();
  await openFirstTime(page, "/", world);
  await login(page, user);
  await page.getByLabel(/^名前（/).fill(name);
  await page.getByRole("button", { name: "この名前にする" }).click();
  await expect(page.getByRole("status").filter({ hasText: "呼びます" })).toBeVisible();
  return page;
}

/** a のコードで b が申請し、a が承認する。 */
async function befriend(a: Page, b: Page, bName: string): Promise<void> {
  await a.goto("/friends");
  const code = String(await a.locator("[data-friend-code]").getAttribute("data-friend-code"));
  await b.goto(`/friends?code=${code}`);
  await b.getByRole("button", { name: "申請する" }).click();
  await expect(b.getByText("申請しました。", { exact: false })).toBeVisible();
  await a.reload();
  await a.getByRole("button", { name: `${bName}さん：承認` }).click();
  await expect(a.getByRole("status").filter({ hasText: "フレンドになりました！" })).toBeVisible();
}

const friendCard = (page: Page, name: string) =>
  page
    .getByRole("list", { name: /^フレンド（/ })
    .getByRole("listitem")
    .filter({ hasText: name });
const weekList = (page: Page) => page.getByRole("list", { name: "今週の学習時間" });

test("フレンドのカードに、世界線・レベル・今日・連続日数が出て、今週のがんばりが並ぶ", async ({
  browser,
}) => {
  const aoi = await signedIn(browser, "アオイ");
  const sora = await signedIn(browser, "ソラ", "ライブ");
  await sora.goto("/");
  await recordStudy(sora, "数学");
  await befriend(aoi, sora, "ソラ");

  await aoi.reload();
  const card = friendCard(aoi, "ソラ");
  await expect(card.getByRole("term")).toHaveText(["世界線", "レベル", "今日", "連続"]);
  await expect(card.getByRole("definition").nth(0)).toHaveText(live.displayName);
  await expect(card.getByRole("definition").nth(1)).toHaveText(`Lv.1・${live.progress.ranks[0]}`);
  await expect(card.getByRole("definition").nth(2)).toHaveText(/^\d+秒$|^\d+分\d+秒$/);
  await expect(card.getByRole("definition").nth(3)).toHaveText("0日");

  // 自分が先頭。順位の数字は出さない。
  await expect(weekList(aoi).getByRole("listitem")).toHaveCount(2);
  await expect(weekList(aoi).getByRole("listitem").first()).toContainText("あなた");
  await expect(weekList(aoi).getByRole("listitem").nth(1)).toContainText("ソラ");
  await expect(weekList(aoi)).not.toContainText(/1位|2位/);
  // 学習したソラが、いちばん長い棒。
  await expect(weekList(aoi).getByRole("meter", { name: "ソラの今週の学習時間" })).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await expect(
    weekList(aoi).getByRole("meter", { name: "あなたの今週の学習時間" }),
  ).toHaveAttribute("aria-valuenow", "0");
  await aoi.context().close();
  await sora.context().close();
});

test("見せる項目を隠すと、フレンドには「非公開」と見える", async ({ browser }) => {
  const aoi = await signedIn(browser, "アオイ");
  const sora = await signedIn(browser, "ソラ", "ライブ");
  await befriend(aoi, sora, "ソラ");

  await sora.goto("/account");
  const panel = sora.getByRole("region", { name: /フレンドに見せる項目/ });
  for (const label of ["レベルと称号", "今週の学習時間"]) {
    await panel.getByLabel(label).uncheck();
  }
  await panel.getByRole("button", { name: "見せる項目を保存" }).click();
  await expect(panel.getByRole("status")).toHaveText("保存しました。");
  // 読み込み直しても、外したまま。
  await sora.reload();
  await expect(panel.getByLabel("レベルと称号")).not.toBeChecked();
  await expect(panel.getByLabel("世界線")).toBeChecked();

  await aoi.goto("/friends");
  const card = friendCard(aoi, "ソラ");
  await expect(card.getByRole("definition").nth(0)).toHaveText(live.displayName);
  await expect(card.getByRole("definition").nth(1)).toHaveText("非公開");
  await expect(weekList(aoi).getByRole("listitem").nth(1)).toContainText("非公開");
  // 自分の画面では、自分の分はいつも見える。
  await sora.goto("/friends");
  await expect(weekList(sora).getByRole("listitem").first()).not.toContainText("非公開");
  await aoi.context().close();
  await sora.context().close();
});

test("見せる項目のパネルは、ログインした人だけに出る", async ({ page, request }) => {
  await openFirstTime(page, "/account");
  await expect(page.getByRole("region", { name: /フレンドに見せる項目/ })).toHaveCount(0);
  const response = await request.get("/api/friends/visibility", {
    headers: { "x-device-id": crypto.randomUUID() },
  });
  expect(response.status()).toBe(401);
});

test("幅320pxでも、カードと今週のがんばりが横にはみ出さない", async ({ browser }) => {
  const aoi = await signedIn(browser, "アオイ");
  const sora = await signedIn(browser, "とても長い名前の主人", "ライブ");
  await befriend(aoi, sora, "とても長い名前の主人");
  await aoi.setViewportSize({ width: 320, height: 900 });
  await aoi.goto("/friends");
  await expect(friendCard(aoi, "とても長い名前の主人").getByRole("term").first()).toBeVisible();
  await expect(weekList(aoi)).toBeVisible();
  expect(await aoi.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await aoi.context().close();
  await sora.context().close();
});
