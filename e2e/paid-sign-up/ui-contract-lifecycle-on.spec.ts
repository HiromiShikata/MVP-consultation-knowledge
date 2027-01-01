import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
	capture,
	checkoutCompletedEvent,
	fakeCheckoutSessionOf,
	latestVerificationCode,
	postStripeEvent,
	stripeInvoiceEvent,
	stripeSubscriptionDeletedEvent,
	uniqueSignUpAccount,
} from "./support";

const thirtyDaysSeconds = 30 * 24 * 60 * 60;

test("a paid contract stops on payment failure, resumes on payment, and after a cancellation ends with data export only", async ({
	page,
}) => {
	const account = uniqueSignUpAccount();
	const base = Math.floor(Date.now() / 1000);

	const termsResponse = await page.request.get("/api/terms/current");
	expect(termsResponse.ok()).toBe(true);
	const terms = (await termsResponse.json()) as { versions: { id: string }[] };
	const planResponse = await page.request.get("/api/plan");
	expect(planResponse.ok()).toBe(true);
	const { plan } = (await planResponse.json()) as { plan: { id: string } };

	expect(
		(
			await page.request.post("/api/sign-up/email", {
				data: { email: account.email },
			})
		).ok(),
	).toBe(true);
	const verified = await page.request.post("/api/sign-up/email/verify", {
		data: {
			email: account.email,
			code: await latestVerificationCode(account.email),
		},
	});
	expect(verified.ok()).toBe(true);
	const { userEmailVerificationId } = (await verified.json()) as {
		userEmailVerificationId: string;
	};
	const tenant = await page.request.post("/api/sign-up/tenant", {
		data: {
			userEmailVerificationId,
			email: account.email,
			companyName: account.companyName,
			slug: account.slug,
			name: account.name,
			password: account.password,
			agreedTermsDocumentVersionIds: terms.versions.map((version) => version.id),
		},
	});
	expect(tenant.ok()).toBe(true);

	const checkoutResponse = await page.request.post("/api/billing/checkout", {
		data: { planId: plan.id },
	});
	expect(checkoutResponse.ok()).toBe(true);
	const { url: checkoutUrl } = (await checkoutResponse.json()) as {
		url: string;
	};
	await page.goto(checkoutUrl);
	const checkoutSessionId = /cs_e2e_\d+$/.exec(checkoutUrl)?.[0] ?? "";
	await page.getByRole("button", { name: "支払う" }).click();
	await expect(page).toHaveURL(
		new RegExp(`/t/${account.slug}/settings/billing\\?checkout=success$`),
	);

	const session = await fakeCheckoutSessionOf(checkoutSessionId);
	await postStripeEvent(
		page.request,
		checkoutCompletedEvent({
			eventId: `evt_${account.slug}_checkout`,
			session,
			nowSeconds: base,
		}),
	);
	const invoiceBase = {
		tenantId: session.tenantId,
		subscriptionId: session.subscriptionId,
		amountDueYen: 1100,
		periodStartSeconds: base,
		periodEndSeconds: base + thirtyDaysSeconds,
	};
	await postStripeEvent(
		page.request,
		stripeInvoiceEvent({
			...invoiceBase,
			eventId: `evt_${account.slug}_invoice_paid_1`,
			type: "invoice.paid",
			invoiceId: `in_${account.slug}_1`,
			createdSeconds: base + 1,
		}),
	);
	await page.goto(`/t/${account.slug}/consultations`);
	await expect(page.getByRole("heading", { name: "相談一覧" })).toBeVisible();

	await postStripeEvent(
		page.request,
		stripeInvoiceEvent({
			...invoiceBase,
			eventId: `evt_${account.slug}_invoice_failed_2`,
			type: "invoice.payment_failed",
			invoiceId: `in_${account.slug}_2`,
			createdSeconds: base + 2,
		}),
	);
	await page.goto(`/t/${account.slug}/consultations`);
	await expect(
		page.getByRole("heading", { name: "契約が有効ではありません" }),
	).toBeVisible();
	await capture(page, "payment-failed-stop-on");
	expect((await page.request.get("/api/consultations")).status()).toBe(403);

	await postStripeEvent(
		page.request,
		stripeInvoiceEvent({
			...invoiceBase,
			eventId: `evt_${account.slug}_invoice_paid_3`,
			type: "invoice.paid",
			invoiceId: `in_${account.slug}_3`,
			createdSeconds: base + 3,
		}),
	);
	await page.goto(`/t/${account.slug}/consultations`);
	await expect(page.getByRole("heading", { name: "相談一覧" })).toBeVisible();

	await page.goto(`/t/${account.slug}/settings/billing`);
	await page.getByRole("button", { name: "解約する" }).click();
	await page.getByRole("button", { name: "解約を確定" }).click();
	await expect(page.getByText("期間末で終了予定")).toBeVisible();
	await expect(page.getByText("利用終了日")).toBeVisible();
	await capture(page, "billing-cancel-scheduled-on");

	await page.getByRole("button", { name: "解約を取り消す" }).click();
	await expect(page.getByText("期間末で終了予定")).toHaveCount(0);
	await capture(page, "billing-cancel-withdrawn-on");

	await page.getByRole("button", { name: "解約する" }).click();
	await page.getByRole("button", { name: "解約を確定" }).click();
	await expect(page.getByText("期間末で終了予定")).toBeVisible();

	await postStripeEvent(
		page.request,
		stripeSubscriptionDeletedEvent({
			eventId: `evt_${account.slug}_subscription_deleted_4`,
			subscriptionId: session.subscriptionId,
			tenantId: session.tenantId,
			currentPeriodEndSeconds: base + thirtyDaysSeconds,
			createdSeconds: base + 4,
		}),
	);
	await page.goto(`/t/${account.slug}/consultations`);
	await expect(
		page.getByRole("heading", { name: "契約が有効ではありません" }),
	).toBeVisible();
	await capture(page, "contract-ended-stop-on");
	expect((await page.request.get("/api/consultations")).status()).toBe(403);

	await page.goto(`/t/${account.slug}/settings/data-export`);
	await page.getByRole("button", { name: "エクスポートを作成" }).click();
	await expect(page.getByRole("cell", { name: "完了" })).toBeVisible();
	await capture(page, "data-export-ended-on");
	const downloadPromise = page.waitForEvent("download");
	await page.getByRole("link", { name: "ダウンロード" }).click();
	const download = await downloadPromise;
	const exported = JSON.parse(
		readFileSync((await download.path()) ?? "", "utf8"),
	) as { tenantId: string };
	expect(exported.tenantId).toBe(session.tenantId);
});
