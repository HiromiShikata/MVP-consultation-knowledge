import { expect, test } from "@playwright/test";
import { signIn, seededPassword } from "../account-settings/support";
import { capture } from "./support";

test("with paid sign-up off, the sign-up screens are not found and the login screen has no sign-up link", async ({
	page,
}) => {
	await page.goto("/login");
	await expect(page.getByRole("button", { name: "ログイン" })).toBeVisible();
	await expect(page.getByRole("link", { name: "新しく申し込む" })).toHaveCount(0);
	await capture(page, "login-off");

	await page.goto("/pricing");
	await expect(page.getByText("ページが見つかりません")).toBeVisible();
	await capture(page, "pricing-off");

	await page.goto("/sign-up");
	await expect(page.getByText("ページが見つかりません")).toBeVisible();
	await capture(page, "sign-up-off");

	await page.goto("/password-reset");
	await expect(page.getByText("ページが見つかりません")).toBeVisible();
});

test("with paid sign-up off, the paid settings screens are not found", async ({
	page,
}) => {
	await signIn(page, "owner@example.com", seededPassword);
	const paths = [
		"/t/sample-kintai/settings/sso",
		"/t/sample-kintai/settings/billing",
		"/t/sample-kintai/settings/data-export",
		"/t/sample-kintai/settings/security",
		"/t/sample-kintai/settings/usage",
	];
	for (const path of paths) {
		await page.goto(path);
		await expect(page.getByText("ページが見つかりません")).toBeVisible();
	}
	await capture(page, "not-found-off");
});
