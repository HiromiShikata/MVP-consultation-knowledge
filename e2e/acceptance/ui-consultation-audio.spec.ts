import { expect, test } from "@playwright/test";
import { openConsultationFromList, sampleConsultationRows, signInThroughLoginScreen } from "./ui-support";

// The 128-second passage of the first sample consultation is the ninth passage of the list.
const ninthPassageIndex = 9;
const firstPassageIndex = 0;

test("the recording of a sample consultation has a length, and a passage plays from its time", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "owner");
  const page = session.page;
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");
  const audio = page.locator("audio");

  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.duration), { timeout: 3000 }).toBeGreaterThan(0);

  await page.locator(".passage-time").nth(ninthPassageIndex).click();
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime), { timeout: 3000 })
    .toBeGreaterThanOrEqual(7.5);
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime), { timeout: 3000 })
    .toBeLessThanOrEqual(8.5);
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentSrc))
    .toMatch(/\/audio\/3$/);

  await audio.evaluate((element: HTMLAudioElement) => element.play().catch(() => undefined));
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime), { timeout: 3000 })
    .toBeGreaterThan(9);
  await audio.evaluate((element: HTMLAudioElement) => element.pause());
  await session.context.close();
});

test("the screen shown with the recording changes with the passage time", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "owner");
  const page = session.page;
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");
  const screen = page.getByAltText("選んだ発言の時の画面");

  await page.locator(".passage-time").nth(ninthPassageIndex).click();
  await expect(screen).toHaveAttribute("src", /\/screen-captures\/2$/, { timeout: 3000 });

  await page.locator(".passage-time").nth(firstPassageIndex).click();
  await expect(screen).toHaveAttribute("src", /\/screen-captures\/1$/, { timeout: 3000 });
  await expect
    .poll(() => page.locator("audio").evaluate((element: HTMLAudioElement) => element.currentSrc))
    .toMatch(/\/audio\/1$/);
  await session.context.close();
});

test("the player shows the whole recording's time and a passage time on it", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "owner");
  const page = session.page;
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");
  const slider = page.getByRole("slider", { name: "録音全体の位置" });

  await expect.poll(() => slider.getAttribute("max"), { timeout: 3000 }).toMatch(/^173\.7/);
  await page.locator(".passage-time").nth(ninthPassageIndex).click();
  await expect(page.locator(".recording-player-time")).toHaveText("2:08 / 2:54", { timeout: 3000 });
  await session.context.close();
});

test("the position slider seeks across chunks and playback continues into the next chunk", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "owner");
  const page = session.page;
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");
  const audio = page.locator("audio");
  const slider = page.getByRole("slider", { name: "録音全体の位置" });
  await expect.poll(() => slider.getAttribute("max"), { timeout: 3000 }).toMatch(/^173\.7/);

  await slider.evaluate((element: HTMLInputElement) => {
    // React tracks the value of a controlled input, so the change is set through the native setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, "59");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentSrc), { timeout: 3000 })
    .toMatch(/\/audio\/1$/);
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime), { timeout: 3000 })
    .toBeGreaterThanOrEqual(58.5);
  await audio.evaluate((element: HTMLAudioElement) => element.play().catch(() => undefined));
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentSrc), { timeout: 8000 })
    .toMatch(/\/audio\/2$/);
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.paused), { timeout: 3000 })
    .toBe(false);
  await audio.evaluate((element: HTMLAudioElement) => element.pause());
  await session.context.close();
});

test("the player is one row of aligned controls with 44px touch targets at desktop and phone widths", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "owner");
  const page = session.page;
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");
  const button = page.locator(".recording-player-button");
  const slider = page.getByRole("slider", { name: "録音全体の位置" });
  const time = page.locator(".recording-player-time");
  await expect(slider).toBeVisible({ timeout: 3000 });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    if (viewport.width < 600) await page.getByRole("tab", { name: "画面記録" }).click();
    const buttonBox = await button.boundingBox();
    const sliderBox = await slider.boundingBox();
    const timeBox = await time.boundingBox();
    if (buttonBox === null || sliderBox === null || timeBox === null) throw new Error("player controls have no box");

    const centers = [buttonBox, sliderBox, timeBox].map((box) => box.y + box.height / 2);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
    expect(Math.max(buttonBox.y + buttonBox.height, sliderBox.y + sliderBox.height, timeBox.y + timeBox.height) - Math.min(buttonBox.y, sliderBox.y, timeBox.y)).toBeLessThanOrEqual(46);
    expect(buttonBox.height).toBeGreaterThanOrEqual(44);
    expect(buttonBox.width).toBeGreaterThanOrEqual(44);
    expect(sliderBox.height).toBeGreaterThanOrEqual(44);
    expect(sliderBox.width).toBeGreaterThan(100);
    expect(await slider.evaluate((element) => getComputedStyle(element).appearance)).toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  }
  await session.context.close();
});

test("on a 320px phone the unreadable-audio message and its retry button stay readable and inside the screen", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "owner");
  const page = session.page;
  await page.route("**/audio/*", (route) => route.abort());
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");
  await page.setViewportSize({ width: 320, height: 844 });
  await page.getByRole("tab", { name: "画面記録" }).click();
  const failure = page.locator(".recording-player-error");
  await expect(failure).toBeVisible({ timeout: 5000 });
  const message = failure.locator("span");
  const retry = page.getByRole("button", { name: "もう一度読み込む" });
  await expect(retry).toBeVisible();

  // Counts the distinct text lines a text element occupies, from the client rectangles of its text.
  const textLineCount = (locator: ReturnType<typeof page.locator>) =>
    locator.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    });

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await message.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await textLineCount(message)).toBeLessThanOrEqual(3);
  const retryBox = await retry.boundingBox();
  if (retryBox === null) throw new Error("retry button has no box");
  expect(retryBox.height).toBeGreaterThanOrEqual(44);
  expect(retryBox.x + retryBox.width).toBeLessThanOrEqual(320);
  expect(await textLineCount(retry)).toBe(1);
  await session.context.close();
});
