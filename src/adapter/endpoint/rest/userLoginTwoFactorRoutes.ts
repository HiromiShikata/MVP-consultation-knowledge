import { Hono, type Context } from "hono";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { UserLoginChallengeRepository } from "../../../domain/usecase/adapter-interface/repository/UserLoginChallengeRepository";
import type { UserTwoFactorAuthenticationRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import type { UserTwoFactorDisableAttemptRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import { UserLoginTwoFactorVerify } from "../../../domain/usecase/UserLoginTwoFactorVerify";
import { errorResponse, readJson } from "./auth";
import { SESSION_COOKIE_NAME } from "./authRoutes";
import {
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";

export const LOGIN_CHALLENGE_COOKIE_NAME = "knowledge_login_challenge";

export type UserLoginTwoFactorRouteDeps = {
	users: UserRepository;
	sessions: SessionRepository;
	tenants: TenantRepository;
	challenges: UserLoginChallengeRepository;
	twoFactors: UserTwoFactorAuthenticationRepository;
	twoFactorAttempts: UserTwoFactorDisableAttemptRepository;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	newSessionToken: () => string;
	secretKey: CryptoKey | null;
	isSuperAdmin: (user: { id: string; tenantId: string }) => Promise<boolean>;
	tenantAudit?: TenantAuditRecorder;
};

function readChallengeToken(context: Context, bodyToken: unknown) {
	if (typeof bodyToken === "string" && bodyToken !== "") return bodyToken;
	return (
		(context.req.header("cookie") ?? "").match(
			new RegExp(`(?:^|;\\s*)${LOGIN_CHALLENGE_COOKIE_NAME}=([^;]+)`),
		)?.[1] ?? null
	);
}

export function createUserLoginTwoFactorRoutes(
	deps: UserLoginTwoFactorRouteDeps,
) {
	const routes = new Hono();

	routes.post("/login/two-factor", async (context) => {
		const secretKey = deps.secretKey;
		if (secretKey === null) {
			console.error(
				"two-factor login is unavailable: SECRET_ENCRYPTION_KEY is not set",
			);
			return errorResponse(context, "twoFactorKeyMissing");
		}
		const body = await readJson(context);
		const challengeToken = readChallengeToken(context, body.challengeToken);
		if (challengeToken === null)
			return errorResponse(context, "invalidCredentials", 401);
		const result = await UserLoginTwoFactorVerify(
			{
				users: deps.users,
				tenants: deps.tenants,
				sessions: deps.sessions,
				challenges: deps.challenges,
				twoFactors: deps.twoFactors,
				attempts: deps.twoFactorAttempts,
				clock: deps.clock,
				hashToken: deps.hashToken,
				newSessionToken: deps.newSessionToken,
				secretKey,
				isSuperAdmin: deps.isSuperAdmin,
				onBackupCodeUsed: async (user) => {
					if (!deps.tenantAudit) return;
					await deps.tenantAudit(
						tenantAuditEntry(context, {
							tenantId: user.tenantId,
							userId: user.id,
							action: "backupCodeUse",
							targetType: "twoFactor",
							targetId: user.id,
						}),
					);
				},
			},
			{ challengeToken, code: String(body.code ?? "") },
		);
		if (!result.ok) {
			if (result.reason === "twoFactorLocked")
				return errorResponse(context, "twoFactorLocked", 429);
			if (result.reason === "twoFactorExpired")
				return errorResponse(context, "twoFactorExpired", 410);
			return errorResponse(context, "invalidCredentials", 401);
		}
		await deps.users.recordLastLogin(result.userId, deps.clock.nowIso());
		const secure =
			new URL(context.req.url).protocol === "https:" ? " Secure;" : "";
		context.header(
			"Set-Cookie",
			`${SESSION_COOKIE_NAME}=${result.sessionToken}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=43200`,
		);
		context.header(
			"Set-Cookie",
			`${LOGIN_CHALLENGE_COOKIE_NAME}=; Max-Age=0; HttpOnly;${secure} SameSite=Lax; Path=/api`,
			{ append: true },
		);
		return context.json({ ok: true });
	});

	return routes;
}
