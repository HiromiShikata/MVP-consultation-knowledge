import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PaidPlan } from "../../config/paidSignUpConfig";
import { STRIPE_PRODUCT_KEY } from "../../../domain/entity/TenantStripeEvent";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import type {
	OpenIdConnectGateway,
	SecretCipher,
} from "../../../domain/usecase/adapter-interface/identityPorts";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
import { TermsCurrentVersionsFind } from "../../../domain/usecase/TermsCurrentVersionsFind";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import { D1OperatorErrorStateRepository } from "../../repository/d1/D1OperatorErrorStateRepository";
import { D1OrganizationRepository } from "../../repository/d1/D1OrganizationRepository";
import { D1RoleRepository } from "../../repository/d1/D1RoleRepository";
import { D1SessionRepository } from "../../repository/d1/D1SessionRepository";
import { D1TenantAuditLogRepository } from "../../repository/d1/D1TenantAuditLogRepository";
import { D1TenantCheckoutSessionRepository } from "../../repository/d1/D1TenantCheckoutSessionRepository";
import { D1TenantContractRepository } from "../../repository/d1/D1TenantContractRepository";
import { D1TenantDataExportRepository } from "../../repository/d1/D1TenantDataExportRepository";
import { D1TenantDataRepository } from "../../repository/d1/D1TenantDataRepository";
import { D1TenantIdentityProviderRepository } from "../../repository/d1/D1TenantIdentityProviderRepository";
import { D1TenantMonthlyUsageRepository } from "../../repository/d1/D1TenantMonthlyUsageRepository";
import { D1TenantPaymentRepository } from "../../repository/d1/D1TenantPaymentRepository";
import { D1TenantRepository } from "../../repository/d1/D1TenantRepository";
import { D1TenantSignOnRequestRepository } from "../../repository/d1/D1TenantSignOnRequestRepository";
import { D1TenantSignUpWriter } from "../../repository/d1/D1TenantSignUpWriter";
import { D1TenantStripeEventRepository } from "../../repository/d1/D1TenantStripeEventRepository";
import { D1TermsDocumentVersionRepository } from "../../repository/d1/D1TermsDocumentVersionRepository";
import { D1UsedSamlAssertionRepository } from "../../repository/d1/D1UsedSamlAssertionRepository";
import { D1AttemptLimitRepository } from "../../repository/d1/D1AttemptLimitRepository";
import { D1UserEmailVerificationRepository } from "../../repository/d1/D1UserEmailVerificationRepository";
import { D1UserRepository } from "../../repository/d1/D1UserRepository";
import { D1UserRoleGrantRepository } from "../../repository/d1/D1UserRoleGrantRepository";
import { D1UserTermsDocumentVersionRepository } from "../../repository/d1/D1UserTermsDocumentVersionRepository";
import { InMemoryReferenceDocumentRepository } from "../../../domain/usecase/referenceDocumentTestDoubles";
import { InMemoryInvitationRepository } from "../../../domain/usecase/testing/inMemoryRepositories";
import { FixtureConsultationAi } from "../../ai/FixtureConsultationAi";
import { createKnowledgeApp, type AppDeps } from "./createKnowledgeApp";
import type { KnowledgeExtraDeps } from "./featureDeps";

const WEBHOOK_SECRET = "whsec_flow_test";
const START_ISO = "2027-01-01T00:00:00.000Z";
const SIGN_UP_CODE = "123456";
const TENANT_ID = "tenant-flow";
const OWNER_EMAIL = "owner@example.com";
const OWNER_PASSWORD = "correct-horse-1";

const standardPlan: PaidPlan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	monthlyRecordingMinutes: 600,
	monthlyQuestionCount: 300,
	billingPeriod: "monthly",
	stripePriceId: "price_flow_test",
	stripeTaxRateId: "txr_flow_test",
};

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return createNodeSqliteDatabase(database);
};

type CheckoutCall = Parameters<StripeGateway["createCheckoutSession"]>[0];

