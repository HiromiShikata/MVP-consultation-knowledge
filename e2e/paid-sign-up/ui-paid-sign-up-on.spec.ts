import { expect, test } from "@playwright/test";
import {
	capture,
	checkoutCompletedEvent,
	fakeCheckoutSessionOf,
	latestVerificationCode,
	signedStripeWebhook,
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

	await page.getByLabel("各文書に同意します").check();
	await expect(
		page.getByRole("button", { name: "Stripe で支払う" }),
	).toBeEnabled();
	await capture(page, "sign-up-confirm-consented-on");

	await page.getByRole("button", { name: "Stripe で支払う" }).click();
	await page.waitForURL(/\/checkout\/cs_e2e_\d+$/);
	const checkoutSessionId = /cs_e2e_\d+$/.exec(page.url())?.[0] ?? "";

	const productPage = await page.context().newPage();
	await productPage.goto("/login");
	await productPage.getByLabel("メールアドレス", { exact: true }).fill(account.email);
	await productPage.getByLabel("パスワード", { exact: true }).fill(account.password);
	await productPage.getByRole("button", { name: "ログイン", exact: true }).click();
	await expect(productPage).toHaveURL(/\/home$/);
	const blockedResponse = await productPage.request.get("/api/consultations");
	expect(blockedResponse.status()).toBe(403);
	await productPage.goto(`/t/${account.slug}/consultations`);
	await expect(
		productPage.getByRole("heading", { name: "お支払いを確認できません" }),
	).toBeVisible();
	await capture(productPage, "consultations-blocked-before-payment-on");
	await productPage.close();

	await page.getByRole("button", { name: "支払う" }).click();
	await expect(page).toHaveURL(
		new RegExp(`/t/${account.slug}/settings/billing\\?checkout=success$`),
	);
	const session = await fakeCheckoutSessionOf(checkoutSessionId);
	const nowSeconds = Math.floor(Date.now() / 1000);
	const webhook = signedStripeWebhook(
		checkoutCompletedEvent({
			eventId: `evt_${account.slug}_checkout`,
			session,
			nowSeconds,
		}),
		nowSeconds,
	);
	const delivered = await page.request.post("/api/stripe/webhook", webhook);
	expect(delivered.status()).toBe(200);

	await page.goto(`/t/${account.slug}/consultations`);
	await expect(page.getByRole("heading", { name: "相談一覧" })).toBeVisible();
	await expect(page.getByText("相談はまだありません")).toBeVisible();
	await capture(page, "consultations-on");
});
