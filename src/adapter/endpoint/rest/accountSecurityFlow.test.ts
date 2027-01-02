import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PaidPlan } from "../../config/paidSignUpConfig";
import { DEFAULT_RETENTION_DAYS } from "../../../domain/entity/Tenant";
import { PERMISSION_KEYS } from "../../../domain/entity/Permission";
import {
	tenantDataExportExpiresAtIso,
	initialTenantDataExportProgress,
	type TenantDataExport,
} from "../../../domain/entity/TenantDataExport";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import type {
	OpenIdConnectGateway,
	SecretCipher,
} from "../../../domain/usecase/adapter-interface/identityPorts";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
import { importSecretKey } from "../../../domain/usecase/secretCipher";
import { totpCode, totpTimeStep } from "../../../domain/usecase/totp";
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
import { createKnowledgeApp, type AppDeps } from "./createKnowledgeApp";
import type { KnowledgeExtraDeps } from "./featureDeps";

const START_ISO = "2027-01-01T00:00:00.000Z";
const TOTP_SECRET = Uint8Array.from({ length: 20 }, (_, index) => index + 1);
const RESET_CODE = "246810";
const PASSWORD = "correct-horse-1";
const NEW_PASSWORD = "correct-horse-2";
const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";
const USER_A = "user-a";
const USER_B = "user-b";
const EMAIL_A = "owner-a@example.com";
const EMAIL_B = "owner-b@example.com";

const standardPlan: PaidPlan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	monthlyRecordingMinutes: 600,
	monthlyQuestionCount: 300,
	billingPeriod: "monthly",
	stripePriceId: "price_security_test",
	stripeTaxRateId: "txr_security_test",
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

const sessionCookieOf = (response: Response) => {
	const match = (response.headers.get("set-cookie") ?? "").match(
		/knowledge_session=[^;]+/,
	);
	if (!match) throw new Error("no session cookie was set");
	return match[0];
};

const createFlow = async () => {
	const db = createDatabase();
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
		hashCode: async (value) => `hashcode:${value}`,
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
				newCode: () => "000000",
				newTenantId: newId,
				newUserId: newId,
			},
			billing: {
				payments: new D1TenantPaymentRepository(db),
				stripeEvents: new D1TenantStripeEventRepository(db),
				checkouts: new D1TenantCheckoutSessionRepository(db),
				stripe: {} as StripeGateway,
				webhookSecret: "whsec_security_test",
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
	const app = createKnowledgeApp(deps, extra);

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

	const enableTwoFactor = async (cookie: string) => {
		const setup = await postJson("/api/me/two-factor/setup", {}, cookie);
		expect(setup.status).toBe(200);
		const step = totpTimeStep(clock.nowIso());
		const enable = await postJson(
			"/api/me/two-factor/enable",
			{ code: await totpCode(TOTP_SECRET, step) },
			cookie,
		);
		expect(enable.status).toBe(200);
		return (await enable.json()) as { backupCodes: string[] };
	};

	const loginWithTwoFactor = async (email: string) => {
		const login = await postJson("/api/login", { email, password: PASSWORD });
		expect(login.status).toBe(200);
		const body = (await login.json()) as {
			twoFactorRequired?: boolean;
			challengeToken?: string;
		};
		expect(body.twoFactorRequired).toBe(true);
		expect(body.challengeToken).toEqual(expect.any(String));
		return body.challengeToken as string;
	};

	return {
		db,
		app,
		clock,
		mails,
		advanceSeconds: (seconds: number) => {
			nowMs += seconds * 1000;
		},
		signUpTenant,
		postJson,
		getWith,
		enableTwoFactor,
		loginWithTwoFactor,
		extra,
	};
};

