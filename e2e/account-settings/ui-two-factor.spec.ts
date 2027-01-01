import { expect, test } from "@playwright/test";
import { capture } from "../paid-sign-up/support";
import { seededPassword, tenantSlug, totpCode } from "./support";

const email = "ishii@example.com";

const waitForNextTotpStep = async (secret: string, previous: string) => {
	for (let attempt = 0; attempt < 40; attempt += 1) {
		const current = totpCode(secret);
		if (current !== previous) return current;
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	throw new Error("the TOTP step did not change in time");
};

test("a member enables two-factor authentication, gets backup codes, and signs in with the code", async ({
	page,
	browser,
}) => {
	await page.goto("/login");
	await page.getByLabel("メールアドレス", { exact: true }).fill(email);
	await page.getByLabel("パスワード", { exact: true }).fill(seededPassword);
	await page.getByRole("button", { name: "ログイン", exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/home$`));

	await page.goto(`/t/${tenantSlug}/settings/security`);
	await expect(page.getByText("二要素認証の設定").first()).toBeVisible();
	const secret = (await page.locator("code").first().textContent()) ?? "";
	expect(secret.length).toBeGreaterThan(0);
	await capture(page, "two-factor-setup");

	const setupCode = totpCode(secret);
	await page.getByLabel("認証コード", { exact: true }).fill(setupCode);
	await page.getByRole("button", { name: "有効にする", exact: true }).click();
	await expect(page.locator(".backup-code-list code").first()).toBeVisible();
	const backupCodes = await page.locator(".backup-code-list code").allTextContents();
	expect(backupCodes.length).toBeGreaterThan(0);
	await capture(page, "two-factor-backup-codes");

	const member = await browser.newContext({
		baseURL: test.info().project.use.baseURL,
	});
	const login = await member.newPage();
	await login.goto("/login");
	await login.getByLabel("メールアドレス", { exact: true }).fill(email);
	await login.getByLabel("パスワード", { exact: true }).fill(seededPassword);
	await login.getByRole("button", { name: "ログイン", exact: true }).click();
	await expect(login.getByLabel("認証コード", { exact: true })).toBeVisible();
	await capture(login, "two-factor-login");

	const wrong = totpCode(secret) === "000000" ? "111111" : "000000";
	await login.getByLabel("認証コード", { exact: true }).fill(wrong);
	await login.getByRole("button", { name: "確認してログイン", exact: true }).click();
	await expect(
		login.getByText("認証コードが正しくないか、期限が切れています"),
	).toBeVisible();
	await capture(login, "two-factor-wrong-code");

	const next = await waitForNextTotpStep(secret, setupCode);
	await login.getByLabel("認証コード", { exact: true }).fill(next);
	await login.getByRole("button", { name: "確認してログイン", exact: true }).click();
	await expect(login).toHaveURL(new RegExp(`/t/${tenantSlug}/home$`));
	await member.close();

	await page.goto(`/t/${tenantSlug}/settings/security`);
	await expect(page.getByText("有効", { exact: true }).first()).toBeVisible();
	const disableCode = await waitForNextTotpStep(secret, next);
	await page.getByLabel("パスワード", { exact: true }).fill(seededPassword);
	await page.getByLabel("認証コード", { exact: true }).fill(disableCode);
	await page.getByRole("button", { name: "二要素認証を解除", exact: true }).click();
	await expect(page.getByText("無効", { exact: true }).first()).toBeVisible();
});
