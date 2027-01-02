import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PaidPlan } from "../../config/paidSignUpConfig";
import { DEFAULT_RETENTION_DAYS } from "../../../domain/entity/Tenant";
import { PERMISSION_KEYS } from "../../../domain/entity/Permission";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import type {
	OpenIdConnectGateway,
	SecretCipher,
} from "../../../domain/usecase/adapter-interface/identityPorts";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
import { importSecretKey } from "../../../domain/usecase/secretCipher";
import { InMemoryReferenceDocumentRepository } from "../../../domain/usecase/referenceDocumentTestDoubles";
import { InMemoryInvitationRepository } from "../../../domain/usecase/testing/inMemoryRepositories";
import { FixtureConsultationAi } from "../../ai/FixtureConsultationAi";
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
import { D1UserLoginChallengeRepository } from "../../repository/d1/D1UserLoginChallengeRepository";
import { D1UserPasswordResetRepository } from "../../repository/d1/D1UserPasswordResetRepository";
import { D1UserRepository } from "../../repository/d1/D1UserRepository";
import { D1UserRoleGrantRepository } from "../../repository/d1/D1UserRoleGrantRepository";
import { D1UserTwoFactorAuthenticationRepository } from "../../repository/d1/D1UserTwoFactorAuthenticationRepository";
import { D1AttemptLimitRepository } from "../../repository/d1/D1AttemptLimitRepository";
import { D1UserTwoFactorDisableAttemptRepository } from "../../repository/d1/D1UserTwoFactorDisableAttemptRepository";
import { D1UserEmailVerificationRepository } from "../../repository/d1/D1UserEmailVerificationRepository";
import { D1UserTermsDocumentVersionRepository } from "../../repository/d1/D1UserTermsDocumentVersionRepository";
import { runScheduledWork } from "../worker/runScheduledWork";
import { createKnowledgeApp, type AppDeps } from "./createKnowledgeApp";
import type { KnowledgeExtraDeps } from "./featureDeps";

const START_ISO = "2027-01-01T00:00:00.000Z";
const PASSWORD = "correct-horse-1";
const RESET_CODE = "246810";
const TOTP_SECRET = Uint8Array.from({ length: 20 }, (_, index) => index + 1);
const OWNER_EMAIL = "owner-limit@example.com";
const GHOST_EMAIL = "nobody-limit@example.com";
const IP_A = "203.0.113.10";
const IP_B = "203.0.113.20";
const IP_C = "203.0.113.30";
const IP_D = "203.0.113.40";
const IP_E = "203.0.113.50";

const baseTableNames = new Set(
	readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql") && !file.startsWith("0022_"))
		.flatMap((file) =>
			[
				...readFileSync(
					resolve(process.cwd(), "migrations", file),
					"utf8",
				).matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(\w+)/gi),
			].map((match) => match[1]),
		),
);

const standardPlan: PaidPlan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	monthlyRecordingMinutes: 600,
	monthlyQuestionCount: 300,
	billingPeriod: "monthly",
	stripePriceId: "price_limit_test",
	stripeTaxRateId: "txr_limit_test",
};

const createDatabase = () => {
	const raw = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		raw.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { raw, db: createNodeSqliteDatabase(raw) };
};

const tableNamesOf = (raw: DatabaseSync): string[] =>
	(
		raw
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
			.all() as { name: string }[]
	).map((row) => row.name);

const rowsOf = (raw: DatabaseSync): Record<string, unknown>[] =>
	tableNamesOf(raw).flatMap(
		(name) =>
			raw.prepare(`SELECT * FROM "${name}"`).all() as Record<string, unknown>[],
	);

const rowsContaining = (raw: DatabaseSync, text: string): number =>
	rowsOf(raw).filter((row) =>
		Object.values(row).some(
			(value) => typeof value === "string" && value.includes(text),
		),
	).length;

const rowSnapshotOf = (raw: DatabaseSync): Set<string> =>
	new Set(
		tableNamesOf(raw).flatMap((name) =>
			(
				raw.prepare(`SELECT * FROM "${name}"`).all() as Record<
					string,
					unknown
				>[]
			).map((row) => `${name}:${JSON.stringify(row)}`),
		),
	);

