import { expect, test, type Browser, type Page } from "@playwright/test";
import { createUser, login, makeAdmin, openFirstTime } from "./helpers";

/**
 * 管理②：メンテナンスとお知らせ。
 * サーバーは状態を30秒覚えるが、管理者が切り替えると同じサーバーではすぐ読み直す。
 * ほかのテストに残さないよう、どのテストも最後に管理者のAPIで元に戻す。
 */

type Admin = { readonly page: Page; readonly id: string };

async function signInAsAdmin(browser: Browser): Promise<Admin> {
  const id = await createUser("管理人");
  await makeAdmin(id);
  const page = await (await browser.newContext()).newPage();
  await openFirstTime(page);
  await login(page, id);
  return { page, id };
}

/** 管理者のAPIで切り替える（画面を通さない後片付け用）。 */
async function setStatus(admin: Admin, maintenance: boolean, notice = ""): Promise<void> {
  const response = await admin.page.request.post("/api/admin/status", {
    headers: { "x-account-id": admin.id },
    data: { maintenance, notice },
  });
  expect(response.status()).toBe(200);
}

/** 管理の画面から切り替える。 */
async function switchFromAdmin(admin: Admin, maintenance: boolean, notice: string) {
  const { page } = admin;
  await page.goto("/admin");
  const panel = page.getByRole("region", { name: /メンテナンスとお知らせ/ });
  const box = panel.getByLabel("メンテナンス中にする");
  await (maintenance ? box.check() : box.uncheck());
  await panel.getByLabel(/^お知らせ/).fill(notice);
  page.once("dialog", (dialog) => void dialog.accept());
  await panel.getByRole("button", { name: "保存する" }).click();
  await expect(panel.getByRole("status")).toHaveText("保存しました。");
}

let admin: Admin | null = null;

test.afterEach(async () => {
  if (admin !== null) {
    await setStatus(admin, false);
    await admin.page.context().close();
    admin = null;
  }
});

test("お知らせを出すと、未ログインの人にも帯が出る。空にすると消える", async ({
  browser,
  page,
}) => {
  admin = await signInAsAdmin(browser);
  await switchFromAdmin(admin, false, "  明日21時から、少しのあいだ止めます  ");

  await openFirstTime(page);
  const banner = page.getByRole("complementary", { name: "お知らせ" });
  await expect(banner).toHaveText("📢 明日21時から、少しのあいだ止めます");
  // メンテナンスではないので、いつもどおり使える。
  await expect(page.getByRole("region", { name: "今日のミッション" })).toBeVisible();

  await switchFromAdmin(admin, false, "");
  await page.reload();
  await expect(page.getByRole("region", { name: "今日のミッション" })).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test("メンテナンス中は、一般の人には案内を出して保存を断る。お問い合わせは送れ、管理者は使える", async ({
  browser,
  page,
  request,
}) => {
  admin = await signInAsAdmin(browser);
  await switchFromAdmin(admin, true, "21時30分ごろに終わります");

  // 一般の人：画面の代わりに案内。アカウント画面へは進める。
  await openFirstTime(page, "/account");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /メンテナンス中です/ })).toBeVisible();
  await expect(page.getByText("21時30分ごろに終わります")).toBeVisible();
  await expect(page.getByRole("region", { name: "今日のミッション" })).toHaveCount(0);
  await page.getByRole("link", { name: "お問い合わせ・ログインへ" }).click();
  await expect(page.getByRole("region", { name: "お問い合わせ・ご要望" })).toBeVisible();

  // 保存は断る。読むのと、お問い合わせは通す。
  const device = { "x-device-id": crypto.randomUUID() };
  const save = await request.post("/api/settings", { headers: device, data: { worldId: "cafe" } });
  expect(save.status()).toBe(503);
  expect(await save.json()).toMatchObject({ code: "maintenance" });
  expect((await request.get("/api/gacha", { headers: device })).status()).toBe(200);
  const support = await request.post("/api/support", {
    headers: device,
    data: { kind: "bug", body: "メンテナンス中です", page: "/" },
  });
  expect(support.status()).toBe(201);

  // 管理者：いつもどおり使え、上に知らせの帯が出る。保存もできる。
  await admin.page.goto("/");
  await expect(admin.page.locator("[data-admin-maintenance]")).toHaveText(
    "メンテナンス中（管理者なので使えます）",
  );
  await expect(admin.page.getByRole("region", { name: "今日のミッション" })).toBeVisible();
  const adminSave = await admin.page.request.post("/api/settings", {
    headers: { "x-account-id": admin.id },
    data: { worldId: "cafe" },
  });
  expect(adminSave.status()).toBe(201);

  // 終えると、一般の人も使える。
  await switchFromAdmin(admin, false, "");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "今日のミッション" })).toBeVisible();
  expect(
    (await request.post("/api/settings", { headers: device, data: { worldId: "cafe" } })).status(),
  ).toBe(201);
});

test("管理者でない人は、切り替えられない", async ({ request }) => {
  const response = await request.post("/api/admin/status", {
    headers: { "x-device-id": crypto.randomUUID() },
    data: { maintenance: true, notice: "" },
  });
  expect(response.status()).toBe(404);
  const status = await (await request.get("/api/status")).json();
  expect(status).toMatchObject({ status: { maintenance: false, isAdmin: false } });
});

test("幅320pxでも、案内とお知らせの帯が横にはみ出さない", async ({ browser, page }) => {
  admin = await signInAsAdmin(browser);
  await setStatus(admin, true, "とても長いお知らせ".repeat(10));
  await page.setViewportSize({ width: 320, height: 800 });
  await openFirstTime(page, "/account");
  await expect(page.getByRole("complementary", { name: "お知らせ" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /メンテナンス中です/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
