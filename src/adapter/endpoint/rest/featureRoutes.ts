import type { Hono } from "hono";
import type { TenantDataExport } from "../../../domain/entity/TenantDataExport";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { TenantMonthlyUsageGate } from "../../../domain/usecase/tenantMonthlyUsageLimit";
import { OperatorErrorNotify } from "../../../domain/usecase/OperatorErrorNotify";
import { TenantContractStart } from "../../../domain/usecase/TenantContractStart";
import { userHasAgreedCurrentTerms } from "../../../domain/usecase/userHasAgreedCurrentTerms";
import { createAccountSecurityRoutes } from "./accountSecurityRoutes";
import type { createAuth } from "./auth";
import {
	createBillingRoutes,
	createStripeWebhookRoutes,
} from "./billingRoutes";
import { createIdentityProviderRoutes } from "./identityProviderRoutes";
import { createOperatorErrorHandler } from "./operatorErrorHandler";
import { createPlanRoutes } from "./planRoutes";
import { operatorProviderFailureReporter } from "./providerFailure";
import {
	type KnowledgeExtraDeps,
	type KnowledgePaidDeps,
	paidDepsOf,
} from "./featureDeps";
import type { KnowledgeDeps } from "./restTypes";
import { createSignUpRoutes } from "./signUpRoutes";
import { createSsoRoutes } from "./ssoRoutes";
import { createTenantAuditRecorder } from "./tenantAuditRecorder";
import { createTenantDataExportRoutes } from "./tenantDataExportRoutes";
import { createTenantUsageRoutes } from "./tenantUsageRoutes";
import { createTermsDocumentRoutes } from "./termsDocumentRoutes";
import { createUserLoginTwoFactorRoutes } from "./userLoginTwoFactorRoutes";

/** Tells the operator once that a data export failed repeatedly. */
export const tenantDataExportFailureNotifier =
	(operatorErrors: KnowledgePaidDeps["operatorErrors"], clock: Clock) =>
	(error: Error, dataExport: TenantDataExport) =>
		OperatorErrorNotify(operatorErrors, {
			method: "JOB",
			routePath: "tenant-data-export",
			status: 500,
			error,
			occurredAtIso: clock.nowIso(),
			detail: `export ${dataExport.id}`,
		});

export function tenantUsageGateOf(
	extra: KnowledgeExtraDeps | undefined,
): TenantMonthlyUsageGate | undefined {
	if (extra === undefined) return undefined;
	const plan = extra.plans[0];
	return {
		monthlyUsages: extra.monthlyUsages,
		hasContract: async (tenantId) =>
			(await extra.contracts.findByTenantId(tenantId)) !== null,
		limit: plan
			? {
					recordingSeconds: plan.monthlyRecordingMinutes * 60,
					questionCount: plan.monthlyQuestionCount,
				}
			: null,
	};
}