describe("account security flow", () => {
	it("requires a six-digit code after two-factor is set, and locks after five wrong codes", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: TENANT_A,
			userId: USER_A,
			email: EMAIL_A,
		});
		const login = await flow.postJson("/api/login", {
			email: EMAIL_A,
			password: PASSWORD,
		});
		const cookie = sessionCookieOf(login);
		await flow.enableTwoFactor(cookie);
		const challengeToken = await flow.loginWithTwoFactor(EMAIL_A);
		const validCode = await totpCode(
			TOTP_SECRET,
			totpTimeStep(flow.clock.nowIso()),
		);
		const wrongCode = validCode === "000000" ? "111111" : "000000";

		const withoutCode = await flow.postJson("/api/login/two-factor", {
			challengeToken,
		});
		expect(withoutCode.status).toBe(401);
		expect(withoutCode.headers.get("set-cookie") ?? "").not.toContain(
			"knowledge_session=",
		);

		for (let attempt = 2; attempt <= 4; attempt += 1) {
			const response = await flow.postJson("/api/login/two-factor", {
				challengeToken,
				code: wrongCode,
			});
			expect(response.status).toBe(401);
		}
		const fifth = await flow.postJson("/api/login/two-factor", {
			challengeToken,
			code: wrongCode,
		});
		expect(fifth.status).toBe(429);
		expect(await fifth.json()).toEqual({ error: { code: "twoFactorLocked" } });

		const lockedWithValidCode = await flow.postJson("/api/login/two-factor", {
			challengeToken,
			code: validCode,
		});
		expect(lockedWithValidCode.status).toBe(429);
	});

	it("accepts a backup code once and records backupCodeUse in the audit log", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: TENANT_B,
			userId: USER_B,
			email: EMAIL_B,
		});
		const login = await flow.postJson("/api/login", {
			email: EMAIL_B,
			password: PASSWORD,
		});
		const { backupCodes } = await flow.enableTwoFactor(sessionCookieOf(login));
		const [backupCode] = backupCodes;
		if (backupCode === undefined) throw new Error("no backup code was issued");

		const challengeToken = await flow.loginWithTwoFactor(EMAIL_B);
		const accepted = await flow.postJson("/api/login/two-factor", {
			challengeToken,
			code: backupCode,
		});
		expect(accepted.status).toBe(200);
		const cookie = sessionCookieOf(accepted);

		const reusedChallenge = await flow.loginWithTwoFactor(EMAIL_B);
		const reused = await flow.postJson("/api/login/two-factor", {
			challengeToken: reusedChallenge,
			code: backupCode,
		});
		expect(reused.status).toBe(401);

		const audit = await flow.getWith("/api/tenant/audit-logs", cookie);
		expect(audit.status).toBe(200);
		const body = (await audit.json()) as {
			items: { action: string; userId: string | null }[];
		};
		expect(
			body.items.some(
				(item) => item.action === "backupCodeUse" && item.userId === USER_B,
			),
		).toBe(true);
	});

	it("ends the old sessions after a password reset", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: TENANT_A,
			userId: USER_A,
			email: EMAIL_A,
		});
		const oldLogin = await flow.postJson("/api/login", {
			email: EMAIL_A,
			password: PASSWORD,
		});
		const oldCookie = sessionCookieOf(oldLogin);
		expect((await flow.getWith("/api/me", oldCookie)).status).toBe(200);

		const request = await flow.postJson("/api/password-reset", {
			email: EMAIL_A,
		});
		expect(request.status).toBe(200);
		expect(flow.mails).toHaveLength(1);

		const confirm = await flow.postJson("/api/password-reset/confirm", {
			email: EMAIL_A,
			code: RESET_CODE,
			newPassword: NEW_PASSWORD,
		});
		expect(confirm.status).toBe(200);

		expect((await flow.getWith("/api/me", oldCookie)).status).toBe(401);
		const oldPassword = await flow.postJson("/api/login", {
			email: EMAIL_A,
			password: PASSWORD,
		});
		expect(oldPassword.status).toBe(401);
	});

	it("keeps another tenant's audit logs and data exports out of reach", async () => {
		const flow = await createFlow();
		await flow.signUpTenant({
			tenantId: TENANT_A,
			userId: USER_A,
			email: EMAIL_A,
		});
		await flow.signUpTenant({
			tenantId: TENANT_B,
			userId: USER_B,
			email: EMAIL_B,
		});
		const loginA = await flow.postJson("/api/login", {
			email: EMAIL_A,
			password: PASSWORD,
		});
		const cookieA = sessionCookieOf(loginA);
		const loginB = await flow.postJson("/api/login", {
			email: EMAIL_B,
			password: PASSWORD,
		});
		const cookieB = sessionCookieOf(loginB);

		const dataExport: TenantDataExport = {
			id: "export-b",
			tenantId: TENANT_B,
			requestedByUserId: USER_B,
			status: "ready",
			requestedAtIso: START_ISO,
			expiresAtIso: tenantDataExportExpiresAtIso(START_ISO),
			progress: initialTenantDataExportProgress,
			failureCount: 0,
			leaseUntilIso: null,
		};
		await new D1TenantDataExportRepository(flow.db).save(dataExport);

		const auditA = await flow.getWith("/api/tenant/audit-logs", cookieA);
		expect(auditA.status).toBe(200);
		const auditBody = (await auditA.json()) as {
			items: { userId: string | null }[];
		};
		expect(auditBody.items.length).toBeGreaterThan(0);
		expect(auditBody.items.some((item) => item.userId === USER_B)).toBe(false);

		const listA = await flow.getWith("/api/tenant/data-exports", cookieA);
		expect(listA.status).toBe(200);
		const listABody = (await listA.json()) as { items: { id: string }[] };
		expect(listABody.items.map((item) => item.id)).not.toContain("export-b");

		const downloadA = await flow.getWith(
			"/api/tenant/data-exports/export-b/download",
			cookieA,
		);
		expect(downloadA.status).toBe(404);

		const listB = await flow.getWith("/api/tenant/data-exports", cookieB);
		const listBBody = (await listB.json()) as { items: { id: string }[] };
		expect(listBBody.items.map((item) => item.id)).toContain("export-b");
	});
});
