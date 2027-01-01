import { expect, test } from "@playwright/test";
import { capture } from "../paid-sign-up/support";
import {
	latestMailTo,
	passwordResetPath,
	seededPassword,
	signIn,
	tenantSlug,
} from "./support";

test("a member resets the password from the mail link, and the old password and session stop working", async ({
	page,
	browser,
}, testInfo) => {
	const email = "mita@example.com";
	const newPassword = `e2e-reset-${Date.now().toString(36)}`;

	await signIn(page, email, seededPassword);

	const resetContext = await browser.newContext({
		baseURL: testInfo.project.use.baseURL,
	});
	const reset = await resetContext.newPage();

	await reset.goto("/login");
	await reset.getByRole("link", { name: "パスワードを忘れた方" }).click();
	await expect(reset).toHaveURL(/\/password-reset$/);
	await reset.getByLabel("メールアドレス", { exact: true }).fill(email);
	const requested = reset.waitForResponse(
		(response) =>
			response.url().endsWith("/api/password-reset") &&
			response.request().method() === "POST",
	);
	await reset.getByRole("button", { name: "再設定メールを送信" }).click();
	expect((await requested).status()).toBe(200);
	await capture(reset, "password-reset-request");

	await reset.goto(passwordResetPath(await latestMailTo(email)));
	await expect(reset.getByLabel("メールアドレス", { exact: true })).toHaveValue(
		email,
	);
	await expect(reset.getByLabel("確認コード", { exact: true })).not.toHaveValue(
		"",
	);
	await capture(reset, "password-reset-form");

	await reset.getByLabel("新しいパスワード", { exact: true }).fill(newPassword);
	await reset
		.getByLabel("新しいパスワード（確認）", { exact: true })
		.fill(newPassword);
	await reset.getByRole("button", { name: "パスワードを更新" }).click();
	await expect(reset.getByText("パスワードを更新しました")).toBeVisible();

	await reset.goto("/login");
	await reset.getByLabel("メールアドレス", { exact: true }).fill(email);
	await reset.getByLabel("パスワード", { exact: true }).fill(seededPassword);
	await reset.getByRole("button", { name: "ログイン", exact: true }).click();
	await expect(reset.getByRole("alert")).toBeVisible();
	await expect(reset).toHaveURL(/\/login$/);

	await signIn(reset, email, newPassword);

	await page.goto(`/t/${tenantSlug}/home`);
	await expect(page).toHaveURL(/\/login$/);

	await resetContext.close();
});
