import type { D1Database } from "@cloudflare/workers-types";
import {
	isPaidSignUpInvited,
	isPaidSignUpInvitedEmailAllowed,
	readPaidPlans,
	readPaidSignUpConfig,
	type PaidPlan,
} from "../../config/paidSignUpConfig";
import type { Plan } from "../../../domain/entity/Plan";
import {
	alwaysRequiredEnvironmentNames,
	paidSignUpInvitedSecretName,
	paidSignUpRequiredEnvironmentNames,
} from "../../../../scripts/required-worker-environment.mjs";
import { DAILY_NEURON_LIMIT } from "../../ai/workersAiNeuronBudget";
import { StripePaymentGateway } from "../../gateway/StripePaymentGateway";
import { createAesGcmSecretCipher } from "../../identity/AesGcmSecretCipher";
import { createCodeHmacHasher } from "../../identity/codeHmac";
import {
	decodeBase64Url,
	pkceS256Challenge,
	randomBase64UrlToken,
} from "../../identity/encoding";
import { createOpenIdConnectGateway } from "../../identity/OpenIdConnectHttp";
import { SesMailSender } from "../../mail/SesMailSender";
import type { D1RepositoryDatabase } from "../../repository/d1/D1RepositoryDatabase";
import { D1OperatorErrorStateRepository } from "../../repository/d1/D1OperatorErrorStateRepository";
import { D1SessionRepository } from "../../repository/d1/D1SessionRepository";
import { D1TenantAuditLogRepository } from "../../repository/d1/D1TenantAuditLogRepository";
import { D1TenantCheckoutSessionRepository } from "../../repository/d1/D1TenantCheckoutSessionRepository";
import { D1TenantContractRepository } from "../../repository/d1/D1TenantContractRepository";
import { D1TenantDataExportRepository } from "../../repository/d1/D1TenantDataExportRepository";
import { D1TenantDataRepository } from "../../repository/d1/D1TenantDataRepository";
import { D1TenantIdentityProviderRepository } from "../../repository/d1/D1TenantIdentityProviderRepository";
import { D1TenantMonthlyUsageRepository } from "../../repository/d1/D1TenantMonthlyUsageRepository";
import { D1TenantPaymentRepository } from "../../repository/d1/D1TenantPaymentRepository";
import { D1TenantSignOnRequestRepository } from "../../repository/d1/D1TenantSignOnRequestRepository";
import { D1TenantSignUpWriter } from "../../repository/d1/D1TenantSignUpWriter";
import { D1TenantStripeEventRepository } from "../../repository/d1/D1TenantStripeEventRepository";
import { D1TermsDocumentVersionRepository } from "../../repository/d1/D1TermsDocumentVersionRepository";
import { D1UsedSamlAssertionRepository } from "../../repository/d1/D1UsedSamlAssertionRepository";
import { D1UserEmailVerificationRepository } from "../../repository/d1/D1UserEmailVerificationRepository";
import { D1UserLoginChallengeRepository } from "../../repository/d1/D1UserLoginChallengeRepository";
import { D1UserPasswordResetRepository } from "../../repository/d1/D1UserPasswordResetRepository";
import { D1UserTermsDocumentVersionRepository } from "../../repository/d1/D1UserTermsDocumentVersionRepository";
import { D1UserTwoFactorAuthenticationRepository } from "../../repository/d1/D1UserTwoFactorAuthenticationRepository";
import { D1UserTwoFactorDisableAttemptRepository } from "../../repository/d1/D1UserTwoFactorDisableAttemptRepository";
import {
	type R2BucketObjectLike,
	R2ObjectStorage,
} from "../../repository/r2/R2ObjectStorage";
import { XmlCryptoSamlGateway } from "../../repository/saml/XmlCryptoSamlGateway";
import {
	hashPassword,
	verifyPassword,
} from "../../../domain/entity/UserPassword";
import type {
	KnowledgeExtraDeps,
	KnowledgePaidDeps,
	PaidSignUpDeps,
} from "../rest/featureDeps";

const extraEnvironmentNames = [
	"SECRET_ENCRYPTION_KEY",
	"CODE_HASH_KEY",
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
	"OPERATOR_EMAIL",
	"PAID_SIGN_UP_ENABLED",
	"PAID_SIGN_UP_INVITED_EMAILS",
	"APP_BASE_URL",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_RECORDING_MINUTES",
	"PAID_PLAN_MONTHLY_QUESTION_COUNT",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
	"AI_DAILY_NEURON_LIMIT",
] as const;

type ExtraEnvironmentName = (typeof extraEnvironmentNames)[number];

export type KnowledgeWorkerEnvironment = Partial<
	Record<ExtraEnvironmentName, string>
