import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { TYPE_STEP_MS } from "../src/domain/expression";
import { cafe } from "../src/themes/cafe";
import { openFirstTime, screen } from "./helpers";

const hero = (page: Page) => page.getByRole("region", { name: /の応援$/ });
const speech = (page: Page) => hero(page).locator("[aria-live]");
const animationOf = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).animationName);

/** 1文字ずつの遅れ（ミリ秒）。 */
const charDelays = (page: Page) =>
  speech(page)
    .locator(".type-char")
    .evaluateAll((chars) => chars.map((el) => parseFloat(getComputedStyle(el).animationDelay) * 1000));

/** 吹き出しの下の方を押す（話しかけるボタンを避ける）。 */
async function tapBubble(page: Page): Promise<void> {
  const box = await hero(page).boundingBox();
  if (box === null) throw new Error("吹き出しが見えない");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 12);
}

async function tapArt(page: Page): Promise<void> {
  const box = await hero(page).boundingBox();
  if (box === null) throw new Error("絵が見えない");
  await page.mouse.click(box.x + box.width / 2, box.y + 40);
}

test("セリフは1文字ずつ出るが、文字は最初から全部あり、立ち絵は呼吸する", async ({ page }) => {
  await openFirstTime(page);
  const text = await speech(page).innerText();
  expect(text.length).toBeGreaterThan(5);
  expect(await animationOf(speech(page).locator(".type-char").first())).toBe("type-in");
  const delays = await charDelays(page);
  expect(delays).toEqual(Array.from(text, (_, index) => index * TYPE_STEP_MS));
  expect(await animationOf(hero(page).locator(".breathe"))).toBe("breathe");
});

test("出している途中に吹き出しを押すと全文になり、出し終わったら話しかける", async ({ page }) => {
  await openFirstTime(page);
  // 立ち絵を押すと、新しいセリフを1文字ずつ出し始める。
  const first = await speech(page).innerText();
  await tapArt(page);
  await expect(speech(page)).not.toHaveText(first);
  const talk = await speech(page).innerText();

  // 途中で吹き出しを押すと、セリフは変えずに全文にする。
  await tapBubble(page);
  await expect(hero(page).locator("[data-typed='skipped']")).toHaveCount(1);
  await expect(speech(page)).toHaveText(talk);
  expect(await animationOf(speech(page).locator(".type-char").last())).toBe("none");

  // 全文のときに吹き出しを押すと、新しいセリフにする（また1文字ずつ）。
  await tapBubble(page);
  await expect(speech(page)).not.toHaveText(talk);
  await expect(hero(page).locator("[data-typed='skipped']")).toHaveCount(0);
  expect(await animationOf(speech(page).locator(".type-char").last())).toBe("type-in");
});

test("出し終わった後に画面が描き直されても、吹き出しを押すと話しかける", async ({ page }) => {
  await openFirstTime(page);
  const first = await speech(page).innerText();
  await page.waitForTimeout([...first].length * TYPE_STEP_MS + 200);
  // 科目名を入れると、ホームが描き直される（セリフは同じまま）。
  await screen(page).getByPlaceholder("例：線形代数").fill("数学");
  await expect(speech(page)).toHaveText(first);
  await tapBubble(page);
  await expect(speech(page)).not.toHaveText(first);
  await expect(hero(page).locator("[data-typed='skipped']")).toHaveCount(0);
});

test("「話しかける」は、出している途中でも新しいセリフにする", async ({ page }) => {
  await openFirstTime(page);
  const button = hero(page).getByRole("button", { name: /に話しかける$/ });
  await button.click();
  const talk = await speech(page).innerText();
  await button.click();
  await expect(speech(page)).not.toHaveText(talk);
});

test("動きを減らす設定では、最初から全文を見せ、呼吸もせず、吹き出しを押すと話しかける", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openFirstTime(page);
  expect(await animationOf(speech(page).locator(".type-char").first())).toBe("none");
  expect(await animationOf(hero(page).locator(".breathe"))).toBe("none");
  const first = await speech(page).innerText();
  await tapArt(page);
  await expect(speech(page)).not.toHaveText(first);
  const talk = await speech(page).innerText();
  await tapBubble(page);
  await expect(speech(page)).not.toHaveText(talk);
});