export function mountFeatureRoutes(
	app: Hono,
	deps: KnowledgeDeps,
	auth: ReturnType<typeof createAuth>,
	extra: KnowledgeExtraDeps | undefined,
) {
	const paid = extra === undefined ? null : paidDepsOf(extra);

	app.get("/api/auth/config", (context) =>
		context.json({
			paidSignUpEnabled: paid !== null,
			passwordResetEnabled: extra?.accountSecurity !== undefined,
		}),
	);
	if (extra === undefined) return;

	const tenantAudit =
		paid === null
			? undefined
			: createTenantAuditRecorder({
					auditLogs: paid.audit.auditLogs,
					clock: deps.clock,
					newId: paid.audit.newId,
				});

	if (extra.accountSecurity !== undefined) {
		const security = extra.accountSecurity;
		const hashCode = extra.hashCode;
		if (hashCode === undefined)
			throw new Error("hashCode is required with accountSecurity");
		app.route(
			"/api",
			createAccountSecurityRoutes({
				tenantAudit,
				users: deps.users,
				sessions: deps.sessions,
				sessionRevocations: security.sessionRevocations,
				tenants: deps.tenants,
				clock: deps.clock,
				hashToken: deps.hashToken,
				hashPassword: security.hashPassword,
				verifyPassword: security.verifyPassword,
				newSessionToken: deps.newSessionToken,
				passwordResets: security.passwordResets,
				twoFactors: security.twoFactors,
				challenges: security.challenges,
				mailSender: security.mailSender,
				secretKey: security.secretKey,
				issuer: security.issuer,
				newResetCode: security.newResetCode,
				appBaseUrl: security.appBaseUrl,
				newBackupCode: security.newBackupCode,
				newTotpSecret: security.newTotpSecret,
				requireAuth: auth.requireAuth,
				hashCode,
				attemptLimit:
					paid === null
						? undefined
						: {
								repository: paid.attemptLimits,
								clock: deps.clock,
								hashCode,
							},
				twoFactorDisableAttempts: security.twoFactorDisableAttempts,
				isSuperAdmin: auth.userIsSuperAdmin,
			}),
		);
		app.route(
			"/api",
			createUserLoginTwoFactorRoutes({
				users: deps.users,
				sessions: deps.sessions,
				tenants: deps.tenants,
				challenges: security.challenges,
				twoFactors: security.twoFactors,
				clock: deps.clock,
				hashToken: deps.hashToken,
				newSessionToken: deps.newSessionToken,
				secretKey: security.secretKey,
				twoFactorAttempts: security.twoFactorDisableAttempts,
				isSuperAdmin: auth.userIsSuperAdmin,
			}),
		);
	}

	if (paid === null) return;
	const { paidSignUp } = paid;
	if (paidSignUp === null) return;

	const recordAudit = createTenantAuditRecorder({
		auditLogs: paid.audit.auditLogs,
		clock: deps.clock,
		newId: paid.audit.newId,
	});
	app.onError(
		createOperatorErrorHandler({
			clock: deps.clock,
			operator: paid.operatorErrors,
		}),
	);

	app.route("/api", createPlanRoutes({ plans: extra.plans }));
	app.route(
		"/api",
		createTermsDocumentRoutes({
			clock: deps.clock,
			termsDocumentVersions: paidSignUp.signUp.termsDocumentVersions,
		}),
	);
	app.route(
		"/api",
		createSignUpRoutes({
			attemptLimit: {
				repository: paid.attemptLimits,
				clock: deps.clock,
				hashCode: paid.hashCode,
			},
			auth,
			clock: deps.clock,
			sessions: deps.sessions,
			verifications: paidSignUp.signUp.verifications,
			tenants: deps.tenants,
			signUpWriter: paidSignUp.signUp.signUpWriter,
			termsDocumentVersions: paidSignUp.signUp.termsDocumentVersions,
			userTermsDocumentVersions: paidSignUp.signUp.userTermsDocumentVersions,
			contracts: {
				start: (tenantId) =>
					TenantContractStart({ contracts: extra.contracts }, tenantId),
			},
			mailSender: paidSignUp.signUp.mailSender,
			recordAudit,
			newId: paidSignUp.signUp.newId,
			newCode: paidSignUp.signUp.newCode,
			newTenantId: paidSignUp.signUp.newTenantId,
			newUserId: paidSignUp.signUp.newUserId,
			isInvitedEmailAllowed: paidSignUp.signUp.isInvitedEmailAllowed,
			newSessionToken: deps.newSessionToken,
			hashToken: deps.hashToken,
			hashCode: paid.hashCode,
			hashPassword: deps.hashPassword,
		}),
	);
	app.route(
		"/api",
		createBillingRoutes(
			{
				tenantAudit: recordAudit,
				contracts: extra.contracts,
				checkouts: paidSignUp.billing.checkouts,
				payments: paidSignUp.billing.payments,
				monthlyUsages: extra.monthlyUsages,
				plans: extra.plans,
				stripe: paidSignUp.billing.stripe,
				clock: deps.clock,
				newId: paidSignUp.billing.newId,
				userHasAgreedCurrentTerms: (userId) =>
					userHasAgreedCurrentTerms(
						{
							termsDocumentVersions: paidSignUp.signUp.termsDocumentVersions,
							userTermsDocumentVersions:
								paidSignUp.signUp.userTermsDocumentVersions,
						},
						userId,
						deps.clock.nowIso(),
					),
				requirePermission: async (context, key) =>
					auth.permitted(await auth.authenticate(context), key),
				appBaseUrl: paidSignUp.billing.appBaseUrl,
				isInvitedEmailAllowed: paidSignUp.billing.isInvitedEmailAllowed,
			},
			auth,
		),
	);
	app.route(
		"/api",
		createStripeWebhookRoutes({
			tenantAudit: recordAudit,
			webhookSecret: paidSignUp.billing.webhookSecret,
			contracts: extra.contracts,
			checkouts: paidSignUp.billing.checkouts,
			payments: paidSignUp.billing.payments,
			stripeEvents: paidSignUp.billing.stripeEvents,
			stripe: paidSignUp.billing.stripe,
			notifyOperator: (error) =>
				OperatorErrorNotify(paid.operatorErrors, {
					method: "POST",
					routePath: "/api/stripe/webhook",
					error,
					occurredAtIso: deps.clock.nowIso(),
				}),
			clock: deps.clock,
			waitMilliseconds: (milliseconds) =>
				new Promise((resolve) => setTimeout(resolve, milliseconds)),
		}),
	);
	app.route(
		"/api",
		createSsoRoutes({
			tenantAudit: recordAudit,
			reportProviderFailure: operatorProviderFailureReporter(
				paid.operatorErrors,
				deps.clock,
			),
			identityProviders: paid.identity.identityProviders,
			signOnRequests: paid.identity.signOnRequests,
			usedAssertions: paid.identity.usedSamlAssertions,
			tenants: deps.tenants,
			users: deps.users,
			sessions: deps.sessions,
			secretCipher: paid.identity.secretCipher,
			oidcGateway: paid.identity.oidcGateway,
			samlGateway: paid.identity.samlGateway,
			clock: deps.clock,
			newSessionToken: deps.newSessionToken,
			randomToken: paid.identity.randomToken,
			hashToken: deps.hashToken,
			pkceChallenge: paid.identity.pkceChallenge,
		}),
	);
	app.route(
		"/api",
		createIdentityProviderRoutes({
			identityProviders: paid.identity.identityProviders,
			secretCipher: paid.identity.secretCipher,
			clock: deps.clock,
			requirePermission: async (context, permission) => {
				const current = await auth.authenticate(context);
				if (!current) return { ok: false, reason: "unauthenticated" };
				if (!(await auth.permitted(current, permission)))
					return { ok: false, reason: "forbidden" };
				return { ok: true, tenantId: current.tenant.id };
			},
		}),
	);
	app.route(
		"/api",
		createTenantUsageRoutes({
			...deps,
			tenantUsage: tenantUsageGateOf(extra),
		}),
	);
	app.route(
		"/api",
		createTenantDataExportRoutes({
			auditLogs: paid.audit.auditLogs,
			contracts: extra.contracts,
			dataExports: paid.audit.dataExports,
			tenantData: paid.audit.tenantData,
			objectStorage: paid.audit.objectStorage,
			clock: deps.clock,
			newId: paid.audit.newId,
			notifyFailure: tenantDataExportFailureNotifier(
				paid.operatorErrors,
				deps.clock,
			),
			authorize: async (context) => {
				const current = await auth.authenticate(context);
				if (!current) return { status: "unauthenticated" };
				if (!(await auth.permitted(current, "exportTenantData")))
					return { status: "forbidden" };
				return {
					status: "ok",
					userId: current.user.id,
					tenantId: current.tenant.id,
				};
			},
		}),
	);
}