> & {
	readonly DB: D1Database;
	readonly OBJECTS: R2BucketObjectLike;
};

const mailAndKeyNames = [
	"SECRET_ENCRYPTION_KEY",
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
] as const satisfies readonly ExtraEnvironmentName[];

const presentValueOf = (
	env: KnowledgeWorkerEnvironment,
	name: ExtraEnvironmentName,
): string | undefined => {
	const value = env[name];
	return value === undefined || value === "" ? undefined : value;
};

const requiredValueOf = (
	env: KnowledgeWorkerEnvironment,
	name: ExtraEnvironmentName,
): string => {
	const value = presentValueOf(env, name);
	if (value === undefined) throw new Error(`${name} is missing`);
	return value;
};

export const sixDigitCode = (): string =>
	String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(
		6,
		"0",
	);

export function dailyNeuronLimitOf(env: {
	readonly AI_DAILY_NEURON_LIMIT?: string;
}): number {
	const value = env.AI_DAILY_NEURON_LIMIT;
	if (value === undefined || value === "") return DAILY_NEURON_LIMIT;
	if (!/^[1-9]\d*$/.test(value))
		throw new Error("AI_DAILY_NEURON_LIMIT must be a positive whole number");
	return Number(value);
}

const importSecretEncryptionKey = (value: string): Promise<CryptoKey> =>
	crypto.subtle.importKey(
		"raw",
		decodeBase64Url(value),
		{ name: "AES-GCM" },
		false,
		["encrypt", "decrypt"],
	);

const sesMailSenderOf = (
	env: KnowledgeWorkerEnvironment,
	now: Date,
): SesMailSender =>
	new SesMailSender({
		fetch: (input, init) => fetch(input, init),
		region: requiredValueOf(env, "SES_REGION"),
		accessKeyId: requiredValueOf(env, "SES_ACCESS_KEY_ID"),
		secretAccessKey: requiredValueOf(env, "SES_SECRET_ACCESS_KEY"),
		fromAddress: requiredValueOf(env, "MAIL_FROM_ADDRESS"),
		now: () => now,
	});

const planOf = (plan: PaidPlan): Plan => ({
	id: plan.id,
	monthlyAmountExcludingTaxYen: plan.monthlyAmountExcludingTaxYen,
	monthlyAmountIncludingTaxYen: plan.monthlyAmountIncludingTaxYen,
	includedRecordingMinutes: plan.monthlyRecordingMinutes,
	billingPeriod: plan.billingPeriod,
	stripePriceId: plan.stripePriceId,
	stripeTaxRateId: plan.stripeTaxRateId,
});

const coreDepsOf = (
	env: KnowledgeWorkerEnvironment,
	db: D1RepositoryDatabase,
	secretKey: CryptoKey,
): Pick<
	KnowledgeExtraDeps,
	"contracts" | "monthlyUsages" | "plans" | "secretKey"
> => ({
	contracts: new D1TenantContractRepository(db),
	monthlyUsages: new D1TenantMonthlyUsageRepository(
		env.DB as unknown as ConstructorParameters<
			typeof D1TenantMonthlyUsageRepository
		>[0],
	),
	plans: readPaidPlans(env).map(planOf),
	secretKey,
});

const accountSecurityOf = (
	db: D1RepositoryDatabase,
	mailSender: SesMailSender,
	secretKey: CryptoKey,
): KnowledgePaidDeps["accountSecurity"] => ({
	sessionRevocations: new D1SessionRepository(db),
	passwordResets: new D1UserPasswordResetRepository(db),
	twoFactors: new D1UserTwoFactorAuthenticationRepository(db),
	challenges: new D1UserLoginChallengeRepository(db),
	mailSender,
	secretKey,
	issuer: "相談ナレッジ",
	verifyPassword,
	hashPassword,
	newResetCode: sixDigitCode,
	newBackupCode: () => randomBase64UrlToken(8),
	newTotpSecret: () => crypto.getRandomValues(new Uint8Array(20)),
	twoFactorDisableAttempts: new D1UserTwoFactorDisableAttemptRepository(db),
});

const paidSwitchIsOn = (value: string | undefined): boolean =>
	value !== undefined && !["", "false", "0"].includes(value);

