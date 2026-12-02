import { expect, test, type Page } from "@playwright/test";
import { toRecord } from "./fake/json";
import { createUser, login, openFirstTime, readSupportMessages } from "./helpers";

const panel = (page: Page) => page.getByRole("region", { name: "お問い合わせ・ご要望" });

async function send(page: Page, kind: string, body: string, email = ""): Promise<void> {
  await panel(page).getByLabel("種類").selectOption({ label: kind });
  await panel(page).getByLabel("内容").fill(body);
  await panel(page).getByLabel("返信用のメールアドレス（任意）").fill(email);
  await panel(page).getByRole("button", { name: "送る" }).click();
}

/** 持ち主が送ったお問い合わせ（新しい順）。 */
async function stored(owner: string): Promise<Record<string, unknown>[]> {
  const { rows } = toRecord(await readSupportMessages(owner));
  return Array.isArray(rows) ? rows.map(toRecord) : [];
}

test("未ログインでも送れ、メールは書かなくてよい。送った画面の場所も残る", async ({ page }) => {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  await openFirstTime(page, "/account");

  await send(page, "不具合の報告", "ログインのボタンを押すと止まります。");
  await expect(panel(page).getByRole("status")).toHaveText("送りました。ありがとうございます。");
  // 送ったら、欄を空に戻す。
  await expect(panel(page).getByLabel("内容")).toHaveValue("");
  await expect(panel(page).getByLabel("種類")).toHaveValue("");

  expect(await stored(device)).toEqual([
    {
      kind: "bug",
      body: "ログインのボタンを押すと止まります。",
      reply_email: null,
      page: "/account",
      status: "new",
      by_device: true,
      by_user: false,
    },
  ]);
});

test("ログイン中は利用者の分として送れ、返信用のメールも残る", async ({ page }) => {
  const user = await createUser("花子");
  await openFirstTime(page);
  await login(page, user);
  await send(page, "ご要望・アイデア", "ダークモードがほしいです。", "hanako@example.com");
  await expect(panel(page).getByRole("status")).toHaveText("送りました。ありがとうございます。");
  expect(await stored(user)).toEqual([
    {
      kind: "request",
      body: "ダークモードがほしいです。",
      reply_email: "hanako@example.com",
      page: "/account",
      status: "new",
      by_device: false,
      by_user: true,
    },
  ]);
});

test("種類・内容・メールの形が違えば送らず、1日6件目は断る", async ({ page }) => {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  await openFirstTime(page, "/account");
  const alert = panel(page).getByRole("alert");

  await panel(page).getByLabel("内容").fill("内容だけ");
  await panel(page).getByRole("button", { name: "送る" }).click();
  await expect(alert).toHaveText("お問い合わせの種類を選んでください。");
  await send(page, "その他", "   ");
  await expect(alert).toHaveText("内容を書いてください。");
  await send(page, "その他", "返信がほしいです", "hanako@example");
  await expect(alert).toHaveText("返信用のメールアドレスの形式が正しくありません。");
  // 内容の欄は、1000文字より多くは入らない。
  await panel(page).getByLabel("内容").fill("あ".repeat(1005));
  await expect(panel(page).getByText("1000 / 1000文字")).toBeVisible();
  expect(await stored(device)).toEqual([]);

  for (let i = 1; i <= 5; i++) {
    await send(page, "その他", `${i}件目`);
    await expect(panel(page).getByRole("status")).toBeVisible();
  }
  await send(page, "その他", "6件目");
  await expect(alert).toHaveText(
    "お問い合わせは24時間で5件までです。時間をおいてから試してください。",
  );
  expect(await stored(device)).toHaveLength(5);
});

test("ログインに失敗したときの知らせから、お問い合わせへ進める", async ({ page }) => {
  await openFirstTime(page, "/account?login=failed");
  await page.getByRole("link", { name: "うまくいかないときは、お問い合わせへ" }).click();
  await expect(page).toHaveURL(/#support$/);
  await expect(panel(page)).toBeInViewport();
});

test("幅320pxでも、お問い合わせの欄が横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openFirstTime(page, "/account");
  await expect(panel(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
