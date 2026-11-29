import { expect, test, type Page } from "@playwright/test";
import { MATERIAL_SLOTS, SPECIAL_TITLE_COST } from "../src/domain/exchange";
import { cafe } from "../src/themes/cafe";
import { addPrize, addStudy, openFirstTime } from "./helpers";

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

  await exchange(page)
    .getByRole("button", { name: "ノーマルの素材10個を券1枚と交換する" })
    .click();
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

test("幅320pxでも、交換の文字がボタンに重ならず、横にはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openGacha(page, { "cafe-n1": 12, "cafe-r1": 5 });
  const rows = exchange(page).getByRole("listitem").filter({ has: page.getByRole("button") });
  await expect(rows).toHaveCount(2);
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