async function addQuizCards(request: APIRequestContext, device: string, count: number) {
  await request.post("/api/cards/bulk", {
    headers: { "x-device-id": device },
    data: {
      cards: Array.from({ length: count }, (_, index) => ({
        id: crypto.randomUUID(),
        subject: "数学",
        question: `問${index + 1}`,
        answer: "答え",
      })),
    },
  });
}

async function startQuiz(page: Page, request: APIRequestContext, count: number): Promise<void> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  await addQuizCards(request, device, count);
  await openFirstTime(page, "/quiz");
  await screen(page).getByRole("button", { name: /（最大/ }).click();
}

async function answer(page: Page, value: string): Promise<void> {
  const quiz = screen(page);
  await quiz.getByRole("textbox").fill(value);
  await quiz.getByRole("button", { name: "答える" }).click();
}

const next = (page: Page) => screen(page).getByRole("button", { name: "次へ" }).click();
const face = (page: Page, kind: "happy" | "sad") => hero(page).locator(`[data-face="${kind}"]`);
const missLines = cafe.quiz.cheers.missStreak;

test("正解すると笑顔、3問続けて不正解で泣き顔と励まし、また戻る", async ({ page, request }) => {
  await startQuiz(page, request, 6);
  const portrait = hero(page).locator(".breathe");
  expect(await animationOf(portrait)).toBe("breathe");

  await answer(page, "答え");
  await expect(face(page, "happy").locator("img")).toHaveAttribute("src", /cafe-happy/);
  await next(page);
  await expect(face(page, "happy")).toHaveCount(0);

  // 2問続けて不正解では、まだ泣き顔にしない。
  await answer(page, "ちがう");
  await expect(speech(page)).not.toHaveText("");
  await expect(face(page, "sad")).toHaveCount(0);
  await next(page);
  await answer(page, "ちがう");
  await expect(face(page, "sad")).toHaveCount(0);
  await next(page);

  // 3問目で、泣き顔・涙・励ましのセリフ。しばらくしたら消える。
  await answer(page, "ちがう");
  await expect(face(page, "sad").locator("img")).toHaveAttribute("src", /cafe-sad/);
  await expect(face(page, "sad").locator(".face-tear")).toHaveCount(1);
  expect(missLines).toContain(await speech(page).innerText());
  await expect
    .poll(() => face(page, "sad").evaluate((el) => getComputedStyle(el).opacity), {
      timeout: 4_000,
    })
    .toBe("0");
  await next(page);

  // 4問目では出さない。
  await answer(page, "ちがう");
  await expect(face(page, "sad")).toHaveCount(0);
  expect(missLines).not.toContain(await speech(page).innerText());
});

test("正誤を手で直すと、続けて不正解の数え方も直す", async ({ page, request }) => {
  await startQuiz(page, request, 4);
  for (let index = 0; index < 2; index += 1) {
    await answer(page, "ちがう");
    await next(page);
  }
  await answer(page, "ちがう");
  await expect(face(page, "sad")).toHaveCount(1);

  await screen(page).getByRole("button", { name: "正解にする" }).click();
  await expect(face(page, "sad")).toHaveCount(0);
  await expect(face(page, "happy")).toHaveCount(1);
  await screen(page).getByRole("button", { name: "不正解に戻す" }).click();
  await expect(face(page, "sad")).toHaveCount(1);
});

test("動きを減らす設定では、泣き顔は次の問題まで残す", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await startQuiz(page, request, 3);
  for (let index = 0; index < 2; index += 1) {
    await answer(page, "ちがう");
    await next(page);
  }
  await answer(page, "ちがう");
  await expect(face(page, "sad")).toHaveCount(1);
  await page.waitForTimeout(2500);
  expect(await face(page, "sad").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
});
