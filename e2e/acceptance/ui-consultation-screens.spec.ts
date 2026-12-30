import { expect, test } from "@playwright/test";
import {
  noPermissionMessage,
  openConsultationFromList,
  registerConsultationOnScreen,
  sampleConsultationRows,
  signInThroughLoginScreen,
} from "./ui-support";

test("9.2-39 9.1-18 同意がそろうまで記録を始めるボタンは押せない", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "aoki");
  const page = session.page;
  const participants = ["同意 テスト 一人目", "同意 テスト 二人目"] as const;
  await registerConsultationOnScreen(page, {
    title: "同意待ちの相談",
    assignee: "青木",
    organization: "本社 / 相談部",
    participants,
  });

  await page.getByRole("button", { name: "同意する" }).first().click();
  await expect(page.getByRole("button", { name: /記録を始める/ })).toBeDisabled({ timeout: 3000 });
  await expect(page.getByText("同意 1 / 2")).toBeVisible({ timeout: 3000 });

  await page.getByRole("button", { name: "同意しない" }).last().click();
  await expect(page.getByRole("button", { name: /記録を始める/ })).toBeDisabled({ timeout: 3000 });
  await expect(page.getByText("同意しない方がいるため、記録を始められません")).toBeVisible({ timeout: 3000 });
  await session.context.close();
});

test("9.1-13 記録の権限だけの利用者には、相談の本文と注記を出さない", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "aoki");
  const page = session.page;
  await openConsultationFromList(page, sampleConsultationRows[0].title, "確認済み");

  await expect(page.getByText("■■様のご担当者との相談は、ご参加の人数をまず確認させてください。")).toBeVisible({
    timeout: 3000,
  });
  await expect(page.getByText("北川")).toHaveCount(0);
  await expect(page.getByText("一部の部材は時期によって入荷が限られます。代替品を先に示しておくと、直前の変更でもご家族が慌てません。")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "確認済みにする" })).toHaveCount(0);
  await session.context.close();
});

test("9.1-14 閲覧のみの利用者は相談の画面を見られず、記録の操作も出ない", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "mita");
  const page = session.page;
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page.getByText(noPermissionMessage)).toBeVisible({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "相談を登録" })).toHaveCount(0);

  await page.getByRole("link", { name: "質問", exact: true }).click();
  await expect(page.getByRole("button", { name: "質問する" })).toBeVisible({ timeout: 3000 });
  await session.context.close();
});

test("9.1-36 相談一覧の失敗の状態は再試行を出す", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "aoki");
  const page = session.page;
  await page.route(/\/api\/consultations(\?|$)/, (route) => route.abort());
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page.getByRole("button", { name: "再試行" })).toBeVisible({ timeout: 3000 });
  await page.unroute(/\/api\/consultations(\?|$)/);
  await session.context.close();
});

test("9.1-37 相談一覧の tab と検索語は URL に残り、再読み込みで同じ表示になる", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "nishimura");
  const page = session.page;
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page.getByText("確認済み", { exact: true }).first().click();
  await page.getByRole("searchbox").fill("勤怠導入");
  await expect(page).toHaveURL(/tab=confirmed/, { timeout: 3000 });
  await expect(page).toHaveURL(/q=%E5%8B%A4%E6%80%A0%E5%B0%8E%E5%85%A5|q=勤怠導入/, { timeout: 3000 });

  const listedUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(listedUrl, { timeout: 3000 });
  await expect(page.getByRole("row").filter({ hasText: "確認待ち" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "開始時期・勤怠データ移行・価格相談" }).first()).toBeVisible({ timeout: 3000 });
  await session.context.close();
});

test("9.1-38 相談名と組織と担当は見本どおり", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "nishimura");
  const page = session.page;
  await page.getByRole("link", { name: "相談", exact: true }).click();
  for (const sample of sampleConsultationRows) {
    const row = page.getByRole("row").filter({ hasText: sample.title }).first();
    await expect(row).toContainText(sample.assignee, { timeout: 3000 });
    await expect(row).toContainText(sample.organization);
  }
  await session.context.close();
});

test("9.1-10 相談一覧のすべての件数は tab と検索語に影響されない", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "nishimura");
  const page = session.page;
  await page.getByRole("link", { name: "相談", exact: true }).click();

  const readAllCount = async (): Promise<number> => {
    const text = await page.getByText(/すべて\s*\d+/).first().innerText();
    return Number(text.match(/(\d+)/)?.[1]);
  };

  const allBefore = await readAllCount();
  expect(allBefore).toBeGreaterThan(0);
  await page.getByText("確認待ち", { exact: true }).first().click();
  await page.getByRole("searchbox").fill("勤怠導入");
  await expect(page).toHaveURL(/q=/, { timeout: 3000 });
  expect(await readAllCount()).toBe(allBefore);
  await session.context.close();
});
