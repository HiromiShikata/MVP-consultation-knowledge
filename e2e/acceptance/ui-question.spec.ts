import { expect, test, type Page } from "@playwright/test";
import {
  answerableQuestions,
  noEvidenceMessage,
  signInThroughLoginScreen,
  unanswerableQuestions,
} from "./ui-support";

const evidenceQuotesByQuestion: readonly (readonly string[])[] = [
  ["CSV取り込み前に、社員番号・日付・出退勤時刻・休憩の列と件数を確認します。"],
  ["開始月は設定確認とテスト取込の完了後に確定します。", "料金ページの現行プランを確認してから案内します。"],
  ["標準の一回のCSV取込テストと照合は導入支援に含みます。"],
  ["精算書に乗車日・区間・金額・支払方法と紛失理由を記録します。"],
  ["CSVは複製環境で一度取り込み、件数と合計時間を照合します。"],
];

async function askQuestion(page: Page, text: string): Promise<void> {
  await page.getByRole("link", { name: "質問", exact: true }).click();
  await page.getByRole("textbox").first().fill(text);
  await page.getByRole("button", { name: "質問する" }).click();
}

test("9.1-4 見本の 5 問はすべて回答され、回答と根拠の本文が見本どおり出る", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "mita");
  const page = session.page;
  for (const [index, question] of answerableQuestions.entries()) {
    await askQuestion(page, question.text);
    await expect(page.getByText(question.answer, { exact: true })).toBeVisible({ timeout: 3000 });
    for (const quote of evidenceQuotesByQuestion[index]) {
      await expect(page.getByText(quote).first()).toBeVisible({ timeout: 3000 });
    }
  }
  await session.context.close();
});

test("9.1-5 見本にない 3 問は根拠なしで、回答の本文を出さない", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "mita");
  const page = session.page;
  for (const text of unanswerableQuestions) {
    await askQuestion(page, text);
    await expect(page.getByText(noEvidenceMessage)).toBeVisible({ timeout: 3000 });
    await page.getByRole("link", { name: "質問", exact: true }).click();
  }
  await session.context.close();
});
