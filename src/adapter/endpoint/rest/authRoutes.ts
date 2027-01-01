import { Hono } from "hono";
import { UserLogin } from "../../../domain/usecase/UserLogin";
import { UserLogout } from "../../../domain/usecase/UserLogout";
import { TenantAuditLogRecord } from "../../../domain/usecase/TenantAuditLogRecord";
import { allowLoginAttempt, RateLimitUnavailableError } from "./loginRateLimit";
import { createAuth, errorResponse, readCookieToken, readJson } from "./auth";
import type { KnowledgeDeps } from "./restTypes";

export const SESSION_COOKIE_NAME = "knowledge_session";

export function createAuthRoutes(deps: KnowledgeDeps) {
	const routes = new Hono();
	const auth = createAuth(deps);

	routes.post("/login", async (context) => {
		const body = await readJson(context);
		let allowed: boolean;
		try {
			allowed = await allowLoginAttempt(
				deps.loginRateLimits,
				context.req.header("cf-connecting-ip") ?? "unknown",
				String(body.email ?? ""),
			);
		} catch (error) {
			if (error instanceof RateLimitUnavailableError)
				return errorResponse(context, "loginRateLimitUnavailable", 503);
			throw error;
		}
		if (!allowed) return errorResponse(context, "tooManyLoginAttempts", 429);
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
			},
			{
				email: String(body.email ?? ""),
				password: String(body.password ?? ""),
			},
		);
		if (!result.ok) return errorResponse(context, result.reason);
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
