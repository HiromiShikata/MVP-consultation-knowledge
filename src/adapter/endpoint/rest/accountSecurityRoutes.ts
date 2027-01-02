import { Hono, type Context } from "hono";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type {
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { UserLoginChallengeRepository } from "../../../domain/usecase/adapter-interface/repository/UserLoginChallengeRepository";
import type { UserPasswordResetRepository } from "../../../domain/usecase/adapter-interface/repository/UserPasswordResetRepository";
import type { UserTwoFactorAuthenticationRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import type { UserSessionRevocationRepository } from "../../../domain/usecase/adapter-interface/repository/UserSessionRevocationRepository";
import { UserPasswordResetRequest } from "../../../domain/usecase/UserPasswordResetRequest";
import { UserPasswordResetConfirm } from "../../../domain/usecase/UserPasswordResetConfirm";
import { UserTwoFactorSetup } from "../../../domain/usecase/UserTwoFactorSetup";
import { UserTwoFactorEnable } from "../../../domain/usecase/UserTwoFactorEnable";
import { UserTwoFactorDisable } from "../../../domain/usecase/UserTwoFactorDisable";
import {
	UserTwoFactorDisableFailureRecord,
	UserTwoFactorDisableFailuresClear,
	UserTwoFactorDisableLocked,
} from "../../../domain/usecase/UserTwoFactorDisableLockout";
import type { UserTwoFactorDisableAttemptRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import { UserTwoFactorStatusGet } from "../../../domain/usecase/UserTwoFactorStatusGet";
import { createUserLoginTwoFactorRoutes } from "./userLoginTwoFactorRoutes";
import { errorResponse, readJson, type createAuth } from "./auth";
import {
	AttemptLimitReserve,
	MAIL_SEND_POLICY,
	type AttemptLimitDeps,
} from "../../../domain/usecase/AttemptLimitReserve";
import { attemptLimitResponse, clientIpOf } from "./attemptLimitResponse";
import {
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";

export type AccountSecurityRouteDeps = {
	users: UserRepository;
	sessions: SessionRepository;
	sessionRevocations: UserSessionRevocationRepository;
	tenants: TenantRepository;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	hashPassword: (value: string) => Promise<string>;
	verifyPassword: (value: string, hashed: string) => Promise<boolean>;
	newSessionToken: () => string;
	passwordResets: UserPasswordResetRepository;
	twoFactors: UserTwoFactorAuthenticationRepository;
	challenges: UserLoginChallengeRepository;
	mailSender: MailSender;
	secretKey: CryptoKey;
	issuer: string;
	newResetCode: () => string;
	appBaseUrl: string;
	newBackupCode: () => string;
	newTotpSecret: () => Uint8Array;
	requireAuth: ReturnType<typeof createAuth>["requireAuth"];
	hashCode: (value: string) => Promise<string>;
	twoFactorDisableAttempts: UserTwoFactorDisableAttemptRepository;
	isSuperAdmin: (user: { id: string; tenantId: string }) => Promise<boolean>;
	tenantAudit?: TenantAuditRecorder;
	attemptLimit?: AttemptLimitDeps;
};

export function createAccountSecurityRoutes(deps: AccountSecurityRouteDeps) {
	const routes = new Hono();
	const resetDependencies = () => ({
		users: deps.users,
		passwordResets: deps.passwordResets,
		mailSender: deps.mailSender,
		clock: deps.clock,
		newResetCode: deps.newResetCode,
		hashToken: deps.hashCode,
		appBaseUrl: deps.appBaseUrl,
	});
	const twoFactorDependencies = () => ({
		twoFactors: deps.twoFactors,
		secretKey: deps.secretKey,
		clock: deps.clock,
		hashToken: deps.hashToken,
	});

	routes.post("/password-reset", async (context) => {
		const body = await readJson(context);
		if (deps.attemptLimit) {
			const decision = await AttemptLimitReserve(
				deps.attemptLimit,
				MAIL_SEND_POLICY,
				[clientIpOf(context)],
			);
			if (!decision.ok) return attemptLimitResponse(context, decision);
		}
		await UserPasswordResetRequest(resetDependencies(), {
			email: String(body.email ?? ""),
		});
		return context.json({ ok: true });
	});

	routes.post("/password-reset/confirm", async (context) => {
		const body = await readJson(context);
		const newPassword = String(body.newPassword ?? "");
		if (newPassword.length < 8)
			return errorResponse(context, "passwordTooShort");
		const email = String(body.email ?? "");
		const result = await UserPasswordResetConfirm(
			{
				users: deps.users,
				passwordResets: deps.passwordResets,
				sessionRevocations: deps.sessionRevocations,
				clock: deps.clock,
				hashToken: deps.hashCode,
				hashPassword: deps.hashPassword,
			},
			{
				email,
				code: String(body.code ?? ""),
				newPassword,
			},
		);
		if (!result.ok) return errorResponse(context, "invalidCredentials", 401);
		if (deps.tenantAudit) {
			const [user] = (await deps.users.findAllByEmail(email)).filter(
				(candidate) => candidate.status === "active",
			);
			if (user)
				await deps.tenantAudit(
					tenantAuditEntry(context, {
						tenantId: user.tenantId,
						userId: user.id,
						action: "passwordReset",
						targetType: "user",
						targetId: user.id,
					}),
				);
		}
		return context.json({ ok: true });
	});

	const recordTwoFactorAudit = async (
		context: Context,
		user: { id: string; tenantId: string },
		action: "twoFactorEnable" | "twoFactorDisable",
	) => {
		if (!deps.tenantAudit) return;
		await deps.tenantAudit(
			tenantAuditEntry(context, {
				tenantId: user.tenantId,
				userId: user.id,
				action,
				targetType: "twoFactor",
				targetId: user.id,
			}),
		);
	};

	routes.get("/me/two-factor", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return context.json(
			await UserTwoFactorStatusGet(
				{ twoFactors: deps.twoFactors },
				{ userId: current.user.id },
			),
		);
	});

	routes.post("/me/two-factor/setup", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const result = await UserTwoFactorSetup(
			{
				...twoFactorDependencies(),
				newTotpSecret: deps.newTotpSecret,
			},
			{
				userId: current.user.id,
				issuer: deps.issuer,
				accountName: current.user.email,
			},
		);
		if (!result.ok) return errorResponse(context, result.reason);
		return context.json({ otpAuthUri: result.otpAuthUri });
	});

	routes.post("/me/two-factor/enable", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		const result = await UserTwoFactorEnable(
			{
				...twoFactorDependencies(),
				newBackupCode: deps.newBackupCode,
			},
			{ userId: current.user.id, code: String(body.code ?? "") },
		);
		if (!result.ok) {
			if (result.reason === "invalidCode")
				return errorResponse(context, "invalidCredentials", 401);
			return errorResponse(context, result.reason);
		}
		await recordTwoFactorAudit(context, current.user, "twoFactorEnable");
		return context.json({ backupCodes: result.backupCodes });
	});

	routes.post("/me/two-factor/disable", async (context) => {
		const current = await deps.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const lockout = {
			attempts: deps.twoFactorDisableAttempts,
			clock: deps.clock,
		};
		if (await UserTwoFactorDisableLocked(lockout, current.user.id))
			return errorResponse(context, "twoFactorDisableLocked");
		const body = await readJson(context);
		const result = await UserTwoFactorDisable(
			{
				...twoFactorDependencies(),
				users: deps.users,
				verifyPassword: deps.verifyPassword,
			},
			{
				userId: current.user.id,
				password: String(body.password ?? ""),
				code: String(body.code ?? ""),
			},
		);
		if (!result.ok) {
			if (result.reason === "invalidCredentials")
				await UserTwoFactorDisableFailureRecord(lockout, current.user.id);
			return errorResponse(context, result.reason);
		}
		await UserTwoFactorDisableFailuresClear(lockout, current.user.id);
		await recordTwoFactorAudit(context, current.user, "twoFactorDisable");
		return context.json({ ok: true });
	});

	routes.route(
		"/",
		createUserLoginTwoFactorRoutes({
			users: deps.users,
			sessions: deps.sessions,
			tenants: deps.tenants,
			challenges: deps.challenges,
			twoFactors: deps.twoFactors,
			twoFactorAttempts: deps.twoFactorDisableAttempts,
			clock: deps.clock,
			hashToken: deps.hashToken,
			newSessionToken: deps.newSessionToken,
			secretKey: deps.secretKey,
			isSuperAdmin: deps.isSuperAdmin,
			tenantAudit: deps.tenantAudit,
		}),
	);

	return routes;
}