const createFlow = async () => {
	const { raw, db } = createDatabase();
	let nowMs = Date.parse(START_ISO);
	const clock = { nowIso: () => new Date(nowMs).toISOString() };
	let counter = 0;
	let backupCounter = 0;
	const newId = () => `id-${++counter}`;
	const mails: { to: string; subject: string; text: string }[] = [];
	const mailSender: MailSender = {
		send: async (message) => {
			mails.push(message);
		},
	};
	const secretKey = await importSecretKey(
		crypto.getRandomValues(new Uint8Array(32)),
	);
	const extra: KnowledgeExtraDeps = {
		contracts: new D1TenantContractRepository(db),
		monthlyUsages: new D1TenantMonthlyUsageRepository(db),
		plans: [standardPlan],
		hashCode: async (value) => createHash("sha256").update(value).digest("hex"),
		attemptLimits: new D1AttemptLimitRepository(db),
		secretKey,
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
				termsDocumentVersions: new D1TermsDocumentVersionRepository(db),
				userTermsDocumentVersions: new D1UserTermsDocumentVersionRepository(db),
				signUpWriter: new D1TenantSignUpWriter(db),
				mailSender,
				newId,
				newCode: () => RESET_CODE,
				newTenantId: newId,
				newUserId: newId,
			},
			billing: {
				payments: new D1TenantPaymentRepository(db),
				stripeEvents: new D1TenantStripeEventRepository(db),
				checkouts: new D1TenantCheckoutSessionRepository(db),
				stripe: {} as StripeGateway,
				webhookSecret: "whsec_limit_test",
				newId,
				appBaseUrl: "https://app.example.test",
			},
		},
		accountSecurity: {
			sessionRevocations: new D1SessionRepository(db),
			passwordResets: new D1UserPasswordResetRepository(db),
			twoFactors: new D1UserTwoFactorAuthenticationRepository(db),
			challenges: new D1UserLoginChallengeRepository(db),
			mailSender,
			secretKey,
			issuer: "相談ナレッジ",
			verifyPassword: async (value, hashed) => hashed === `password:${value}`,
			hashPassword: async (value) => `password:${value}`,
			newResetCode: () => RESET_CODE,
			appBaseUrl: "https://app.example.test",
			newBackupCode: () => `backup-${++backupCounter}`,
			newTotpSecret: () => TOTP_SECRET,
			twoFactorDisableAttempts: new D1UserTwoFactorDisableAttemptRepository(db),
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
		users: new D1UserRepository(db),
		sessions: new D1SessionRepository(db),
		invitations: new InMemoryInvitationRepository([]),
		organizations: new D1OrganizationRepository(db),
		roles: new D1RoleRepository(db),
		grants: new D1UserRoleGrantRepository(db),
		tenants: new D1TenantRepository(db),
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

	const createApp = (paidSignUpOn: boolean) =>
		createKnowledgeApp(deps, paidSignUpOn ? extra : undefined);

	const signUpTenant = async (input: {
		tenantId: string;
		userId: string;
		email: string;
	}) => {
		await new D1TenantSignUpWriter(db).write({
			tenant: {
				id: input.tenantId,
				slug: input.tenantId,
				companyName: input.tenantId,
				industry: null,
				retentionDays: DEFAULT_RETENTION_DAYS,
				status: "active",
			},
			organization: {
				id: `organization-${input.tenantId}`,
				tenantId: input.tenantId,
				name: input.tenantId,
				parentId: null,
			},
			ownerRole: {
				id: `role-owner-${input.tenantId}`,
				tenantId: input.tenantId,
				name: "Owner",
				fixed: "owner",
				permissions: [...PERMISSION_KEYS],
				viewScope: { kind: "wholeTenant" },
			},
			user: {
				id: input.userId,
				tenantId: input.tenantId,
				name: "Owner",
				email: input.email,
				organizationId: null,
				status: "active",
				passwordHash: `password:${PASSWORD}`,
				lastLoginAtIso: null,
			},
			userRoleGrant: {
				userId: input.userId,
				roleId: `role-owner-${input.tenantId}`,
			},
			agreements: [],
		});
	};

	return {
		raw,
		db,
		clock,
		mails,
		extra,
		createApp,
		signUpTenant,
		setNowIso: (iso: string) => {
			nowMs = Date.parse(iso);
		},
	};
};

