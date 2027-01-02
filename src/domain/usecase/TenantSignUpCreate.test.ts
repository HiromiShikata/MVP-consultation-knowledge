import { describe, expect, test } from "vitest";
import { PERMISSION_KEYS } from "../entity/Permission";
import { DEFAULT_RETENTION_DAYS } from "../entity/Tenant";
import type { TermsDocumentKind } from "../entity/TermsDocument";
import type { TermsDocumentVersion } from "../entity/TermsDocumentVersion";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { TenantRepository } from "./adapter-interface/repository";
import type { TermsDocumentVersionRepository } from "./adapter-interface/repository/TermsDocumentVersionRepository";
import type { TenantSignUpRecords } from "./adapter-interface/repository/TenantSignUpWriter";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";
import { TenantSignUpCreate } from "./TenantSignUpCreate";

const NOW_ISO = "2027-01-01T00:00:00.000Z";
const EMAIL = "owner@example.com";
const VERIFICATION_ID = "verification-1";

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

const OLD_VERSION_IDS = [
	"terms-of-service-v1",
	"privacy-policy-v1",
	"specified-commercial-transactions-v1",
];

const verifiedUnsignedUp = (
	overrides: Partial<UserEmailVerification> = {},
): UserEmailVerification => ({
	id: VERIFICATION_ID,
	email: EMAIL,
	codeHash: "code-hash",
	expiresAtIso: "2027-01-01T00:10:00.000Z",
	lastSentAtIso: "2026-12-31T23:59:00.000Z",
	failedAttemptCount: 0,
	usedAtIso: "2027-01-01T00:05:00.000Z",
	signedUpAtIso: null,
	...overrides,
});

const createDeps = (
	options: {
		verification?: UserEmailVerification | null;
		currentVersions?: TermsDocumentVersion[];
		writeError?: Error;
		startError?: Error;
	} = {},
) => {
	const savedVerifications: UserEmailVerification[] = [];
	const currentVersions = options.currentVersions ?? CURRENT_VERSIONS;
	const written: TenantSignUpRecords[] = [];
	const removed: { tenantId: string; userId: string }[] = [];
	const started: string[] = [];
	const verificationRepository: UserEmailVerificationRepository = {
		findLatestByEmail: async () => options.verification ?? null,
		save: async (verification) => {
			savedVerifications.push(verification);
		},
		markUsed: async () => true,
		recordFailedAttempt: async () => null,
		deleteByEmails: async () => undefined,
		deleteExpiredWithoutSignUpBefore: async () => undefined,
	};
	const tenantRepository = {
		findBySlug: async () => null,
	};
	const termsRepository: TermsDocumentVersionRepository = {
		findCurrent: async (kind: TermsDocumentKind) =>
			currentVersions.find((version) => version.kind === kind) ?? null,
		save: async () => undefined,
	};
	return {
		savedVerifications,
		written,
		removed,
		started,
		deps: {
			verifications: verificationRepository,
			tenants: tenantRepository as unknown as TenantRepository,
			termsDocumentVersions: termsRepository,
			signUpWriter: {
				write: async (records: TenantSignUpRecords) => {
					if (options.writeError) throw options.writeError;
					written.push(records);
				},
				remove: async (tenantId: string, userId: string) => {
					removed.push({ tenantId, userId });
				},
			},
			contracts: {
				start: async (tenantId: string) => {
					if (options.startError) throw options.startError;
					started.push(tenantId);
				},
			},
			clock: { nowIso: () => NOW_ISO },
			newTenantId: () => "tenant-1",
			newUserId: () => "user-1",
			hashPassword: async (password: string) => `hashed:${password}`,
		},
	};
};

const signUpInput = (
	overrides: Partial<{
		userEmailVerificationId: string;
		password: string;
		agreedTermsDocumentVersionIds: string[];
	}> = {},
) => ({
	userEmailVerificationId: VERIFICATION_ID,
	email: EMAIL,
	companyName: "Acme",
	slug: "acme",
	name: "Hanako",
	password: "password-123",
	agreedTermsDocumentVersionIds: CURRENT_VERSIONS.map((version) => version.id),
	...overrides,
});

