import { expect, test } from "@playwright/test";
import {
  finishRecordingOnScreen,
  grantAllConsentsOnScreen,
  openConsultationFromList,
  registerConsultationOnScreen,
  signInThroughLoginScreen,
  startRecordingOnScreen,
} from "./ui-support";

const title = "開始時期・勤怠データ移行・価格相談";
const originalText = "北川様のご担当者との相談は、ご参加の人数をまず確認させてください。";
const revisedText = "佐藤様のご担当者との相談は、参加の人数を先に確認させてください。";
const maskedRevisedText = "■■様のご担当者との相談は、参加の人数を先に確認させてください。";

test.describe.configure({ mode: "serial" });

let recorder: Awaited<ReturnType<typeof signInThroughLoginScreen>>;
let reviewer: Awaited<ReturnType<typeof signInThroughLoginScreen>>;

test.beforeAll(async ({ browser }) => {
  recorder = await signInThroughLoginScreen(browser, "aoki");
});

test.beforeAll(async ({ browser }) => {
  reviewer = await signInThroughLoginScreen(browser, "nishimura");
});

test("確認の担当者でない利用者には、文字を直すボタンが出ない", async () => {
  const page = recorder.page;
  await registerConsultationOnScreen(page, {
    title,
    assignee: "青木",
    organization: "本社 / 相談部",
    participants: ["顧客 担当A", "顧客 担当B"],
  });
  await grantAllConsentsOnScreen(page, 2);
  await startRecordingOnScreen(page);
  await expect(page.getByText(/^00:00:0[2-9]$/).first()).toBeVisible({ timeout: 5000 });
  await finishRecordingOnScreen(page);
  await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 3000 });
  await expect(page.getByText("確認待ち").first()).toBeVisible({ timeout: 3000 });
  await expect(page.getByText("のご担当者との相談は、ご参加の人数をまず確認させてください。")).toBeVisible({ timeout: 3000 });
  await page.getByText("のご担当者との相談は、ご参加の人数をまず確認させてください。").click({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "文字を直す" })).toHaveCount(0, { timeout: 3000 });
  await recorder.context.close();
});

test("確認の担当者が発言の文字を直して保存と取り消しができる", async () => {
  const page = reviewer.page;
  await openConsultationFromList(page, title, "確認待ち");
  await page.getByText(originalText).click({ timeout: 3000 });
  await page.getByRole("button", { name: "文字を直す" }).click({ timeout: 3000 });
  const textInput = page.getByRole("textbox", { name: "発言の文字" });
  await expect(textInput).toHaveValue(originalText, { timeout: 3000 });
  await textInput.fill("取り消す文字", { timeout: 3000 });
  await page.getByRole("button", { name: "やめる" }).click({ timeout: 3000 });
  await expect(page.getByText(originalText)).toBeVisible({ timeout: 3000 });
  await expect(page.getByText("取り消す文字")).toHaveCount(0, { timeout: 3000 });

  await page.getByRole("button", { name: "文字を直す" }).click({ timeout: 3000 });
  await textInput.fill(revisedText, { timeout: 3000 });
  await page.getByRole("button", { name: "保存する" }).click({ timeout: 3000 });
  await expect(page.getByText(revisedText)).toBeVisible({ timeout: 3000 });
  await expect(page.getByText(originalText)).toHaveCount(0, { timeout: 3000 });
  await page.reload();
  await expect(page.getByText(revisedText)).toBeVisible({ timeout: 3000 });
});

test("確認済みの相談では、文字を直すボタンが出ない", async () => {
  const page = reviewer.page;
  const speakerSelects = page.getByRole("combobox", { name: "話者" });
  await expect(speakerSelects).toHaveCount(5, { timeout: 3000 });
  const speakers = ["青木", "青木", "顧客 担当A", "青木", "顧客 担当A"];
  for (const [index, label] of speakers.entries()) {
    await speakerSelects.nth(index).selectOption({ label }, { timeout: 3000 });
  }
  await page.getByRole("button", { name: "確認済みにする" }).click({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "確認済みにする" })).toHaveCount(0, { timeout: 3000 });
  await expect(page.getByText(maskedRevisedText)).toBeVisible({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "文字を直す" })).toHaveCount(0, { timeout: 3000 });
  await reviewer.context.close();
});
