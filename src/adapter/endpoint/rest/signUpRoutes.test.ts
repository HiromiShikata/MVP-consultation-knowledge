import { describe, expect, test } from "vitest";
import type { Session } from "../../../domain/entity/Session";
import type { TermsDocumentVersion } from "../../../domain/entity/TermsDocumentVersion";
import type { UserEmailVerification } from "../../../domain/entity/UserEmailVerification";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { TermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/TermsDocumentVersionRepository";
import type { TenantSignUpWriter } from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import type { UserEmailVerificationRepository } from "../../../domain/usecase/adapter-interface/repository/UserEmailVerificationRepository";
import type { UserTermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/UserTermsDocumentVersionRepository";
import type { createAuth } from "./auth";
import { createSignUpRoutes, type SignUpRouteDeps } from "./signUpRoutes";
import type { TenantAuditEntry } from "./tenantAuditRecorder";

const NOW_ISO = "2027-01-01T00:00:00.000Z";
const VERIFIED_EMAIL = "owner@example.com";
const VERIFICATION_ID = "verification-1";
const SESSION_TOKEN = "session-token-value";

const CURRENT_VERSIONS: TermsDocumentVersion[] = [
	{
		id: "terms-of-service-v2",
		kind: "termsOfService",
		markdownBody: "利用規約",
		effectiveFromIso: "2026-06-01T00:00:00.000Z",
	},
	{
		id: "privacy-policy-v2",
		kind: "privacyPolicy",
		markdownBody: "プライバシーポリシー",
		effectiveFromIso: "2026-06-01T00:00:00.000Z",
	},
	{
		id: "specified-commercial-transactions-v2",
		kind: "specifiedCommercialTransactions",
		markdownBody: "特定商取引法に基づく表記",
		effectiveFromIso: "2026-06-01T00:00:00.000Z",
	},
];

const verification = (
	overrides: Partial<UserEmailVerification> = {},
): UserEmailVerification => ({
	id: VERIFICATION_ID,
	email: VERIFIED_EMAIL,
	codeHash: "code-hash",
	expiresAtIso: "2027-01-01T00:10:00.000Z",
	lastSentAtIso: "2026-12-31T23:59:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: "2027-01-01T00:05:00.000Z",
	signedUpAtIso: null,
	...overrides,
});

const createHarness = (
	options: {
		verificationsByEmail?: Record<string, UserEmailVerification>;
		isInvitedEmailAllowed?: (email: string) => boolean;
	} = {},
) => {
	const sentMails: { to: string; subject: string; text: string }[] = [];
	const savedSessions: Session[] = [];
	const audits: TenantAuditEntry[] = [];
	const verifications: UserEmailVerificationRepository = {
		findLatestByEmail: async (email) =>
			options.verificationsByEmail?.[email] ??
			(email === VERIFIED_EMAIL ? verification() : null),
		save: async () => undefined,
		markUsed: async () => true,
		recordFailedAttempt: async () => null,
		deleteByEmails: async () => undefined,
		deleteExpiredWithoutSignUpBefore: async () => undefined,
	};
	const termsDocumentVersions: TermsDocumentVersionRepository = {
		findCurrent: async (kind) =>
			CURRENT_VERSIONS.find((version) => version.kind === kind) ?? null,
		save: async () => undefined,
	};
	const sessions: SessionRepository = {
		save: async (session) => {
			savedSessions.push(session);
		},
		findByTokenHash: async () => null,
		deleteByTokenHash: async () => undefined,
		deleteOtherByUserId: async () => undefined,
	};
	const mailSender: MailSender = {
		send: async (message) => {
			sentMails.push(message);
		},
	};
	const deps: SignUpRouteDeps = {
		isInvitedEmailAllowed: options.isInvitedEmailAllowed,
		auth: {} as unknown as ReturnType<typeof createAuth>,
		clock: { nowIso: () => NOW_ISO } satisfies Clock,
		sessions,
		verifications,
		tenants: {
			findBySlug: async () => null,
		} as unknown as TenantRepository,
		signUpWriter: {
			write: async () => undefined,
			remove: async () => undefined,
		} satisfies TenantSignUpWriter,
		termsDocumentVersions,
		userTermsDocumentVersions:
			{} as unknown as UserTermsDocumentVersionRepository,
		contracts: { start: async () => undefined },
		mailSender,
		recordAudit: async (entry) => {
			audits.push(entry);
		},
		newId: () => "id-1",
		newCode: () => "123456",
		newTenantId: () => "tenant-1",
		newUserId: () => "user-1",
		newSessionToken: () => SESSION_TOKEN,
		hashToken: async (value) => `hash(${value})`,
		hashCode: async (value) => `code-hash(${value})`,
		hashPassword: async (value) => `password-hash(${value})`,
	};
	return {
		routes: createSignUpRoutes(deps),
		sentMails,
		savedSessions,
		audits,
	};
};

const postJson = (
	routes: ReturnType<typeof createSignUpRoutes>,
	path: string,
	body: Record<string, unknown>,
	url = "https://app.example.test",
) =>
	routes.request(`${url}${path}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});

const tenantSignUpBody = (
	overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
	userEmailVerificationId: VERIFICATION_ID,
	email: VERIFIED_EMAIL,
	companyName: "Acme",
	slug: "acme",
	name: "Hanako",
	password: "password-123",
	agreedTermsDocumentVersionIds: CURRENT_VERSIONS.map((version) => version.id),
	...overrides,
});

describe("sign-up routes", () => {
	test("an email already registered gets the same status and body as an unregistered one", async () => {
		const registered = createHarness({
			verificationsByEmail: {
				"registered@example.com": verification({
					email: "registered@example.com",
					lastSentAtIso: "2026-01-01T00:00:00.000Z",
					signedUpAtIso: "2026-01-01T00:20:00.000Z",
				}),
			},
		});
		const unregistered = createHarness();

		const registeredResponse = await postJson(
			registered.routes,
			"/sign-up/email",
			{ email: "registered@example.com" },
		);
		const unregisteredResponse = await postJson(
			unregistered.routes,
			"/sign-up/email",
			{ email: "new@example.com" },
		);

		expect(registeredResponse.status).toBe(unregisteredResponse.status);
		expect(await registeredResponse.json()).toEqual(
			await unregisteredResponse.json(),
		);
	});

	test.each([
		{ path: "/sign-up/email", body: { email: "stranger@example.com" } },
		{
			path: "/sign-up/email/verify",
			body: { email: "stranger@example.com", code: "123456" },
		},
		{
			path: "/sign-up/tenant",
			body: tenantSignUpBody({ email: "stranger@example.com" }),
		},
	])(
		"$path refuses an email that is not on the invitation list",
		async ({ path, body }) => {
			const { routes, sentMails, savedSessions } = createHarness({
				isInvitedEmailAllowed: (email) => email === "invited@example.com",
			});

			const response = await postJson(routes, path, body);

			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({
				error: { message: "現在、新規のお申し込みを受け付けていません。" },
			});
			expect(sentMails).toHaveLength(0);
			expect(savedSessions).toHaveLength(0);
		},
	);

	test("an email on the invitation list is not refused by the invitation gate", async () => {
		const { routes } = createHarness({
			isInvitedEmailAllowed: (email) => email === "invited@example.com",
		});

		const response = await postJson(routes, "/sign-up/email", {
			email: "invited@example.com",
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
	});

	test.each([
		{
			name: "https",
			url: "https://app.example.test",
			expectedSecure: true,
		},
		{
			name: "http",
			url: "http://localhost:8787",
			expectedSecure: false,
		},
	])(
		"a successful sign-up on $name sets an HttpOnly, SameSite=Lax session cookie",
		async ({ url, expectedSecure }) => {
			const { routes, savedSessions, audits } = createHarness();

			const response = await postJson(
				routes,
				"/sign-up/tenant",
				tenantSignUpBody(),
				url,
			);

			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ ok: true, tenantId: "tenant-1" });
			const cookie = response.headers.get("set-cookie") ?? "";
			expect(cookie).toContain(`knowledge_session=${SESSION_TOKEN}`);
			expect(cookie).toContain("HttpOnly");
			expect(cookie).toContain("SameSite=Lax");
			expect(cookie).toContain("Path=/");
			expect(cookie.includes("Secure")).toBe(expectedSecure);
			expect(savedSessions).toEqual([
				{
					tokenHash: `hash(${SESSION_TOKEN})`,
					userId: "user-1",
					tenantId: "tenant-1",
					expiresAtIso: "2027-01-01T12:00:00.000Z",
				},
			]);
			expect(audits).toEqual([
				expect.objectContaining({
					tenantId: "tenant-1",
					userId: "user-1",
					action: "signUp",
				}),
			]);
		},
	);

	test.each([
		{
			name: "an email that was not verified",
			body: tenantSignUpBody({ userEmailVerificationId: "verification-other" }),
			expectedCode: "emailNotVerified",
		},
		{
			name: "a password that is too short",
			body: tenantSignUpBody({ password: "short" }),
			expectedCode: "passwordTooShort",
		},
		{
			name: "terms that are not the current versions",
			body: tenantSignUpBody({
				agreedTermsDocumentVersionIds: ["terms-of-service-v1"],
			}),
			expectedCode: "termsNotAgreed",
		},
	])(
		"a refused sign-up with $name sets no session cookie",
		async ({ body, expectedCode }) => {
			const { routes, savedSessions, audits } = createHarness();

			const response = await postJson(routes, "/sign-up/tenant", body);

			expect(response.status).toBe(422);
			expect(await response.json()).toEqual({
				error: { code: expectedCode },
			});
			expect(response.headers.get("set-cookie")).toBeNull();
			expect(savedSessions).toHaveLength(0);
			expect(audits).toHaveLength(0);
		},
	);
});