const post = (
	app: ReturnType<typeof createKnowledgeApp>,
	path: string,
	body: Record<string, unknown>,
	ip?: string,
) =>
	app.request(path, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(ip === undefined ? {} : { "cf-connecting-ip": ip }),
		},
		body: JSON.stringify(body),
	});

const login = (
	app: ReturnType<typeof createKnowledgeApp>,
	email: string,
	password: string,
	ip: string,
) => post(app, "/api/login", { email, password }, ip);

const expectRetryHeaders = async (response: Response, nowIso: string) => {
	const retryAfter = response.headers.get("retry-after") ?? "";
	expect(retryAfter).toMatch(/^\d+$/);
	const body = (await response.json()) as { retryAt?: unknown };
	expect(body.retryAt).toBe(
		new Date(Date.parse(nowIso) + Number(retryAfter) * 1000).toISOString(),
	);
};

describe("paid sign-up off: characterization of login, sign-up email and password reset", () => {
	it("a correct login returns 200, the ok body and a session cookie, as it does now", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c0",
			userId: "user-c0",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(false);

		const response = await post(app, "/api/login", {
			email: OWNER_EMAIL,
			password: PASSWORD,
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(response.headers.get("set-cookie")).toContain("knowledge_session=");
	});

	it("a wrong password returns 401 invalidCredentials, as it does now", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c0",
			userId: "user-c0",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(false);

		const response = await post(app, "/api/login", {
			email: OWNER_EMAIL,
			password: "wrong-password",
		});

		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({
			error: { code: "invalidCredentials" },
		});
	});

	it("a nonexistent email returns the same status and body as a wrong password", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c0",
			userId: "user-c0",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(false);

		const nonexistent = await post(app, "/api/login", {
			email: GHOST_EMAIL,
			password: "wrong-password",
		});
		const wrong = await post(app, "/api/login", {
			email: OWNER_EMAIL,
			password: "wrong-password",
		});

		expect(nonexistent.status).toBe(wrong.status);
		expect(await nonexistent.json()).toEqual(await wrong.json());
	});

	it("sign-up email and password reset are not mounted while paid sign-up is off", async () => {
		const flow = await createFlow();
		const app = flow.createApp(false);

		const signUp = await post(app, "/api/sign-up/email", {
			email: GHOST_EMAIL,
		});
		const reset = await post(app, "/api/password-reset", {
			email: GHOST_EMAIL,
		});

		expect(signUp.status).toBe(404);
		expect(reset.status).toBe(404);
		expect(flow.mails).toHaveLength(0);
	});
});

