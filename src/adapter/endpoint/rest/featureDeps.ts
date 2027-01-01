import type { AttemptLimitRepository } from "../../../domain/usecase/adapter-interface/repository/AttemptLimitRepository";
import type { PaidPlan } from "../../config/paidSignUpConfig";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import type {
	OpenIdConnectGateway,
	SecretCipher,
} from "../../../domain/usecase/adapter-interface/identityPorts";
import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import type { TenantContractRepository } from "../../../domain/usecase/adapter-interface/repository/TenantContractRepository";
import type { TenantDataExportRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataExportRepository";
import type { TenantDataRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import type { TenantIdentityProviderRepository } from "../../../domain/usecase/adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantPaymentRepository } from "../../../domain/usecase/adapter-interface/repository/TenantPaymentRepository";
import type { TenantSignOnRequestRepository } from "../../../domain/usecase/adapter-interface/repository/TenantSignOnRequestRepository";
import type { TenantSignUpWriter } from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import type { TenantCheckoutSessionRepository } from "../../../domain/usecase/adapter-interface/repository/TenantCheckoutSessionRepository";
import type { TenantStripeEventRepository } from "../../../domain/usecase/adapter-interface/repository/TenantStripeEventRepository";
import type { TenantMonthlyUsageRepository } from "../../../domain/usecase/adapter-interface/repository/TenantMonthlyUsageRepository";
import type { TermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/TermsDocumentVersionRepository";
import type { UsedSamlAssertionRepository } from "../../../domain/usecase/adapter-interface/repository/UsedSamlAssertionRepository";
import type { UserEmailVerificationRepository } from "../../../domain/usecase/adapter-interface/repository/UserEmailVerificationRepository";
import type { UserLoginChallengeRepository } from "../../../domain/usecase/adapter-interface/repository/UserLoginChallengeRepository";
import type { UserPasswordResetRepository } from "../../../domain/usecase/adapter-interface/repository/UserPasswordResetRepository";
import type { UserSessionRevocationRepository } from "../../../domain/usecase/adapter-interface/repository/UserSessionRevocationRepository";
import type { UserTermsDocumentVersionRepository } from "../../../domain/usecase/adapter-interface/repository/UserTermsDocumentVersionRepository";
import type { UserTwoFactorAuthenticationRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import type { UserTwoFactorDisableAttemptRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import type { OperatorErrorStateRepository } from "../../../domain/usecase/adapter-interface/repository/OperatorErrorStateRepository";

export type PaidSignUpDeps = {
	signUp: {
		verifications: UserEmailVerificationRepository;
		termsDocumentVersions: TermsDocumentVersionRepository;
		userTermsDocumentVersions: UserTermsDocumentVersionRepository;
		signUpWriter: TenantSignUpWriter;
		mailSender: MailSender;
		newId: () => string;
		newCode: () => string;
		newTenantId: () => string;
		newUserId: () => string;
		isInvitedEmailAllowed?: (email: string) => boolean;
	};
	billing: {
		payments: TenantPaymentRepository;
		stripeEvents: TenantStripeEventRepository;
		checkouts: TenantCheckoutSessionRepository;
		stripe: StripeGateway;
		webhookSecret: string;
		newId: () => string;
		appBaseUrl: string;
		isInvitedEmailAllowed?: (email: string) => boolean;
	};
};

export type KnowledgeCoreDeps = {
	contracts: TenantContractRepository;
	monthlyUsages: TenantMonthlyUsageRepository;
	plans: PaidPlan[];
	secretKey?: CryptoKey;
};

export type KnowledgePaidDeps = {
	invitedOnly?: boolean;
	identity: {
		identityProviders: TenantIdentityProviderRepository;
		signOnRequests: TenantSignOnRequestRepository;
		usedSamlAssertions: UsedSamlAssertionRepository;
		secretCipher: SecretCipher;
		oidcGateway: OpenIdConnectGateway;
		samlGateway: SamlGateway;
		randomToken: () => string;
		pkceChallenge: (codeVerifier: string) => Promise<string>;
	};
	accountSecurity: {
		sessionRevocations: UserSessionRevocationRepository;
		passwordResets: UserPasswordResetRepository;
		twoFactors: UserTwoFactorAuthenticationRepository;
		challenges: UserLoginChallengeRepository;
		mailSender: MailSender;
		secretKey: CryptoKey;
		issuer: string;
		verifyPassword: (value: string, hashed: string) => Promise<boolean>;
		hashPassword: (value: string) => Promise<string>;
		newResetCode: () => string;
		appBaseUrl: string;
		newBackupCode: () => string;
		newTotpSecret: () => Uint8Array;
		twoFactorDisableAttempts: UserTwoFactorDisableAttemptRepository;
	};
	hashCode: (value: string) => Promise<string>;
	attemptLimits: AttemptLimitRepository;
	paidSignUp: PaidSignUpDeps | null;
	audit: {
		auditLogs: TenantAuditLogRepository;
		dataExports: TenantDataExportRepository;
		tenantData: TenantDataRepository;
		objectStorage: ObjectStorage;
		newId: () => string;
	};
	operatorErrors: {
		states: OperatorErrorStateRepository;
		mailSender: MailSender;
		operatorEmail: string;
	};
};

export type KnowledgeExtraDeps = KnowledgeCoreDeps & Partial<KnowledgePaidDeps>;

export type KnowledgePaidExtraDeps = KnowledgeCoreDeps & KnowledgePaidDeps;

export function paidDepsOf(
	extra: KnowledgeExtraDeps,
): KnowledgePaidExtraDeps | null {
	return extra.paidSignUp != null ? (extra as KnowledgePaidExtraDeps) : null;
}
