import { expect, test } from "@playwright/test";
import { signInThroughLoginScreen } from "./ui-support";

test("9.1-7 子組織に共有の資料は相談部の利用者に見え、共有でない資料は見えない", async ({ browser }) => {
  const session = await signInThroughLoginScreen(browser, "aoki");
  const page = session.page;
  await page.getByRole("link", { name: "資料", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "勤怠クラウド料金案内" })).toHaveCount(1, {
    timeout: 3000,
  });
  await expect(page.getByRole("row").filter({ hasText: "CSV取り込み手順" })).toHaveCount(0);
  await session.context.close();
});
