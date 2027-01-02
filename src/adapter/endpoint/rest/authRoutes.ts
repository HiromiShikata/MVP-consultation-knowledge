import { Hono } from "hono";
import { UserLogin } from "../../../domain/usecase/UserLogin";
import { UserLogout } from "../../../domain/usecase/UserLogout";
import { TenantAuditLogRecord } from "../../../domain/usecase/TenantAuditLogRecord";
import { createAuth, errorResponse, readCookieToken, readJson } from "./auth";
import {
	AttemptLimitRelease,
	AttemptLimitReserve,
	LOGIN_ATTEMPT_POLICY,
	type AttemptLimitDeps,
} from "../../../domain/usecase/AttemptLimitReserve";
import { attemptLimitResponse, clientIpOf } from "./attemptLimitResponse";
import type { KnowledgeDeps } from "./restTypes";
import {
	UserLoginChallengeCreate,
	type LoginChallengeDependencies,
} from "../../../domain/usecase/UserLoginChallengeCreate";

export const SESSION_COOKIE_NAME = "knowledge_session";

export function createAuthRoutes(
	deps: KnowledgeDeps & {
		loginChallenge?: LoginChallengeDependencies;
		attemptLimit?: AttemptLimitDeps;
	},
) {
	const routes = new Hono();
	const auth = createAuth(deps);

	routes.post("/login", async (context) => {
		const body = await readJson(context);
		const attemptKeyParts = [
			String(body.email ?? "")
				.trim()
				.toLowerCase(),
			clientIpOf(context),
		];
		const attemptDecision = deps.attemptLimit
			? await AttemptLimitReserve(
					deps.attemptLimit,
					LOGIN_ATTEMPT_POLICY,
					attemptKeyParts,
				)
			: null;
		if (attemptDecision && !attemptDecision.ok)
			return attemptLimitResponse(context, attemptDecision);
		const result = await UserLogin(
			{
				users: deps.users,
				sessions: deps.sessions,
				tenants: deps.tenants,
				clock: deps.clock,
				newSessionToken: deps.newSessionToken,
				hashToken: deps.hashToken,
				verifyPassword: deps.verifyPassword,
				isSuperAdmin: auth.userIsSuperAdmin,
				secondFactorChallenge: deps.loginChallenge
					? (user) =>
							UserLoginChallengeCreate(
								deps.loginChallenge as LoginChallengeDependencies,
								user.id,
								user.tenantId,
							)
					: undefined,
			},
			{
				email: String(body.email ?? ""),
				password: String(body.password ?? ""),
			},
		);
		if (!result.ok) return errorResponse(context, result.reason);
		if (deps.attemptLimit && attemptDecision?.ok)
			await AttemptLimitRelease(
				deps.attemptLimit,
				LOGIN_ATTEMPT_POLICY,
				attemptKeyParts,
				attemptDecision.windowStartIso,
			);
		if ("challengeToken" in result)
			return context.json({
				ok: true,
				twoFactorRequired: true,
				challengeToken: result.challengeToken,
			});
		await deps.users.recordLastLogin(result.userId, deps.clock.nowIso());
		const user = await deps.users.findById(result.userId);
		if (user)
			await TenantAuditLogRecord(
				{
					auditLogs: deps.auditLogs,
					clock: deps.clock,
					newId: deps.newSessionToken,
				},
				{
					tenantId: user.tenantId,
					userId: user.id,
					action: "login",
					targetType: "session",
					targetId: null,
					clientIp: context.req.header("cf-connecting-ip") ?? null,
				},
			);
		context.header(
			"Set-Cookie",
			`${SESSION_COOKIE_NAME}=${result.sessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`,
		);
		return context.json({ ok: true });
	});

	routes.post("/logout", async (context) => {
		const token = readCookieToken(context);
		if (token) {
			await UserLogout(
				{ sessions: deps.sessions, hashToken: deps.hashToken },
				{ sessionToken: token },
			);
		}
		context.header(
			"Set-Cookie",
			`${SESSION_COOKIE_NAME}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax; Path=/`,
		);
		return context.body(null, 204);
	});

	return routes;
}
