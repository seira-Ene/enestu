import { expect, test, type Locator, type Page } from "@playwright/test";
import { addStudy, openFirstTime, recordStudy, screen } from "./helpers";

/** 画面のいちばん外側のパネル（ダイアログと、パネルの中のパネルを除く）の動き。 */
const panelMotion = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main .panel")]
      .filter((el) => el.tagName !== "DIALOG" && el.parentElement?.closest(".panel") === null)
      .map((el) => {
        const style = getComputedStyle(el);
        // 親の中で何番目か（1から）。
        const order = [...(el.parentElement?.children ?? [])].indexOf(el) + 1;
        return { name: style.animationName, delay: parseFloat(style.animationDelay), order };
      }),
  );

const animationOf = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).animationName);

/** 押している間に、その大きさになるか（縮むのは0.1秒かけて）。 */
async function expectPressedScale(page: Page, button: Locator, scale: string): Promise<void> {
  const box = await button.boundingBox();
  if (box === null) throw new Error("ボタンが見えない");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(300);
  expect(await button.evaluate((el) => getComputedStyle(el).scale)).toBe(scale);
  await page.mouse.up();
}

/**
 * 数え上げの途中で見えた数と、そのとき読み上げ用に置いてあった文字を、すべて記録する。
 */
async function recordCounting(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    const spoken: string[] = [];
    Object.assign(window, { __counting: { seen, spoken } });
    new MutationObserver(() => {
      for (const el of document.querySelectorAll("[data-counting]")) {
        seen.push(el.textContent ?? "");
        const next = el.nextElementSibling;
        spoken.push(next?.classList.contains("sr-only") ? (next.textContent ?? "") : "");
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

type Counting = { seen: string[]; spoken: string[] };

const counting = (page: Page) =>
  page.evaluate(() => (window as unknown as { __counting: Counting }).__counting);

const countingSeen = async (page: Page) => (await counting(page)).seen;

async function useDevice(page: Page): Promise<string> {
  const device = crypto.randomUUID();
  await page.addInitScript((id) => localStorage.setItem("enestu_device_id", id), device);
  return device;
}

/** 経験値の「NEXT」（次のレベルまで）。数えている途中は、読み上げ用の文字が新しい値になる。 */
const levelRest = (page: Page, rest: number) =>
  screen(page).getByText(`NEXT ${rest}`, { exact: true });

test("画面を開くと、パネルが上から順にふわっと出る", async ({ page }) => {
  await openFirstTime(page);
  const orders = new Set<number>();
  for (const path of ["/", "/cards", "/quiz", "/stats", "/notes", "/gacha", "/account"]) {
    await page.goto(path);
    await expect(screen(page).locator(".panel").first()).toBeVisible();
    const panels = await panelMotion(page);
    // 並びの中で、0.06秒ずつ遅らせる（7つ目からは0.36秒で同時）。
    for (const panel of panels) {
      expect(panel.name, path).toBe("rise");
      expect(panel.delay, `${path} の ${panel.order}番目`).toBeCloseTo(
        Math.min(panel.order - 1, 6) * 0.06,
      );
      orders.add(panel.order);
    }
  }
  expect(orders.size).toBeGreaterThanOrEqual(4);
});

test("ボタンは押している間だけ縮み、ダイアログはふわっと開く", async ({ page }) => {
  await openFirstTime(page);
  const soundButton = screen(page).getByRole("button", { name: "音", exact: true });
  await expectPressedScale(page, soundButton, "0.97");
  const dialog = page.getByRole("dialog", { name: "音の設定" });
  await expect(dialog).toBeVisible();
  expect(await animationOf(dialog)).toBe("dialog-in");
  expect(await dialog.evaluate((el) => getComputedStyle(el, "::backdrop").animationName)).toBe(
    "fade-in",
  );
  // 押せないボタンは縮まない（BGMは最初OFFなので、音量のボタンは押せない）。
  const disabled = dialog.getByRole("group", { name: "BGMの音量" }).getByRole("button").first();
  await expect(disabled).toBeDisabled();
  await expectPressedScale(page, disabled, "none");
});

test("読み込みの間は仮の帯を出し、読み上げでは読み込み中と伝える", async ({ page }) => {
  await openFirstTime(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/**", async (route) => {
    await gate;
    await route.continue();
  });
  await page.reload();

  const loading = screen(page).locator("[data-loading]");
  await expect(loading.first()).toBeVisible();
  await expect(loading.first()).toHaveAttribute("aria-busy", "true");
  await expect(loading.first().getByText("読み込んでいます…")).toBeAttached();
  const bar = loading.first().locator(".loading-bar").first();
  expect(await animationOf(bar)).toBe("shimmer");
  expect(await bar.getAttribute("aria-hidden")).toBe("true");

  release();
  await expect(levelRest(page, 50)).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test("バーは0から伸び、経験値が増えると数字を数え上げる", async ({ page }) => {
  await recordCounting(page);
  const device = await useDevice(page);
  await openFirstTime(page);
  await expect(levelRest(page, 50)).toBeVisible();
  const fill = screen(page).getByRole("meter", { name: "次のレベルまで" }).locator(".meter-fill");
  expect(await animationOf(fill)).toBe("meter-grow");
  // 最初に描くときは、数え上げない。
  expect(await countingSeen(page)).toEqual([]);

  // 開いた後に、別の端末で5分（経験値10）学習したことにして、記録する。
  await addStudy({ device }, 5);
  await recordStudy(page, "数学");
  await expect(levelRest(page, 40)).toBeVisible();
  await expect(screen(page).locator("[data-counting]")).toHaveCount(0);
  const { seen, spoken } = await counting(page);
  const middle = seen.map((text) => Number(text.replace("NEXT ", "")));
  expect(middle.some((value) => value > 40 && value < 50)).toBe(true);
  // 数えている途中も、読み上げには新しい値を伝える。
  expect(new Set(spoken)).toEqual(new Set(["NEXT 40"]));
});

test("ガチャを引くと、券の枚数を数え下げる", async ({ page }) => {
  await recordCounting(page);
  const device = await useDevice(page);
  // 300分で券10枚。
  await addStudy({ device }, 300);
  await openFirstTime(page, "/gacha");
  const panel = page.getByRole("region", { name: "ガチャを引く" });
  await expect(panel.getByText("10枚", { exact: true })).toBeVisible();
  expect(await countingSeen(page)).toEqual([]);

  await panel.getByRole("button", { name: /^10連/ }).click();
  await expect(panel.getByText("0枚", { exact: true })).toBeAttached();
  await expect(panel.locator("[data-counting]")).toHaveCount(0);
  const counts = (await countingSeen(page)).map((text) => Number(text.replace("枚", "")));
  expect(counts.some((count) => count > 0 && count < 10)).toBe(true);
});

test("動きを減らす設定では、どの動きも出さず、数字もすぐ変える", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await recordCounting(page);
  const device = await useDevice(page);
  await openFirstTime(page);
  await expect(levelRest(page, 50)).toBeVisible();

  for (const panel of await panelMotion(page)) expect(panel.name).toBe("none");
  const fill = screen(page).getByRole("meter", { name: "次のレベルまで" }).locator(".meter-fill");
  expect(await animationOf(fill)).toBe("none");
  const soundButton = screen(page).getByRole("button", { name: "音", exact: true });
  await expectPressedScale(page, soundButton, "none");
  const dialog = page.getByRole("dialog", { name: "音の設定" });
  await expect(dialog).toBeVisible();
  expect(await animationOf(dialog)).toBe("none");
  await dialog.getByRole("button", { name: "閉じる" }).click();

  await addStudy({ device }, 5);
  await recordStudy(page, "数学");
  await expect(levelRest(page, 40)).toBeVisible();
  expect(await countingSeen(page)).toEqual([]);
});

test.describe("PC", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("マウスを乗せると、ボタンの色が少し変わる", async ({ page }) => {
    await openFirstTime(page);
    const start = screen(page).getByRole("button", { name: /（開始）/ });
    expect(await start.evaluate((el) => getComputedStyle(el).filter)).toBe("none");
    await start.hover();
    await expect
      .poll(() => start.evaluate((el) => getComputedStyle(el).filter))
      .toBe("brightness(1.08)");
  });
});
