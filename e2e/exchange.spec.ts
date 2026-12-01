import { expect, test, type Page } from "@playwright/test";
import { MATERIAL_SLOTS, SPECIAL_TITLE_COST, XP_DAILY_LIMIT } from "../src/domain/exchange";
import { cafe } from "../src/themes/cafe";
import { live } from "../src/themes/live";
import { addPrize, addStudy, ageExchanges, openFirstTime } from "./helpers";

const exchange = (page: Page) => page.getByRole("region", { name: "交換所" });
const collection = (page: Page) => page.getByRole("region", { name: "図鑑" });
/** 持っている券。数字は動いて見せるので、読み上げ用の最終の値で確かめる。 */
const tickets = (page: Page, count: number) =>
  page.getByRole("region", { name: "ガチャを引く" }).getByText(`${count}枚`, { exact: true });
const { specialTitle } = cafe.gacha;

/** 景品を持たせた新しい端末で、ガチャの画面を開く。端末IDを返す。 */
async function openGacha(page: Page, items: Readonly<Record<string, number>>) {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  for (const [item, count] of Object.entries(items)) await addPrize(device, item, count);
  // 引いたことにした分も券を使っているので、その分の学習（券1枚＝30分）を足して、残りを0枚にする。
  const pulls = Object.values(items).reduce((total, count) => total + count, 0);
  await addStudy({ device }, pulls * 30);
  await openFirstTime(page, "/gacha");
  return device;
}

test("ノーマルの素材10個を券1枚と交換し、使い切った素材は図鑑に0で残る", async ({ page }) => {
  await openGacha(page, { "cafe-n1": 6, "cafe-n2": 5, "cafe-r1": 4 });
  await expect(tickets(page, 0)).toBeAttached();
  await expect(exchange(page).getByRole("listitem").first()).toContainText("持っている数：11個");
  // レアは4個なので、まだ交換できない。
  await expect(exchange(page)).toContainText("持っている数：4個（あと1個）");
  await expect(
    exchange(page).getByRole("button", { name: "レアの素材5個を券1枚と交換する" }),
  ).toHaveCount(0);

  await exchange(page).getByRole("button", { name: "ノーマルの素材10個を券1枚と交換する" }).click();
  await expect(exchange(page).getByRole("status")).toHaveText("券1枚と交換しました。");
  await expect(tickets(page, 1)).toBeAttached();
  await expect(exchange(page).getByRole("listitem").first()).toContainText(
    "持っている数：1個（あと9個）",
  );
  // 多く持っていた角砂糖（6個）を使い切り、コーヒー豆は1個残る。
  await expect(
    collection(page).getByRole("article", { name: `ノーマル：${cafe.gacha.prizes.n1.name}` }),
  ).toContainText("持っている数：0");
  await expect(
    collection(page).getByRole("article", { name: `ノーマル：${cafe.gacha.prizes.n2.name}` }),
  ).toContainText("持っている数：1");
});

test("6種を3個ずつで特別な称号と交換し、セリフが出て、称号にセットできる", async ({ page }) => {
  await openGacha(
    page,
    Object.fromEntries(MATERIAL_SLOTS.map((slot) => [`cafe-${slot}`, SPECIAL_TITLE_COST])),
  );
  const needed = exchange(page).getByRole("list", { name: "必要な素材" });
  await expect(needed.getByRole("listitem")).toHaveCount(MATERIAL_SLOTS.length);
  await expect(needed).toContainText(`${cafe.gacha.prizes.r3.name}3/3`);

  await exchange(page)
    .getByRole("button", { name: `素材を特別な称号「${specialTitle.name}」と交換する` })
    .click();
  await expect(exchange(page).getByRole("status")).toHaveText(
    `称号「${specialTitle.name}」を手に入れました。`,
  );
  await expect(exchange(page)).toContainText(`${cafe.character.name}「${specialTitle.text}」`);
  await expect(exchange(page)).toContainText("交換済み");
  await expect(needed).toHaveCount(0);

  await exchange(page).getByRole("link", { name: "称号をセットする" }).click();
  const panel = page.getByRole("region", { name: "称号" });
  await panel.getByRole("radio", { name: `${specialTitle.name}（交換）` }).check();
  await panel.getByRole("button", { name: "この称号にする" }).click();
  await expect(panel.getByRole("status")).toHaveText(`称号を「${specialTitle.name}」にしました。`);
  await page.goto("/");
  await expect(page.locator("[data-title]")).toHaveText(`称号：${specialTitle.name}`);
});

test("ボタンを使わずに送っても、足りない素材や2回目の称号では交換できない", async ({
  page,
  request,
}) => {
  const device = await openGacha(
    page,
    Object.fromEntries(MATERIAL_SLOTS.map((slot) => [`cafe-${slot}`, SPECIAL_TITLE_COST])),
  );
  const send = (data: object) =>
    request.post("/api/gacha/exchange", { headers: { "x-device-id": device }, data });
  const setTitle = (titleId: string) =>
    request.post("/api/settings", { headers: { "x-device-id": device }, data: { titleId } });

  // 交換する前は、特別な称号をセットできない。
  expect((await setTitle("craft:cafe")).status()).toBe(400);

  const otherWorld = await send({ kind: "ticket_n", world: "live" });
  expect(otherWorld.status()).toBe(409);
  expect(await otherWorld.json()).toMatchObject({ code: "materials" });
  expect((await send({ kind: "ticket_sr", world: "cafe" })).status()).toBe(400);

  expect((await send({ kind: "title", world: "cafe" })).status()).toBe(200);
  const again = await send({ kind: "title", world: "cafe" });
  expect(again.status()).toBe(409);
  expect(await again.json()).toMatchObject({ code: "exchanged" });
  expect((await setTitle("craft:cafe")).status()).toBe(201);
  expect((await setTitle("craft:live")).status()).toBe(400);
});

