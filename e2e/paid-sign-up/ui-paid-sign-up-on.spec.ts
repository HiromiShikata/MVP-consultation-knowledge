import { expect, test } from "@playwright/test";
import {
	capture,
	latestVerificationCode,
	uniqueSignUpAccount,
} from "./support";

test("with paid sign-up on, a company reaches the final confirmation after verifying its mail", async ({
	page,
}) => {
	const account = uniqueSignUpAccount();

	await page.goto("/login");
	await expect(
		page.getByRole("link", { name: "新しく申し込む" }),
	).toBeVisible();
	await capture(page, "login-on");

	await page.getByRole("link", { name: "新しく申し込む" }).click();
	await expect(page.getByRole("heading", { name: "料金" })).toBeVisible();
	await capture(page, "pricing-on");

	await page.getByRole("link", { name: "申込む" }).click();
	await expect(page.getByLabel("会社名", { exact: true })).toBeVisible();
	await capture(page, "sign-up-on");

	await page.getByLabel("会社名", { exact: true }).fill(account.companyName);
	await page.getByLabel("URL", { exact: true }).fill(account.slug);
	await page.getByLabel("お名前", { exact: true }).fill(account.name);
	await page.getByLabel("メールアドレス", { exact: true }).fill(account.email);
	await page.getByLabel("パスワード", { exact: true }).fill(account.password);
	await page.getByRole("button", { name: "確認メールを送信" }).click();

	await expect(page.getByLabel("確認コード", { exact: true })).toBeVisible();
	await capture(page, "verify-email-on");

	await page
		.getByLabel("確認コード", { exact: true })
		.fill(await latestVerificationCode(account.email));
	await page.getByRole("button", { name: "確認する" }).click();

	await expect(page).toHaveURL(/\/sign-up\/confirm$/);
	await expect(page.getByRole("heading", { name: "申込みの最終確認" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Stripe で支払う" }),
	).toBeDisabled();
	await capture(page, "sign-up-confirm-on");
});