describe("login failure limit per email address and client IP", () => {
	it("9 wrong passwords for an email and IP pair leave the next correct login accepted", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c1a",
			userId: "user-c1a",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 9; attempt++)
			expect(
				(await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status,
			).toBe(401);
		expect((await login(app, OWNER_EMAIL, PASSWORD, IP_A)).status).toBe(200);
	});

	it("after 10 wrong passwords for an email and IP pair, a correct login gets 429 with Retry-After and retryAt", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c1b",
			userId: "user-c1b",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 10; attempt++)
			expect(
				(await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status,
			).toBe(401);
		const blocked = await login(app, OWNER_EMAIL, PASSWORD, IP_A);
		expect(blocked.status).toBe(429);
		await expectRetryHeaders(blocked, flow.clock.nowIso());
	});

	it("after 10 wrong passwords for an email and IP pair, a wrong password also gets 429", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c1c",
			userId: "user-c1c",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 10; attempt++)
			expect(
				(await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status,
			).toBe(401);
		expect((await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status).toBe(
			429,
		);
	});

	it("a successful login is not counted as a failure and does not reset the failures before it", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c2",
			userId: "user-c2",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 9; attempt++)
			expect(
				(await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status,
			).toBe(401);
		expect((await login(app, OWNER_EMAIL, PASSWORD, IP_A)).status).toBe(200);
		expect((await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status).toBe(
			401,
		);
		expect((await login(app, OWNER_EMAIL, PASSWORD, IP_A)).status).toBe(429);
	});

	it("the block lasts 15 minutes from the 10th failure, not from the first one", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c5",
			userId: "user-c5",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);
		const firstFailureMs = Date.parse(flow.clock.nowIso());
		const minuteMs = 60 * 1000;

		for (let attempt = 0; attempt < 9; attempt++)
			expect(
				(await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status,
			).toBe(401);
		flow.setNowIso(new Date(firstFailureMs + 14 * minuteMs).toISOString());
		expect((await login(app, OWNER_EMAIL, "wrong-password", IP_A)).status).toBe(
			401,
		);

		flow.setNowIso(new Date(firstFailureMs + 15 * minuteMs).toISOString());
		const blocked = await login(app, OWNER_EMAIL, PASSWORD, IP_A);
		expect(blocked.status).toBe(429);
		expect(blocked.headers.get("retry-after")).toBe("840");
		expect(((await blocked.json()) as { retryAt: string }).retryAt).toBe(
			new Date(firstFailureMs + 29 * minuteMs).toISOString(),
		);

		flow.setNowIso(new Date(firstFailureMs + 29 * minuteMs).toISOString());
		expect((await login(app, OWNER_EMAIL, PASSWORD, IP_A)).status).toBe(200);
	});

	it("failures from one client IP do not block a correct login from another IP for the same email", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c3",
			userId: "user-c3",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 10; attempt++)
			await login(app, OWNER_EMAIL, "wrong-password", IP_A);
		expect((await login(app, OWNER_EMAIL, PASSWORD, IP_A)).status).toBe(429);
		expect((await login(app, OWNER_EMAIL, PASSWORD, IP_B)).status).toBe(200);
	});

	it("a nonexistent email gets the same status and body as a wrong password for an existing address, before and after the limit", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c4",
			userId: "user-c4",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 10; attempt++) {
			const ghost = await login(app, GHOST_EMAIL, "wrong-password", IP_A);
			const wrong = await login(app, OWNER_EMAIL, "wrong-password", IP_A);
			expect(ghost.status).toBe(401);
			expect(wrong.status).toBe(401);
			expect(await ghost.json()).toEqual(await wrong.json());
		}

		const afterGhost = await login(app, GHOST_EMAIL, "wrong-password", IP_A);
		const afterWrong = await login(app, OWNER_EMAIL, "wrong-password", IP_A);
		expect(afterGhost.status).toBe(429);
		expect(afterWrong.status).toBe(429);
		expect(await afterGhost.json()).toEqual(await afterWrong.json());
	});
});

describe("sign-up verification and password reset mail limit per client IP", () => {
	it("sign-up and password reset mails from one IP share 10 per hour counted from the first mail, and the 11th request gets 429 with no mail", async () => {
		const flow = await createFlow();
		for (let index = 0; index < 5; index++)
			await flow.signUpTenant({
				tenantId: `tenant-c5-${index}`,
				userId: `user-c5-${index}`,
				email: `owner-c5-${index}@example.com`,
			});
		const app = flow.createApp(true);

		for (let index = 0; index < 5; index++) {
			const signUp = await post(
				app,
				"/api/sign-up/email",
				{ email: `applicant-c5-${index}@example.com` },
				IP_A,
			);
			expect(signUp.status).toBe(200);
			const reset = await post(
				app,
				"/api/password-reset",
				{ email: `owner-c5-${index}@example.com` },
				IP_A,
			);
			expect(reset.status).toBe(200);
		}
		expect(flow.mails).toHaveLength(10);

		const eleventh = await post(
			app,
			"/api/sign-up/email",
			{ email: "applicant-c5-eleventh@example.com" },
			IP_A,
		);
		expect(eleventh.status).toBe(429);
		expect(flow.mails).toHaveLength(10);
	});

	it("under 20 concurrent sign-up requests from one IP, no more than 10 mails are sent in the hour", async () => {
		const flow = await createFlow();
		const app = flow.createApp(true);

		const responses = await Promise.all(
			Array.from({ length: 20 }, (_, index) =>
				post(
					app,
					"/api/sign-up/email",
					{ email: `burst-c6-${index}@example.com` },
					IP_C,
				),
			),
		);

		expect(flow.mails.length).toBeLessThanOrEqual(10);
		for (const response of responses)
			expect([200, 429]).toContain(response.status);
	});

	it("every 429 carries an integer Retry-After and a retryAt equal to now plus Retry-After, for login, sign-up and password reset", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c7",
			userId: "user-c7",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 10; attempt++)
			await login(app, OWNER_EMAIL, "wrong-password", IP_D);
		const loginBlocked = await login(app, OWNER_EMAIL, PASSWORD, IP_D);
		expect(loginBlocked.status).toBe(429);
		await expectRetryHeaders(loginBlocked, flow.clock.nowIso());

		for (let index = 0; index < 10; index++)
			await post(
				app,
				"/api/sign-up/email",
				{ email: `mail-c7-${index}@example.com` },
				IP_E,
			);
		const signUpBlocked = await post(
			app,
			"/api/sign-up/email",
			{ email: "mail-c7-eleventh@example.com" },
			IP_E,
		);
		expect(signUpBlocked.status).toBe(429);
		await expectRetryHeaders(signUpBlocked, flow.clock.nowIso());

		const resetBlocked = await post(
			app,
			"/api/password-reset",
			{ email: OWNER_EMAIL },
			IP_E,
		);
		expect(resetBlocked.status).toBe(429);
		await expectRetryHeaders(resetBlocked, flow.clock.nowIso());
	});
});

