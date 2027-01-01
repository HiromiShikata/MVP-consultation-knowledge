import { mkdirSync } from "node:fs";
import { createHmac } from "node:crypto";
import { join } from "node:path";
import { type APIRequestContext, expect, type Page } from "@playwright/test";

type ScreenshotViewport = { label: "pc" | "sp"; width: number; height: number };

const viewports: readonly ScreenshotViewport[] = [
	{ label: "pc", width: 1440, height: 900 },
	{ label: "sp", width: 390, height: 844 },
];

const screenshotDirectory =
	process.env.E2E_SCREENSHOT_DIR ?? join("test-results", "e2e-screenshots");

const fakeExternalURL = `http://127.0.0.1:${process.env.E2E_FAKE_EXTERNAL_PORT ?? "18812"}`;

export const capture = async (page: Page, screenName: string) => {
	mkdirSync(screenshotDirectory, { recursive: true });
	for (const viewport of viewports) {
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		await page.waitForLoadState("networkidle");
		await page.screenshot({
			path: join(screenshotDirectory, `${screenName}-${viewport.label}.png`),
			fullPage: true,
		});
	}
	await page.setViewportSize({ width: 1440, height: 900 });
};

type FakeMail = { to: string; subject: string; text: string };

export const latestVerificationCode = async (email: string): Promise<string> => {
	const response = await fetch(`${fakeExternalURL}/__mails`);
	const mails = (await response.json()) as FakeMail[];
	const mail = mails.filter((item) => item.to === email).at(-1);
	expect(mail, `a verification mail was sent to ${email}`).toBeDefined();
	const code = /確認コードは (\d{6}) です/.exec(mail?.text ?? "")?.[1];
	expect(code, "the mail carries a six digit code").toBeDefined();
	return code ?? "";
};

export const uniqueSignUpAccount = () => {
	const stamp = Date.now().toString(36);
	return {
		companyName: `架空商事${stamp}株式会社`,
		slug: `e2e-${stamp}`,
		name: "架空 太郎",
		email: `owner-${stamp}@e2e-paid.example`,
		password: `e2e-password-${stamp}`,
	};
};

export const stripeWebhookSecret = "whsec_e2e_placeholder";
export const stripeProductKey = "consultation-knowledge";

type FakeCheckoutSession = {
	id: string;
	tenantId: string;
	customerId: string;
	subscriptionId: string;
};

export const fakeCheckoutSessionOf = async (
	checkoutSessionId: string,
): Promise<FakeCheckoutSession> => {
	const response = await fetch(
		`${fakeExternalURL}/v1/checkout/sessions/${checkoutSessionId}`,
	);
	expect(response.ok, "the fake checkout session exists").toBe(true);
	return (await response.json()) as FakeCheckoutSession;
};

export const checkoutCompletedEvent = (input: {
	eventId: string;
	session: FakeCheckoutSession;
	nowSeconds: number;
}) => ({
	id: input.eventId,
	object: "event",
	type: "checkout.session.completed",
	created: input.nowSeconds,
	data: {
		object: {
			id: input.session.id,
			object: "checkout.session",
			customer: input.session.customerId,
			subscription: input.session.subscriptionId,
			metadata: {
				product: stripeProductKey,
				tenant_id: input.session.tenantId,
			},
		},
	},
});

export const signedStripeWebhook = (
	event: Record<string, unknown>,
	nowSeconds: number,
) => {
	const body = JSON.stringify(event);
	const signature = createHmac("sha256", stripeWebhookSecret)
		.update(`${nowSeconds}.${body}`)
		.digest("hex");
	return {
		data: body,
		headers: {
			"content-type": "application/json",
			"stripe-signature": `t=${nowSeconds},v1=${signature}`,
		},
	};
};

export const stripeInvoiceEvent = (input: {
	eventId: string;
	type: "invoice.paid" | "invoice.payment_failed";
	invoiceId: string;
	subscriptionId: string;
	tenantId: string;
	amountDueYen: number;
	periodStartSeconds: number;
	periodEndSeconds: number;
	createdSeconds: number;
}) => ({
	id: input.eventId,
	object: "event",
	type: input.type,
	created: input.createdSeconds,
	data: {
		object: {
			id: input.invoiceId,
			object: "invoice",
			amount_due: input.amountDueYen,
			lines: {
				data: [
					{
						period: {
							start: input.periodStartSeconds,
							end: input.periodEndSeconds,
						},
					},
				],
			},
			parent: {
				type: "subscription_details",
				subscription_details: {
					subscription: input.subscriptionId,
					metadata: { product: stripeProductKey, tenant_id: input.tenantId },
				},
			},
		},
	},
});

export const stripeSubscriptionDeletedEvent = (input: {
	eventId: string;
	subscriptionId: string;
	tenantId: string;
	currentPeriodEndSeconds: number;
	createdSeconds: number;
}) => ({
	id: input.eventId,
	object: "event",
	type: "customer.subscription.deleted",
	created: input.createdSeconds,
	data: {
		object: {
			id: input.subscriptionId,
			object: "subscription",
			metadata: { product: stripeProductKey, tenant_id: input.tenantId },
			items: { data: [{ current_period_end: input.currentPeriodEndSeconds }] },
		},
	},
});

export const postStripeEvent = async (
	request: APIRequestContext,
	event: Record<string, unknown>,
) => {
	const response = await request.post(
		"/api/stripe/webhook",
		signedStripeWebhook(event, Math.floor(Date.now() / 1000)),
	);
	expect(response.status(), "the webhook is accepted").toBe(200);
};
