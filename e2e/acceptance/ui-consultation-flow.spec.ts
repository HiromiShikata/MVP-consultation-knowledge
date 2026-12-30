import { expect, test } from "@playwright/test";
import {
  answerableQuestions,
  finishRecordingOnScreen,
  grantAllConsentsOnScreen,
  openConsultationFromList,
  registerConsultationOnScreen,
  signInThroughLoginScreen,
  startRecordingOnScreen,
} from "./ui-support";

const title = "開始時期・勤怠データ移行・価格相談";
const participants = ["顧客 担当A", "顧客 担当B"] as const;

test.describe.configure({ mode: "serial" });

let recorder: Awaited<ReturnType<typeof signInThroughLoginScreen>>;
let reviewer: Awaited<ReturnType<typeof signInThroughLoginScreen>>;

test.beforeAll(async ({ browser }) => {
  recorder = await signInThroughLoginScreen(browser, "aoki");
});

test.beforeAll(async ({ browser }) => {
  reviewer = await signInThroughLoginScreen(browser, "nishimura");
});

test("9.1-1 相談を登録して記録を確認待ちにできる", async () => {
  await registerConsultationOnScreen(recorder.page, {
    title,
    assignee: "青木",
    organization: "本社 / 相談部",
    participants,
  });
  await grantAllConsentsOnScreen(recorder.page, participants.length);
  await startRecordingOnScreen(recorder.page);
  await expect(recorder.page.getByText(/^00:00:0[2-9]$/).first()).toBeVisible({ timeout: 5000 });
  await finishRecordingOnScreen(recorder.page);
  await expect(recorder.page).toHaveURL(/\/consultations\/[^/]+(\?.*)?$/, { timeout: 3000 });
  await expect(recorder.page.getByRole("heading", { name: title })).toBeVisible({ timeout: 3000 });
  await expect(recorder.page.getByText("確認待ち").first()).toBeVisible({ timeout: 3000 });
  await expect(recorder.page.getByRole("combobox", { name: "宛先" })).toHaveCount(0);
  await recorder.context.close();
});

test("9.1-2 確認担当が要点と発言を確認できる", async () => {
  const page = reviewer.page;
  await openConsultationFromList(page, title, "確認待ち");

  const speakerSelects = page.getByRole("combobox", { name: "話者" });
  await expect(speakerSelects).toHaveCount(5, { timeout: 3000 });
  const addresseeSelects = page.getByRole("combobox", { name: "宛先" });
  await expect(addresseeSelects).toHaveCount(5, { timeout: 3000 });
  await addresseeSelects.first().selectOption({ label: "青木" }, { timeout: 3000 });
  await page.reload();
  await expect(addresseeSelects.first().locator("option:checked")).toHaveText("青木");
  await addresseeSelects.first().selectOption({ label: "大沢" });
  await page.reload();
  await expect(addresseeSelects.first().locator("option:checked")).toHaveText("大沢");
  await page.getByRole("button", { name: "確認済みにする" }).click({ timeout: 3000 });
  await expect(page.getByText("話者が決まっていない発言があります")).toBeVisible({ timeout: 3000 });
  await expect(page.getByText("確認待ち").first()).toBeVisible({ timeout: 3000 });
  const staffLabels = ["青木", "青木", "顧客 担当A", "青木", "顧客 担当A"];
  for (const [index, label] of staffLabels.entries()) {
    await speakerSelects.nth(index).selectOption({ label }, { timeout: 3000 });
  }

  await expect(page.getByText("採用", { exact: true })).toBeVisible({ timeout: 3000 });
  await page.getByLabel("要望").fill("白い勤怠設定と季節のCSVデータ", { timeout: 3000 });
  await page.getByRole("textbox", { name: "判断", exact: true }).fill("代替の部材で対応", { timeout: 3000 });
  await page.getByLabel("判断の理由").fill("在庫状況を確認し、代替品も併記するため", { timeout: 3000 });
  await page.getByLabel("次にすること").fill("見積もりを更新", { timeout: 3000 });
  await page.getByRole("button", { name: "保存" }).click({ timeout: 3000 });
  await expect(page.getByText("白い勤怠設定と季節のCSVデータ")).toBeVisible({ timeout: 3000 });

  await page.getByText("はい、母と私と弟の三人です。").click({ timeout: 3000 });
  await expect(page).toHaveURL(/passage=/, { timeout: 3000 });
  const selectedUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(selectedUrl, { timeout: 3000 });
  await page.getByRole("button", { name: "確認済みにする" }).click({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "確認済みにする" })).toHaveCount(0, { timeout: 3000 });
  await expect(page.getByText("確認済み").first()).toBeVisible({ timeout: 3000 });
  await expect(page.getByRole("combobox", { name: "宛先" })).toHaveCount(0);
  await reviewer.context.close();
});

test("9.1-3 確認後は相談本文を伏せ、質問に根拠を示す", async ({ browser }) => {
  const asker = await signInThroughLoginScreen(browser, "aoki");
  const askerPage = asker.page;
  await openConsultationFromList(askerPage, title, "確認済み");
  await expect(askerPage.getByText("■■様のご担当者との相談は、ご参加の人数をまず確認させてください。")).toBeVisible({
    timeout: 3000,
  });
  await expect(askerPage.getByText("北川")).toHaveCount(0);

  await askerPage.getByRole("link", { name: "質問", exact: true }).click({ timeout: 3000 });
  const seatingQuestion = answerableQuestions[0];
  await askerPage.getByRole("textbox").first().fill(seatingQuestion.text, { timeout: 3000 });
  await askerPage.getByRole("button", { name: "質問する" }).click({ timeout: 3000 });
  await expect(askerPage.getByText(seatingQuestion.answer)).toBeVisible({ timeout: 3000 });
  await expect(
    askerPage.getByText("CSV取り込み前に、社員番号・日付・出退勤時刻・休憩の列と件数を確認します。"),
  ).toBeVisible({ timeout: 3000 });
  await expect(askerPage.getByText("取り込み前に、対象月と列の対応を担当者と確認します。")).toBeVisible({
    timeout: 3000,
  });
  await expect(askerPage.getByText(title).first()).toBeVisible({ timeout: 3000 });
  await asker.context.close();
});

test("オーナーのログイン監査記録をAPIと設定画面で確認できる", async ({ browser }) => {
  const owner = await signInThroughLoginScreen(browser, "owner");
  const response = await owner.page.request.get("/api/tenant/audit-logs");
  expect(response.status()).toBe(200);
  const payload = (await response.json()) as {
    items: { action: string; userId: string }[];
  };
  expect(payload.items).toContainEqual(
    expect.objectContaining({ action: "login", userId: "user-owner" }),
  );
  await owner.page.getByRole("link", { name: "設定", exact: true }).click();
  await owner.page.getByRole("link", { name: "監査ログ", exact: true }).click();
  await expect(owner.page.getByRole("heading", { name: "監査ログ" })).toBeVisible({ timeout: 3000 });
  await expect(owner.page.getByRole("row").filter({ hasText: "ログイン" }).first()).toBeVisible({ timeout: 3000 });
  await owner.context.close();
});