test("素材を経験値と交換し、レベルが上がるとお祝いする。券は増えず、1日100まで", async ({
  page,
  request,
}) => {
  // 学習で経験値1020（Lv.6、Lv.7まであと30）。
  const device = await openGacha(page, { "cafe-n1": 11, "cafe-r1": 6 });
  const left = (xp: number) => exchange(page).getByText(`今日はあと${xp}交換できます`);
  const status = exchange(page).getByRole("status");
  const rare = exchange(page).getByRole("button", { name: "レアの素材2個を経験値30と交換する" });
  const normal = exchange(page).getByRole("button", {
    name: "ノーマルの素材5個を経験値25と交換する",
  });
  await expect(left(XP_DAILY_LIMIT)).toBeVisible();

  await rare.click();
  await expect(status).toHaveText("経験値30をもらいました。Lv.7になりました！");
  await expect(page.locator("[data-celebration]")).toHaveAttribute("data-size", "big");
  await expect(left(70)).toBeVisible();

  await normal.click();
  await expect(status).toHaveText("経験値25をもらいました。");
  await expect(left(45)).toBeVisible();
  await rare.click();
  await expect(status).toHaveText("経験値30をもらいました。");

  // 残り15では、どちらも交換できない。素材はまだある。
  await expect(left(15)).toBeVisible();
  await expect(exchange(page).getByText("今日の分は終わりです")).toHaveCount(2);
  await expect(rare).toHaveCount(0);
  await expect(normal).toHaveCount(0);
  // 経験値は券にならない。
  await expect(tickets(page, 0)).toBeAttached();

  const headers = { "x-device-id": device };
  const over = await request.post("/api/gacha/exchange", {
    headers,
    data: { kind: "xp_n", world: "cafe" },
  });
  expect(over.status()).toBe(409);
  expect(await over.json()).toMatchObject({ code: "xp_limit" });
  const progress = await (await request.get("/api/progress", { headers })).json();
  expect(progress).toMatchObject({ totals: { materialXp: 85 } });

  // 次の日（朝4時から）は、また100まで交換できる。
  await ageExchanges(device);
  await page.reload();
  await expect(left(XP_DAILY_LIMIT)).toBeVisible();
  await expect(rare).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("region", { name: cafe.progress.label })).toContainText("Lv.7");
});

test("素材でもらった経験値でも、レベルの称号が解放される", async ({ page, request }) => {
  // 学習で経験値720（Lv.5、Lv.6まであと30。Lv.6で3つ目の称号）。
  const device = await openGacha(page, { "cafe-n1": 8, "cafe-r1": 4 });
  const setTitle = () =>
    request.post("/api/settings", {
      headers: { "x-device-id": device },
      data: { titleId: "rank:cafe:3" },
    });
  expect((await setTitle()).status()).toBe(400);

  await exchange(page).getByRole("button", { name: "レアの素材2個を経験値30と交換する" }).click();
  await expect(exchange(page).getByRole("status")).toHaveText(
    "経験値30をもらいました。Lv.6になりました！新しい称号とセリフ！",
  );
  expect((await setTitle()).status()).toBe(201);
});

test("幅320pxでも、交換の文字がボタンに重ならず、横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openGacha(page, { "cafe-n1": 12, "cafe-r1": 5 });
  // 券と経験値の交換の行（ほかの行を中に持たない、ボタンのある行）。
  const rows = exchange(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("button"), hasNot: page.getByRole("listitem") });
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    const text = await row.locator("p").first().boundingBox();
    const button = await row.getByRole("button").boundingBox();
    expect((text?.x ?? 0) + (text?.width ?? 0)).toBeLessThanOrEqual(button?.x ?? 0);
    // 折り返さない部分が、段落の外にはみ出していない。
    expect(
      await row
        .locator("p")
        .first()
        .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    ).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("持っている素材を、すべての世界線の分まとめて見られる", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openGacha(page, { "cafe-n1": 10, "live-r2": 2 });
  const materials = page.getByRole("region", { name: "持っている素材" });
  const cafeList = materials.getByRole("list", { name: `${cafe.displayName}の素材` });
  // 今の世界線（カフェ）を開いておく。持ったことのない素材は名前を伏せる。
  await expect(cafeList).toBeVisible();
  await expect(cafeList.getByRole("listitem").first()).toContainText(
    `${cafe.gacha.prizes.n1.name}10個`,
  );
  await expect(cafeList.getByRole("listitem").nth(1)).toHaveText(/^N？？？0個$/);
  await expect(materials).toContainText("ノーマル10個・レア0個");

  // ほかの世界線は、開くと見える。
  const liveList = materials.getByRole("list", { name: `${live.displayName}の素材` });
  await expect(liveList).toBeHidden();
  await materials.locator("summary").filter({ hasText: live.displayName }).click();
  await expect(liveList.getByRole("listitem").nth(4)).toContainText(
    `${live.gacha.prizes.r2.name}2個`,
  );

  // 交換で使い切った素材は、名前を出したまま 0 にする。
  await exchange(page).getByRole("button", { name: "ノーマルの素材10個を券1枚と交換する" }).click();
  await expect(exchange(page).getByRole("status")).toHaveText("券1枚と交換しました。");
  await expect(cafeList.getByRole("listitem").first()).toContainText(
    `${cafe.gacha.prizes.n1.name}0個`,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
