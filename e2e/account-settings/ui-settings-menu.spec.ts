import { expect, test } from "@playwright/test";
import { capture } from "../paid-sign-up/support";
import { seededPassword, signIn, tenantSlug } from "./support";

const ownerEmail = "owner@example.com";
const viewerEmail = "ishii@example.com";

const paidTabs = [
	{ label: "契約と支払い", path: "billing" },
	{ label: "データの書き出し", path: "data-export" },
	{ label: "SSO", path: "sso" },
	{ label: "利用状況", path: "usage" },
	{ label: "セキュリティ", path: "security" },
] as const;

const settingsTabs = (page: import("@playwright/test").Page) =>
	page.getByRole("navigation", { name: "設定の項目" });

test("the owner reaches the paid settings screens from the menu, by URL, and after a reload", async ({
	page,
}) => {
	await signIn(page, ownerEmail, seededPassword);

	await page.getByRole("link", { name: "設定", exact: true }).first().click();
	await expect(page).toHaveURL(new RegExp(`/t/${tenantSlug}/settings/`));
	for (const tab of paidTabs) {
		await expect(
			settingsTabs(page).getByRole("link", { name: tab.label, exact: true }),
		).toBeVisible();
	}

	await settingsTabs(page)
		.getByRole("link", { name: "契約と支払い", exact: true })
		.click();
	await expect(page).toHaveURL(new RegExp(`/settings/billing$`));
	await expect(
		settingsTabs(page).getByRole("link", { name: "契約と支払い", exact: true }),
	).toHaveAttribute("aria-current", "page");
	await capture(page, "settings-billing-from-menu");

	for (const tab of paidTabs) {
		await page.goto(`/t/${tenantSlug}/settings/${tab.path}`);
		await expect(page).toHaveURL(new RegExp(`/settings/${tab.path}$`));
		await expect(page.getByText("ページが見つかりません")).toHaveCount(0);
		await expect(
			settingsTabs(page).getByRole("link", { name: tab.label, exact: true }),
		).toHaveAttribute("aria-current", "page");
		await page.reload();
		await expect(page).toHaveURL(new RegExp(`/settings/${tab.path}$`));
		await expect(
			settingsTabs(page).getByRole("link", { name: tab.label, exact: true }),
		).toHaveAttribute("aria-current", "page");
	}
	await capture(page, "settings-security-by-url");
});

test("a member without contract permission does not see the billing or export tabs and gets 403 from the billing API", async ({
	page,
}) => {
	await signIn(page, viewerEmail, seededPassword);

	await page.goto(`/t/${tenantSlug}/settings/general`);
	const tabs = settingsTabs(page);
	await expect(tabs.getByRole("link", { name: "契約と支払い", exact: true })).toHaveCount(0);
	await expect(tabs.getByRole("link", { name: "データの書き出し", exact: true })).toHaveCount(0);

	const billing = await page.request.get("/api/billing");
	expect(billing.status()).toBe(403);
	await capture(page, "settings-viewer-no-billing");
});
