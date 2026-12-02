import { expect, type Locator, type Page } from "@playwright/test";
import { toRecord, toText } from "./fake/json";
import { FAKE_URL } from "./ports";

/** まねたSupabaseへの指示。 */
async function control(path: string): Promise<unknown> {
  const response = await fetch(`${FAKE_URL}/control/${path}`);
  return response.json();
}

export async function createUser(name: string): Promise<string> {
  const body = await control(`create-user?name=${encodeURIComponent(name)}`);
  return toText(toRecord(body).id);
}

/** 端末か利用者に、minutes 分の学習の記録を足す。ガチャの券を用意するときに使う。 */
export async function addStudy(
  owner: { readonly device: string } | { readonly user: string },
  minutes: number,
): Promise<void> {
  const [kind, id] = "user" in owner ? ["user", owner.user] : ["device", owner.device];
  await control(`add-study?kind=${kind}&owner=${id}&minutes=${minutes}`);
}

/** Gemini のキーと同じ形（AIza で始まる39文字）の見本。本物のキーではない。 */
export const SAMPLE_AI_KEY = `AIza${"Gm".repeat(15)}Good1`;

/** ログインして、アカウントの画面でAIのキーを登録する。利用者のIDを返す。 */
export async function signInWithAiKey(page: Page, key = SAMPLE_AI_KEY): Promise<string> {
  const user = await createUser("花子");
  await openFirstTime(page);
  await login(page, user);
  await page.goto("/account");
  const panel = page.getByRole("region", { name: "AIの設定（Gemini）" });
  await panel.getByLabel("Gemini のAPIキー").fill(key);
  await panel.getByRole("button", { name: "キーを保存" }).click();
  await expect(panel).toContainText(`登録済み：…${key.slice(-4)}`);
  return user;
}

/** 1日の上限を試すため、その利用者がAIを count 回呼んだことにする。 */
export async function addAiRequests(user: string, count: number): Promise<void> {
  await control(`ai-requests?user=${user}&count=${count}`);
}

/** まねた Gemini が最後に受け取った頼み（確かめたい部分だけ）と、受け取った回数。 */
export async function readGeminiLast(): Promise<{
  last: Record<string, unknown> | null;
  count: number;
}> {
  const body = toRecord(await control("gemini-last"));
  const last = body.last;
  return {
    last: typeof last === "object" && last !== null ? toRecord(last) : null,
    count: Number(body.count),
  };
}

/** 保存されたAIのキーの行（暗号文と末尾4文字）。 */
export async function readAiKeyRow(
  user: string,
): Promise<readonly { ciphertext: string; last4: string }[]> {
  const body = await control(`ai-key?user=${user}`);
  const rows = toRecord(body).rows;
  return Array.isArray(rows)
    ? rows.map((row) => ({
        ciphertext: toText(toRecord(row).ciphertext),
        last4: toText(toRecord(row).last4),
      }))
    : [];
}

/** ミッションを試すため、その端末に今日の「数学」の解答を count 件足す。 */
export async function addAnswers(
  device: string,
  count: number,
  isCorrect = true,
): Promise<void> {
  await control(`add-answers?device=${device}&count=${count}&correct=${isCorrect}`);
}

/** 連続日数を試すため、その端末が daysAgo 日前に訪れたことにする。 */
export async function addPastVisits(
  device: string,
  daysAgo: readonly number[],
): Promise<void> {
  await control(`past-visits?device=${device}&days=${daysAgo.join(",")}`);
}

/** 1日の上限を試すため、上限を通さずに、今 count 回引いたことにする。 */
export async function addRecentPulls(
  owner: { readonly device: string } | { readonly user: string },
  count: number,
): Promise<void> {
  const [kind, id] = "user" in owner ? ["user", owner.user] : ["device", owner.device];
  await control(`recent-pulls?kind=${kind}&owner=${id}&count=${count}`);
}

/** その利用者を管理者にする。 */
export async function makeAdmin(user: string): Promise<void> {
  await control(`make-admin?user=${user}`);
}

/** これまでに届いた、お問い合わせの通知。 */
export async function readWebhooks(): Promise<unknown[]> {
  const body = await control("webhooks");
  const { webhooks } = toRecord(body);
  return Array.isArray(webhooks) ? webhooks : [];
}

/** その端末か利用者が送ったお問い合わせ（新しい順）。 */
export async function readSupportMessages(owner: string): Promise<unknown> {
  return control(`support-messages?owner=${owner}`);
}

/** 1日の上限が戻るのを試すため、その端末の素材の交換を1日前のことにする。 */
export async function ageExchanges(device: string): Promise<void> {
  await control(`age-exchanges?device=${device}`);
}

/** 天井を試すため、その端末がウルトラレア未満を過去に count 回引いたことにする。 */
export async function addPastPulls(device: string, count: number): Promise<void> {
  await control(`past-pulls?device=${device}&count=${count}`);
}

/** その端末に用語「光合成」を作り、上限を通さずに説明を count 件入れる。 */
export async function fillExplanations(
  deviceId: string,
  count: number,
): Promise<void> {
  await control(`fill-explanations?device=${deviceId}&count=${count}`);
}

export async function setRealtimeDown(isDown: boolean): Promise<void> {
  await control(isDown ? "realtime-down" : "realtime-up");
}

/** 初めて開いたときの、世界線の選択を済ませる。 */
export async function openFirstTime(
  page: Page,
  path = "/",
  world = "カフェ",
): Promise<void> {
  await page.goto(path);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: new RegExp(`^${world}`) })
    .click();
  await expect(dialog).toHaveCount(0);
}

export async function login(page: Page, userId: string): Promise<void> {
  await control(`next-login?id=${userId}`);
  await page.goto("/account");
  await page.getByRole("button", { name: "Googleでログイン" }).click();
  await expect(page.getByText("ログインしました。")).toBeVisible();
}

/** 1秒以上計測して記録する。 */
export async function recordStudy(page: Page, subject: string): Promise<void> {
  await startStudy(page, subject);
  await page.getByRole("button", { name: /（停止して記録）/ }).click();
  await expect(page.getByRole("button", { name: /（開始）/ })).toBeVisible();
}

/** 計測を始め、止められるようになるまで待つ。 */
export async function startStudy(page: Page, subject: string): Promise<void> {
  await page.getByPlaceholder("例：線形代数").fill(subject);
  await page.getByRole("button", { name: /（開始）/ }).click();
  await expect(page.getByRole("timer")).not.toContainText("00:00:00");
}

/** 下のナビで移る。 */
export async function openTab(page: Page, label: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "画面の切り替え" })
    .getByRole("link", { name: label })
    .click();
}

/** 今見えている画面。移った後に隠れて残る、前の画面を除く。 */
export function screen(page: Page): Locator {
  return page.locator("main:visible");
}

/** 称号と交換を試すため、その端末がその景品（例：cafe-ssr1）を count 回引いたことにする。 */
export async function addPrize(device: string, itemId: string, count = 1): Promise<void> {
  await control(`add-prize?device=${device}&item=${itemId}&count=${count}`);
}
