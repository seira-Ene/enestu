import { expect, test, type Page } from "@playwright/test";
import { cafe } from "../src/themes/cafe";
import { addAnswers, openFirstTime } from "./helpers";

const quest = (page: Page) => page.getByRole("region", { name: cafe.quest.title });
const claimButton = (page: Page) =>
  quest(page).getByRole("button", { name: "今日のクエストの報酬を受け取る" });
const rareNames = (["r1", "r2", "r3"] as const).map((slot) => cafe.gacha.prizes[slot].name);

/** 新しい端末で、今日の「数学」の解答を入れてから、ホームを開く。端末IDを返す。 */
async function openWithAnswers(
  page: Page,
  count: number,
  isCorrect: boolean,
): Promise<string> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  await addAnswers(device, count, isCorrect);
  await openFirstTime(page);
  return device;
}

test("苦手のクエストを達成すると、レアの素材を1日1回受け取れる", async ({ page }) => {
  const device = await openWithAnswers(page, 4, false);
  await expect(quest(page)).toContainText("達成の報酬・レアの素材");
  await expect(quest(page)).toContainText("未達成");
  await expect(claimButton(page)).toHaveCount(0);

  await addAnswers(device, 1, false);
  await page.reload();
  await claimButton(page).click();
  const status = quest(page).getByRole("status");
  await expect(status).toHaveText(/^受け取りました：素材「.+」$/);
  const name = (await status.innerText()).replace(/^受け取りました：素材「/, "").replace(/」$/, "");
  expect(rareNames).toContain(name);
  await expect(quest(page).getByRole("article", { name: `レア：${name}` })).toBeVisible();
  await expect(quest(page)).toContainText("受け取り済み");

  // 記録の画面のクエストでも、受け取り済み。
  await page.goto("/stats");
  await expect(quest(page)).toContainText("受け取り済み");
  await expect(claimButton(page)).toHaveCount(0);

  // 図鑑に入っている。
  await page.goto("/gacha");
  await expect(page.getByRole("article", { name: `レア：${name}` }).first()).toBeVisible();
});

test("目標のないクエスト（苦手なし）には、報酬を出さない", async ({ page }) => {
  await openWithAnswers(page, 5, true);
  await expect(quest(page)).toContainText(cafe.quest.lines.clear);
  await expect(quest(page)).not.toContainText("達成の報酬");
});

test("ボタンを使わずに送っても、達成していない科目やクエストでは受け取れない", async ({
  page,
  request,
}) => {
  const device = await openWithAnswers(page, 5, false);
  const send = (body: object) =>
    request.post("/api/daily", {
      headers: { "x-device-id": device },
      data: { kind: "quest", world: "cafe", ...body },
    });

  const other = await send({ quest: { kind: "weak", subject: "英語" } });
  expect(other.status()).toBe(409);
  expect(await other.json()).toMatchObject({ code: "not_achieved" });

  const study = await send({ quest: { kind: "neglected", subject: "数学" } });
  expect(study.status()).toBe(409);

  const starter = await send({ quest: { kind: "starter", subject: "数学" } });
  expect(starter.status()).toBe(400);

  const ok = await send({ quest: { kind: "weak", subject: "数学" } });
  expect(ok.status()).toBe(200);
  const again = await send({ quest: { kind: "weak", subject: "数学" } });
  expect(again.status()).toBe(409);
  expect(await again.json()).toMatchObject({ code: "claimed" });

  await page.reload();
  await expect(quest(page)).toContainText("受け取り済み");
});
