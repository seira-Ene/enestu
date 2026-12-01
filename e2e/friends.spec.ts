import { expect, test, type Browser, type Page } from "@playwright/test";
import { createUser, login, openFirstTime } from "./helpers";

/** ログインして主人公の名前を決めた人の、新しい画面。 */
async function signedIn(browser: Browser, name: string): Promise<Page> {
  const user = await createUser(name);
  const context = await browser.newContext();
  const page = await context.newPage();
  await openFirstTime(page);
  await login(page, user);
  await page.getByLabel(/^名前（/).fill(name);
  await page.getByRole("button", { name: "この名前にする" }).click();
  await expect(page.getByRole("status").filter({ hasText: `「${name}」と呼びます` })).toBeVisible();
  return page;
}

/** フレンドの画面を開き、自分のコード（区切りなし）を読む。 */
async function myCode(page: Page): Promise<string> {
  await page.goto("/friends");
  const code = page.locator("[data-friend-code]");
  await expect(code).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  return String(await code.getAttribute("data-friend-code"));
}

async function requestWith(page: Page, code: string): Promise<void> {
  await page.goto("/friends");
  await page.getByLabel("相手のフレンドコード").fill(code);
  await page.getByRole("button", { name: "申請する" }).click();
}

const list = (page: Page, label: RegExp) => page.getByRole("list", { name: label });