describe("TenantSignUpCreate", () => {
	test.each([
		{
			name: "an email that was never verified",
			verification: verifiedUnsignedUp({ usedAtIso: null }),
			expectedReason: "emailNotVerified",
		},
		{
			name: "a verification that was used after it expired",
			verification: verifiedUnsignedUp({
				usedAtIso: "2027-01-01T00:11:00.000Z",
			}),
			expectedReason: "emailNotVerified",
		},
		{
			name: "a verification already used for a sign-up",
			verification: verifiedUnsignedUp({
				signedUpAtIso: "2026-12-31T12:00:00.000Z",
			}),
			expectedReason: "emailNotVerified",
		},
		{
			name: "no verification for the email",
			verification: null,
			expectedReason: "emailNotVerified",
		},
	])(
		"refuses a sign-up with $name and creates nothing",
		async ({ verification, expectedReason }) => {
			const { deps, written, started, savedVerifications } = createDeps({
				verification,
			});

			const result = await TenantSignUpCreate(deps, signUpInput());

			expect(result).toEqual({ ok: false, reason: expectedReason });
			expect(written).toHaveLength(0);
			expect(started).toHaveLength(0);
			expect(savedVerifications).toHaveLength(0);
		},
	);

	test("refuses a verification id that does not match the verified email", async () => {
		const { deps, written } = createDeps({
			verification: verifiedUnsignedUp(),
		});

		const result = await TenantSignUpCreate(
			deps,
			signUpInput({ userEmailVerificationId: "verification-other" }),
		);

		expect(result).toEqual({ ok: false, reason: "emailNotVerified" });
		expect(written).toHaveLength(0);
	});

	test("refuses a confirmed sign-up that is more than 24 hours old and creates nothing", async () => {
		const { deps, written, started, savedVerifications } = createDeps({
			verification: verifiedUnsignedUp({
				usedAtIso: "2026-12-30T23:59:59.999Z",
			}),
		});

		const result = await TenantSignUpCreate(deps, signUpInput());

		expect(result).toEqual({ ok: false, reason: "emailNotVerified" });
		expect(written).toHaveLength(0);
		expect(started).toHaveLength(0);
		expect(savedVerifications).toHaveLength(0);
	});

	test("accepts a confirmed sign-up exactly 24 hours after the confirmation", async () => {
		const { deps, written } = createDeps({
			verification: verifiedUnsignedUp({
				usedAtIso: "2026-12-31T00:00:00.000Z",
			}),
		});

		const result = await TenantSignUpCreate(deps, signUpInput());

		expect(result.ok).toBe(true);
		expect(written).toHaveLength(1);
	});

	test.each([
		{
			name: "a password of 7 characters",
			password: "1234567",
		},
		{
			name: "an empty password",
			password: "",
		},
	])("refuses $name", async ({ password }) => {
		const { deps, written } = createDeps({
			verification: verifiedUnsignedUp(),
		});

		const result = await TenantSignUpCreate(deps, signUpInput({ password }));

		expect(result).toEqual({ ok: false, reason: "passwordTooShort" });
		expect(written).toHaveLength(0);
	});

	test.each([
		{
			name: "the previous version of every document",
			agreed: OLD_VERSION_IDS,
		},
		{
			name: "only some of the current documents",
			agreed: CURRENT_VERSIONS.slice(0, 2).map((version) => version.id),
		},
		{
			name: "one current document twice instead of all of them",
			agreed: [
				CURRENT_VERSIONS[0].id,
				CURRENT_VERSIONS[0].id,
				CURRENT_VERSIONS[1].id,
			],
		},
		{
			name: "no documents",
			agreed: [],
		},
	])("refuses agreement to $name and creates nothing", async ({ agreed }) => {
		const { deps, written, started } = createDeps({
			verification: verifiedUnsignedUp(),
		});

		const result = await TenantSignUpCreate(
			deps,
			signUpInput({ agreedTermsDocumentVersionIds: agreed }),
		);

		expect(result).toEqual({ ok: false, reason: "termsNotAgreed" });
		expect(written).toHaveLength(0);
		expect(started).toHaveLength(0);
	});

	test("a valid sign-up writes the agreement rows with document, version, time and user", async () => {
		const { deps, written, started, savedVerifications } = createDeps({
			verification: verifiedUnsignedUp(),
		});

		const result = await TenantSignUpCreate(deps, signUpInput());

		expect(result).toEqual({
			ok: true,
			tenantId: "tenant-1",
			userId: "user-1",
		});
		expect(written).toHaveLength(1);
		expect(written[0].agreements).toEqual(
			CURRENT_VERSIONS.map((version) => ({
				userId: "user-1",
				termsDocumentVersionId: version.id,
				agreedAtIso: NOW_ISO,
			})),
		);
		expect(written[0].user.passwordHash).toBe("hashed:password-123");
		expect(written[0].ownerRole).toEqual({
			id: "role-owner-tenant-1",
			tenantId: "tenant-1",
			name: "Owner",
			fixed: "owner",
			permissions: [...PERMISSION_KEYS],
			viewScope: { kind: "wholeTenant" },
		});
		expect(written[0].tenant.retentionDays).toBe(DEFAULT_RETENTION_DAYS);
		expect(written[0].organization.parentId).toBeNull();
		expect(started).toEqual(["tenant-1"]);
		expect(savedVerifications.at(-1)?.signedUpAtIso).toBe(NOW_ISO);
	});

	test("a failing write restores the verification and starts no contract", async () => {
		const original = verifiedUnsignedUp();
		const writeError = new Error("d1 write failed");
		const { deps, started, savedVerifications } = createDeps({
			verification: original,
			writeError,
		});

		await expect(TenantSignUpCreate(deps, signUpInput())).rejects.toBe(
			writeError,
		);

		expect(started).toHaveLength(0);
		expect(savedVerifications.at(-1)).toEqual(original);
	});

	test("a failing contract start removes the written records and restores the verification", async () => {
		const original = verifiedUnsignedUp();
		const startError = new Error("contract start failed");
		const { deps, removed, savedVerifications } = createDeps({
			verification: original,
			startError,
		});

		await expect(TenantSignUpCreate(deps, signUpInput())).rejects.toBe(
			startError,
		);

		expect(removed).toEqual([{ tenantId: "tenant-1", userId: "user-1" }]);
		expect(savedVerifications.at(-1)).toEqual(original);
	});
});