describe("paid SaaS flow", () => {
	it("takes a tenant from sign-up through payment, failure, cancellation and period end", async () => {
		const db = createDatabase();
		let nowMs = Date.parse(START_ISO);
		const clock = { nowIso: () => new Date(nowMs).toISOString() };
		const advanceSeconds = (seconds: number) => {
			nowMs += seconds * 1000;
		};
		let counter = 0;
		const newId = () => `id-${++counter}`;
		const mails: { to: string; subject: string; text: string }[] = [];
		const mailSender: MailSender = {
			send: async (message) => {
				mails.push(message);
			},
		};
		const checkoutCalls: CheckoutCall[] = [];
		const cancelCalls: boolean[] = [];
		const stripe: StripeGateway = {
			createCheckoutSession: async (input) => {
				checkoutCalls.push(input);
				return {
					id: `cs_flow_${checkoutCalls.length}`,
					url: `https://checkout.example.test/cs_flow_${checkoutCalls.length}`,
				};
			},
			retrieveCheckoutSession: async (id) => ({
				id,
				status: "open",
				url: null,
			}),
			setSubscriptionCancelAtPeriodEnd: async (input) => {
				cancelCalls.push(input.cancelAtPeriodEnd);
			},
			cancelSubscription: async () => {},
			createPortalSession: async () => ({
				url: "https://portal.example.test/session",
			}),
		};
		const users = new D1UserRepository(db);
		const tenants = new D1TenantRepository(db);
		const contracts = new D1TenantContractRepository(db);
		const termsDocumentVersions = new D1TermsDocumentVersionRepository(db);
		const extra: KnowledgeExtraDeps = {
			contracts,
			monthlyUsages: new D1TenantMonthlyUsageRepository(db),
			plans: [standardPlan],
			hashCode: async (value) => `hashcode:${value}`,
			attemptLimits: new D1AttemptLimitRepository(db),
			identity: {
				identityProviders: new D1TenantIdentityProviderRepository(db),
				signOnRequests: new D1TenantSignOnRequestRepository(db),
				usedSamlAssertions: new D1UsedSamlAssertionRepository(db),
				secretCipher: {} as SecretCipher,
				oidcGateway: {} as OpenIdConnectGateway,
				samlGateway: {} as SamlGateway,
				randomToken: () => "random-token",
				pkceChallenge: async (value) => `pkce:${value}`,
			},
			paidSignUp: {
				signUp: {
					verifications: new D1UserEmailVerificationRepository(db),
					termsDocumentVersions,
					userTermsDocumentVersions: new D1UserTermsDocumentVersionRepository(
						db,
					),
					signUpWriter: new D1TenantSignUpWriter(db),
					mailSender,
					newId,
					newCode: () => SIGN_UP_CODE,
					newTenantId: () => TENANT_ID,
					newUserId: newId,
				},
				billing: {
					payments: new D1TenantPaymentRepository(db),
					stripeEvents: new D1TenantStripeEventRepository(db),
					checkouts: new D1TenantCheckoutSessionRepository(db),
					stripe,
					webhookSecret: WEBHOOK_SECRET,
					newId,
					appBaseUrl: "https://app.example.test",
				},
			},
			audit: {
				auditLogs: new D1TenantAuditLogRepository(db),
				dataExports: new D1TenantDataExportRepository(db),
				tenantData: new D1TenantDataRepository(db),
				objectStorage: {} as ObjectStorage,
				newId,
			},
			operatorErrors: {
				states: new D1OperatorErrorStateRepository(db),
				mailSender,
				operatorEmail: "operator@example.test",
			},
		};
		const deps = {
			users,
			sessions: new D1SessionRepository(db),
			invitations: new InMemoryInvitationRepository([]),
			organizations: new D1OrganizationRepository(db),
			roles: new D1RoleRepository(db),
			grants: new D1UserRoleGrantRepository(db),
			tenants,
			auditLogs: new D1TenantAuditLogRepository(db),
			referenceDocuments: new InMemoryReferenceDocumentRepository(),
			ai: new FixtureConsultationAi(),
			consultation: {},
			consultationRepositories: {},
			clock,
			newSessionToken: () => `session-${++counter}`,
			newInvitationToken: () => "invitation-token",
			hashToken: async (value: string) => `hash:${value}`,
			hashPassword: async (value: string) => `password:${value}`,
			verifyPassword: async (value: string, hashed: string) =>
				hashed === `password:${value}`,
		} as unknown as AppDeps;
		const app = createKnowledgeApp(deps, extra);

		const postJson = (path: string, body: unknown, cookie?: string) =>
			app.request(path, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(body),
			});
		const getWith = (path: string, cookie: string) =>
			app.request(path, { headers: { cookie } });

		// 1. Sign-up: the confirmation code is mailed and must be verified.
		const requested = await postJson("/api/sign-up/email", {
			email: OWNER_EMAIL,
		});
		expect(requested.status).toBe(200);
		expect(mails.map((mail) => mail.to)).toEqual([OWNER_EMAIL]);
		const verified = await postJson("/api/sign-up/email/verify", {
			email: OWNER_EMAIL,
			code: SIGN_UP_CODE,
		});
		expect(verified.status).toBe(200);
		const { userEmailVerificationId } = (await verified.json()) as {
			userEmailVerificationId: string;
		};
		const wrongCode = await postJson("/api/sign-up/email/verify", {
			email: OWNER_EMAIL,
			code: "000000",
		});
		expect(wrongCode.status).toBe(422);

		// 2. Terms agreement and tenant creation.
		const currentTerms = await TermsCurrentVersionsFind(
			termsDocumentVersions,
			clock.nowIso(),
		);
		if (currentTerms === null) throw new Error("current terms not seeded");
		advanceSeconds(60);
		const created = await postJson("/api/sign-up/tenant", {
			userEmailVerificationId,
			email: OWNER_EMAIL,
			companyName: "フロー株式会社",
			slug: "flow-company",
			name: "Owner Example",
			password: OWNER_PASSWORD,
			agreedTermsDocumentVersionIds: currentTerms.map((version) => version.id),
		});
		expect(created.status).toBe(200);
		const sessionSetCookie = created.headers.get("set-cookie") ?? "";
		const cookie = sessionSetCookie.split(";")[0] ?? "";
		expect(cookie).toMatch(/^knowledge_session=/);
		const createdContract = await contracts.findByTenantId(TENANT_ID);
		expect(createdContract?.status).toBe("awaitingPayment");

		// 3. Before payment, product APIs refuse and billing still answers.
		const blocked = await getWith("/api/organizations", cookie);
		expect(blocked.status).toBe(403);
		expect(await blocked.json()).toEqual({
			error: { code: "contractNotActive" },
		});
		const billingBefore = await getWith("/api/billing", cookie);
		expect(billingBefore.status).toBe(200);

		// 4. Checkout, then the Stripe completion event makes the product usable.
		const checkout = await postJson(
			"/api/billing/checkout",
			{ planId: standardPlan.id },
			cookie,
		);
		expect(checkout.status).toBe(200);
		expect(checkoutCalls).toHaveLength(1);
		const [firstCheckout] = checkoutCalls;
		if (firstCheckout === undefined) throw new Error("no checkout session");
		expect(firstCheckout.productKey).toBe(STRIPE_PRODUCT_KEY);
		const metadata = {
			tenant_id: firstCheckout.tenantId,
			product: firstCheckout.productKey,
		};
		const customerId = "cus_flow_1";
		const subscriptionId = "sub_flow_1";
		const periodStart = Math.floor(nowMs / 1000);
		const periodEnd = periodStart + 30 * 24 * 60 * 60;
		const stripeEvent = (
			id: string,
			type: string,
			object: Record<string, unknown>,
		) => ({
			id,
			type,
			created: Math.floor(nowMs / 1000),
			data: { object },
		});
		const invoiceObject = (id: string, amountDue: number) => ({
			id,
			amount_due: amountDue,
			lines: { data: [{ period: { start: periodStart, end: periodEnd } }] },
			parent: {
				type: "subscription_details",
				subscription_details: { subscription: subscriptionId, metadata },
			},
		});
		const sendEvent = (event: object, secret = WEBHOOK_SECRET) => {
			const body = JSON.stringify(event);
			const timestamp = Math.floor(nowMs / 1000).toString();
			const signature = createHmac("sha256", secret)
				.update(`${timestamp}.${body}`)
				.digest("hex");
			return app.request("/api/stripe/webhook", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					"stripe-signature": `t=${timestamp},v1=${signature}`,
				},
				body,
			});
		};

		advanceSeconds(60);
		const forged = await sendEvent(
			stripeEvent("evt_forged", "checkout.session.completed", {
				id: "cs_flow_1",
			}),
			"whsec_wrong",
		);
		expect(forged.status).toBe(400);

		advanceSeconds(60);
		const completed = await sendEvent(
			stripeEvent("evt_checkout_completed", "checkout.session.completed", {
				id: "cs_flow_1",
				customer: customerId,
				subscription: subscriptionId,
				metadata,
			}),
		);
		expect(completed.status).toBe(200);
		const usableAfterPayment = await getWith("/api/organizations", cookie);
		expect(usableAfterPayment.status).toBe(200);

		// 5. A repeated event is applied once: the contract row does not change.
		const afterFirstApply = await contracts.findByTenantId(TENANT_ID);
		const repeated = await sendEvent(
			stripeEvent("evt_checkout_completed", "checkout.session.completed", {
				id: "cs_flow_1",
				customer: customerId,
				subscription: subscriptionId,
				metadata,
			}),
		);
		expect(repeated.status).toBe(200);
		expect(await contracts.findByTenantId(TENANT_ID)).toEqual(afterFirstApply);

		// 6. Payment failure stops product use; payment success resumes it.
		advanceSeconds(60);
		const failed = await sendEvent(
			stripeEvent(
				"evt_invoice_failed",
				"invoice.payment_failed",
				invoiceObject("in_flow_2", 1100),
			),
		);
		expect(failed.status).toBe(200);
		expect((await getWith("/api/organizations", cookie)).status).toBe(403);
		expect((await getWith("/api/billing", cookie)).status).toBe(200);

		advanceSeconds(60);
		const paidAgain = await sendEvent(
			stripeEvent(
				"evt_invoice_paid_again",
				"invoice.paid",
				invoiceObject("in_flow_3", 1100),
			),
		);
		expect(paidAgain.status).toBe(200);
		expect((await getWith("/api/organizations", cookie)).status).toBe(200);

		// 7. The owner declares cancellation; it stops renewal and can be withdrawn.
		advanceSeconds(60);
		const cancelled = await postJson("/api/billing/cancel", {}, cookie);
		expect(cancelled.status).toBe(200);
		expect(cancelCalls).toEqual([true]);
		const withdrawn = await postJson(
			"/api/billing/cancel/withdraw",
			{},
			cookie,
		);
		expect(withdrawn.status).toBe(200);
		expect(cancelCalls).toEqual([true, false]);
		expect((await getWith("/api/organizations", cookie)).status).toBe(200);

		// 8. After the period ends, only billing and data export remain.
		advanceSeconds(60);
		const ended = await sendEvent(
			stripeEvent("evt_subscription_deleted", "customer.subscription.deleted", {
				id: subscriptionId,
				current_period_end: periodEnd,
				metadata,
			}),
		);
		expect(ended.status).toBe(200);
		expect((await getWith("/api/organizations", cookie)).status).toBe(403);
		const exportList = await getWith("/api/tenant/data-exports", cookie);
		expect(exportList.status).toBe(200);
		const endedContract = await contracts.findByTenantId(TENANT_ID);
		expect(endedContract?.status).toBe("ended");
		expect(endedContract?.deletionScheduledAtIso).not.toBeNull();
	});
});