test("未ログインでは案内だけを出し、ホームに入り口を出さない。名前がなければ先に決めてもらう", async ({
  page,
  browser,
  request,
}) => {
  await openFirstTime(page);
  await expect(page.getByRole("link", { name: /^フレンド/ })).toHaveCount(0);
  await page.goto("/account");
  await page.getByRole("link", { name: "フレンドの画面へ" }).click();
  await expect(page.getByRole("heading", { name: "ログインすると使えます" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Googleでログイン" })).toBeVisible();

  // 端末の持ち主では、APIも使えない。
  const device = crypto.randomUUID();
  const response = await request.get("/api/friends", { headers: { "x-device-id": device } });
  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({ code: "login_required" });

  const user = await createUser("名なし");
  const context = await browser.newContext();
  const nameless = await context.newPage();
  await openFirstTime(nameless);
  await login(nameless, user);
  await nameless.goto("/friends");
  await expect(nameless.getByRole("link", { name: "主人公の名前を決める" })).toBeVisible();
  await expect(nameless.locator("[data-friend-code]")).toHaveCount(0);
  await context.close();
});

test("共有リンクで申請し、承認すると2人ともフレンドになる。ホームに申請の印が出る", async ({
  browser,
}) => {
  const aoi = await signedIn(browser, "アオイ");
  const sora = await signedIn(browser, "ソラ");
  const code = await myCode(aoi);

  await sora.goto(`/friends?code=${code.slice(0, 4)}-${code.slice(4)}`);
  await expect(sora.getByLabel("相手のフレンドコード")).toHaveValue(
    `${code.slice(0, 4)}-${code.slice(4)}`,
  );
  await sora.getByRole("button", { name: "申請する" }).click();
  await expect(
    sora.getByText("申請しました。相手が承認すると、フレンドになります。"),
  ).toBeVisible();
  await expect(list(sora, /^送った申請/)).toContainText("アオイ");

  await aoi.goto("/");
  const entry = aoi.getByRole("link", { name: "フレンド 申請1件" });
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(list(aoi, /^届いた申請/)).toContainText("ソラ");
  await aoi.getByRole("button", { name: "ソラさん：承認" }).click();
  await expect(aoi.getByRole("status").filter({ hasText: "フレンドになりました！" })).toBeVisible();
  await expect(list(aoi, /^フレンド（1人）/)).toContainText("ソラ");
  await expect(list(aoi, /^届いた申請/)).toHaveCount(0);

  await sora.reload();
  await expect(list(sora, /^フレンド（1人）/)).toContainText("アオイ");
  // もうフレンドなら、申請し直しても増えない。
  await requestWith(sora, code);
  await expect(
    sora.getByRole("region", { name: /コードで申請する/ }).getByRole("alert"),
  ).toHaveText("もうフレンドです。");

  // やめると、相手の一覧からも消える。
  aoi.once("dialog", (dialog) => void dialog.accept());
  await aoi.getByRole("button", { name: "ソラさん：やめる" }).click();
  await expect(list(aoi, /^フレンド（0人）/)).toContainText("まだいません");
  await sora.reload();
  await expect(list(sora, /^フレンド（0人）/)).toBeVisible();
  await aoi.context().close();
  await sora.context().close();
});

test("断っても相手には承認待ちに見え、ブロックすると申請が届かない", async ({ browser }) => {
  const aoi = await signedIn(browser, "アオイ");
  const sora = await signedIn(browser, "ソラ");
  const code = await myCode(aoi);

  await requestWith(sora, code);
  await aoi.goto("/friends");
  await aoi.getByRole("button", { name: "ソラさん：断る" }).click();
  await expect(aoi.getByRole("status").filter({ hasText: "申請を断りました。" })).toBeVisible();
  await expect(list(aoi, /^届いた申請/)).toHaveCount(0);
  await sora.reload();
  await expect(list(sora, /^送った申請/)).toContainText("承認を待っています");

  // 取り消して、もう一度申請する。今度はブロックする。
  await sora.getByRole("button", { name: "アオイさん：取り消す" }).click();
  await expect(list(sora, /^送った申請/)).toHaveCount(0);
  await requestWith(sora, code);
  await aoi.reload();
  aoi.once("dialog", (dialog) => void dialog.accept());
  await aoi.getByRole("button", { name: "ソラさん：ブロック" }).click();
  await expect(aoi.getByRole("status").filter({ hasText: "ブロックしました。" })).toBeVisible();

  await sora.reload();
  await expect(list(sora, /^送った申請/)).toHaveCount(0);
  await requestWith(sora, code);
  await expect(
    sora.getByRole("region", { name: /コードで申請する/ }).getByRole("alert"),
  ).toHaveText("そのコードの人は見つかりませんでした。コードを確かめてください。");

  // 解除すると、また申請できる。
  await aoi.reload();
  await aoi.getByText(/^ブロック中の人（1）/).click();
  aoi.once("dialog", (dialog) => void dialog.accept());
  await aoi.getByRole("button", { name: "ソラさんのブロックを解除" }).click();
  await expect(
    aoi.getByRole("status").filter({ hasText: "ブロックを解除しました。" }),
  ).toBeVisible();
  await requestWith(sora, code);
  await expect(
    sora.getByText("申請しました。相手が承認すると、フレンドになります。"),
  ).toBeVisible();
  await aoi.context().close();
  await sora.context().close();
});

test("形の違うコードは送らず、自分のコードやないコードは知らせる", async ({ browser }) => {
  const aoi = await signedIn(browser, "アオイ");
  const code = await myCode(aoi);
  await requestWith(aoi, "ABC");
  await expect(
    aoi.getByRole("region", { name: /コードで申請する/ }).getByRole("alert"),
  ).toContainText("8文字の英数字");
  await requestWith(aoi, code.toLowerCase());
  await expect(aoi.getByRole("region", { name: /コードで申請する/ }).getByRole("alert")).toHaveText(
    "これは、あなたのコードです。",
  );
  await requestWith(aoi, "ZZZZ-ZZZZ");
  await expect(aoi.getByRole("region", { name: /コードで申請する/ }).getByRole("alert")).toHaveText(
    "そのコードの人は見つかりませんでした。コードを確かめてください。",
  );
  await aoi.context().close();
});

test("幅320pxでも、フレンドの画面が横にはみ出さない", async ({ browser }) => {
  const aoi = await signedIn(browser, "アオイ");
  const sora = await signedIn(browser, "とても長い名前の主人公");
  await requestWith(sora, await myCode(aoi));
  await aoi.setViewportSize({ width: 320, height: 800 });
  await aoi.goto("/friends");
  await expect(list(aoi, /^届いた申請/)).toBeVisible();
  expect(await aoi.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await aoi.context().close();
  await sora.context().close();
});