describe("stored limit data", () => {
	it("stores neither the raw nonexistent email nor the raw client IP after failed logins", async () => {
		const flow = await createFlow();
		const app = flow.createApp(true);
		const baseline = rowSnapshotOf(flow.raw);

		for (let attempt = 0; attempt < 6; attempt++)
			await login(app, GHOST_EMAIL, "wrong-password", IP_B);

		const added = [...rowSnapshotOf(flow.raw)].filter(
			(row) => !baseline.has(row),
		);
		expect(added.length).toBeGreaterThan(0);
		expect(rowsContaining(flow.raw, GHOST_EMAIL)).toBe(0);
		expect(rowsContaining(flow.raw, IP_B)).toBe(0);
	});

	it("stores no raw client IP in any table after sign-up and password reset requests", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: "tenant-c8",
			userId: "user-c8",
			email: OWNER_EMAIL,
		});
		const app = flow.createApp(true);
		const baseline = rowSnapshotOf(flow.raw);

		for (let index = 0; index < 3; index++) {
			await post(
				app,
				"/api/sign-up/email",
				{ email: `ip-c8-${index}@example.com` },
				IP_C,
			);
			await post(app, "/api/password-reset", { email: OWNER_EMAIL }, IP_C);
		}

		expect(flow.mails.length).toBeGreaterThan(0);
		const rowsInNewTables = [...rowSnapshotOf(flow.raw)].filter(
			(row) =>
				!baseline.has(row) &&
				!baseTableNames.has(row.slice(0, row.indexOf(":"))),
		);
		expect(rowsInNewTables.length).toBeGreaterThan(0);
		expect(rowsContaining(flow.raw, IP_C)).toBe(0);
	});

	it("removes limit rows older than the window when the scheduled daily work runs, and keeps current rows", async () => {
		const oldIso = "2026-02-03T04:05:06.789Z";
		const currentIso = "2027-01-01T00:00:00.000Z";
		const flow = await createFlow();
		const baseline = rowSnapshotOf(flow.raw);
		flow.setNowIso(oldIso);
		const app = flow.createApp(true);

		for (let attempt = 0; attempt < 5; attempt++)
			await login(app, "old-ghost-c9@example.com", "wrong-password", IP_A);
		const afterOld = rowSnapshotOf(flow.raw);
		const oldRows = [...afterOld].filter((row) => !baseline.has(row));
		expect(oldRows.length).toBeGreaterThan(0);

		flow.setNowIso(currentIso);
		await login(app, "new-ghost-c9@example.com", "wrong-password", IP_B);
		const afterCurrent = rowSnapshotOf(flow.raw);
		const currentRows = [...afterCurrent].filter((row) => !afterOld.has(row));
		expect(currentRows.length).toBeGreaterThan(0);

		await runScheduledWork({
			nowIso: currentIso,
			extra: flow.extra,
			verifications: new D1UserEmailVerificationRepository(flow.db),
			runConsultationPurge: async () => undefined,
		});

		const afterRun = rowSnapshotOf(flow.raw);
		expect(oldRows.filter((row) => afterRun.has(row))).toHaveLength(0);
		expect(currentRows.filter((row) => afterRun.has(row))).not.toHaveLength(0);
	});
});
