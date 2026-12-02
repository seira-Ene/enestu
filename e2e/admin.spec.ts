import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { createUser, login, makeAdmin, openFirstTime, readWebhooks } from "./helpers";

/** 管理①：管理者だけのお問い合わせ一覧と、届いたときの通知。 */

/** 未ログインの端末として、お問い合わせを送る。 */
async function sendInquiry(
  request: APIRequestContext,
  body: string,
  kind = "bug",
  replyEmail: string | null = null,
): Promise<void> {
  const response = await request.post("/api/support", {
    headers: { "x-device-id": crypto.randomUUID() },
    data: { kind, body, replyEmail, page: "/quiz" },
  });
  expect(response.status()).toBe(201);
}

async function signInAsAdmin(page: Page): Promise<void> {
  const user = await createUser("管理人");
  await makeAdmin(user);
  await openFirstTime(page);
  await login(page, user);
}

const notFound = (page: Page) => page.getByText("ページが見つかりません。");

test("お問い合わせが届くと、種類と管理画面のリンクだけを通知する（本文とメールは送らない）", async ({
  request,
}) => {
  const before = (await readWebhooks()).length;
  await sendInquiry(request, "ひみつの本文です", "request", "secret@example.com");
  await expect.poll(async () => (await readWebhooks()).length).toBe(before + 1);
  const latest = JSON.stringify((await readWebhooks()).at(-1));
  expect(latest).toContain("ご要望・アイデア（未ログインの端末から）");
  expect(latest).toContain("http://localhost:3100/admin");
  expect(latest).not.toContain("ひみつの本文です");
  expect(latest).not.toContain("secret@example.com");
});

test("管理者でない人には、管理の画面もAPIも見つからないことにする", async ({
  page,
  browser,
  request,
}) => {
  await openFirstTime(page, "/admin");
  await expect(notFound(page)).toBeVisible();
  const asDevice = await request.get("/api/admin/support", {
    headers: { "x-device-id": crypto.randomUUID() },
  });
  expect(asDevice.status()).toBe(404);

  // ログインしていても、管理者でなければ同じ。
  const user = await createUser("ふつうの人");
  const context = await browser.newContext();
  const other = await context.newPage();
  await openFirstTime(other);
  await login(other, user);
  await other.goto("/admin");
  await expect(notFound(other)).toBeVisible();
  expect(
    (await other.request.get("/api/admin/support", { headers: { "x-account-id": user } })).status(),
  ).toBe(404);
  await context.close();
});

test("管理者は、未対応から一覧し、状態とメモを保存できる", async ({ page, request }) => {
  const marker = crypto.randomUUID().slice(0, 8);
  await sendInquiry(request, `${marker}：テストの画面で止まります`, "bug", "hanako@example.com");
  await sendInquiry(request, `${marker}：ダークモードがほしい`, "request");
  await signInAsAdmin(page);
  await page.goto("/admin");

  const filters = page.getByRole("group", { name: "状態で絞り込む" });
  await expect(filters.getByRole("button", { name: /^未対応/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const item = page.getByRole("article").filter({ hasText: `${marker}：テストの画面で止まります` });
  await expect(item).toContainText("不具合の報告");
  await expect(item).toContainText("未ログインの端末");
  await expect(item).toContainText("画面：/quiz");
  await expect(item.getByRole("link", { name: "hanako@example.com" })).toHaveAttribute(
    "href",
    "mailto:hanako@example.com",
  );

  await item.getByLabel("状態").selectOption({ label: "対応済み" });
  await item.getByLabel("メモ").fill("  直しました  ");
  await item.getByRole("button", { name: /を保存$/ }).click();
  // 未対応の一覧から消える。
  await expect(item).toHaveCount(0);
  await expect(
    page.getByRole("article").filter({ hasText: `${marker}：ダークモードがほしい` }),
  ).toBeVisible();

  await filters.getByRole("button", { name: /^対応済み/ }).click();
  const done = page.getByRole("article").filter({ hasText: `${marker}：テストの画面で止まります` });
  await expect(done.getByLabel("メモ")).toHaveValue("直しました");
  await expect(done.getByLabel("状態")).toHaveValue("done");
});

test("幅320pxでも、管理の画面が横にはみ出さない", async ({ page, request }) => {
  await sendInquiry(request, "とても長い本文".repeat(20));
  await page.setViewportSize({ width: 320, height: 800 });
  await signInAsAdmin(page);
  await page.goto("/admin");
  await expect(page.getByRole("article").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