export async function createKnowledgeExtraDeps(
	env: KnowledgeWorkerEnvironment,
	now: Date,
): Promise<KnowledgeExtraDeps | undefined> {
	const db = env.DB as unknown as D1RepositoryDatabase;
	const switchValue = presentValueOf(env, "PAID_SIGN_UP_ENABLED");
	if (!paidSwitchIsOn(switchValue)) {
		const mailAndKeyPresent = mailAndKeyNames.filter(
			(name) => presentValueOf(env, name) !== undefined,
		);
		if (mailAndKeyPresent.length === 0) return undefined;
		const missing = mailAndKeyNames.filter(
			(name) => presentValueOf(env, name) === undefined,
		);
		if (missing.length > 0)
			throw new Error(
				`mail and key values are only partly set; these are missing: ${missing.join(", ")}`,
			);
		const secretKey = await importSecretEncryptionKey(
			requiredValueOf(env, "SECRET_ENCRYPTION_KEY"),
		);
		return {
			...coreDepsOf(env, db, secretKey),
			accountSecurity: accountSecurityOf(
				db,
				sesMailSenderOf(env, now),
				secretKey,
			),
		};
	}

	const requiredNames: readonly ExtraEnvironmentName[] = [
		...alwaysRequiredEnvironmentNames,
		...paidSignUpRequiredEnvironmentNames,
		...(switchValue === "invited" ? [paidSignUpInvitedSecretName] : []),
	] as readonly ExtraEnvironmentName[];
	const missing = requiredNames.filter(
		(name) => presentValueOf(env, name) === undefined,
	);
	if (missing.length > 0)
		throw new Error(
			`PAID_SIGN_UP_ENABLED is set but these values are missing: ${missing.join(", ")}`,
		);
	const paid = readPaidSignUpConfig(env);
	if (paid === null)
		throw new Error("PAID_SIGN_UP_ENABLED does not name a sign-up mode");

	const secretEncryptionKey = requiredValueOf(env, "SECRET_ENCRYPTION_KEY");
	const secretKey = await importSecretEncryptionKey(secretEncryptionKey);
	const secretCipher = await createAesGcmSecretCipher(secretEncryptionKey);
	const hashCode = await createCodeHmacHasher(
		requiredValueOf(env, "CODE_HASH_KEY"),
	);
	const mailSender = sesMailSenderOf(env, now);
	const operatorEmail = requiredValueOf(env, "OPERATOR_EMAIL");
	const isInvitedEmailAllowed = (email: string) =>
		isPaidSignUpInvitedEmailAllowed(env, email);
	const paidSignUp: PaidSignUpDeps = {
		signUp: {
			verifications: new D1UserEmailVerificationRepository(db),
			termsDocumentVersions: new D1TermsDocumentVersionRepository(db),
			userTermsDocumentVersions: new D1UserTermsDocumentVersionRepository(db),
			signUpWriter: new D1TenantSignUpWriter(
				env.DB as unknown as ConstructorParameters<
					typeof D1TenantSignUpWriter
				>[0],
			),
			mailSender,
			newId: () => crypto.randomUUID(),
			newCode: sixDigitCode,
			newTenantId: () => `tenant-${crypto.randomUUID()}`,
			newUserId: () => `user-${crypto.randomUUID()}`,
			isInvitedEmailAllowed,
		},
		billing: {
			payments: new D1TenantPaymentRepository(db),
			stripeEvents: new D1TenantStripeEventRepository(db),
			checkouts: new D1TenantCheckoutSessionRepository(db),
			stripe: new StripePaymentGateway({
				fetch: (input, init) => fetch(input, init),
				secretKey: paid.stripeSecretKey,
				taxRateId: paid.plans[0]?.stripeTaxRateId,
			}),
			webhookSecret: paid.stripeWebhookSecret,
			newId: () => crypto.randomUUID(),
			appBaseUrl: paid.appBaseUrl,
			isInvitedEmailAllowed,
		},
	};
	return {
		...coreDepsOf(env, db, secretKey),
		invitedOnly: isPaidSignUpInvited(env),
		identity: {
			identityProviders: new D1TenantIdentityProviderRepository(db),
			signOnRequests: new D1TenantSignOnRequestRepository(db),
			usedSamlAssertions: new D1UsedSamlAssertionRepository(db),
			secretCipher,
			oidcGateway: createOpenIdConnectGateway((input, init) =>
				fetch(input, init),
			),
			samlGateway: new XmlCryptoSamlGateway(),
			randomToken: () => randomBase64UrlToken(32),
			pkceChallenge: pkceS256Challenge,
		},
		accountSecurity: accountSecurityOf(db, mailSender, secretKey),
		hashCode,
		paidSignUp,
		audit: {
			auditLogs: new D1TenantAuditLogRepository(db),
			dataExports: new D1TenantDataExportRepository(db),
			tenantData: new D1TenantDataRepository(db),
			objectStorage: new R2ObjectStorage(env.OBJECTS),
			newId: () => crypto.randomUUID(),
		},
		operatorErrors: {
			states: new D1OperatorErrorStateRepository(db),
			mailSender,
			operatorEmail,
		},
	};
}
