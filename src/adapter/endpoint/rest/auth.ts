import type { Context } from "hono";
import type { PermissionKey } from "../../../domain/entity/Permission";
import { RoleViewsOrganization } from "../../../domain/usecase/RoleViewsOrganization";
import type { KnowledgeDeps, ErrorCode, PublicUser } from "./restTypes";
import { ERROR_STATUS } from "./restTypes";

type RestContext = Context;

export function errorResponse(
	context: RestContext,
	code: ErrorCode,
	status = ERROR_STATUS[code] ?? 400,
) {
	return context.json({ error: { code } }, status);
}

export function publicUser(user: PublicUser): PublicUser {
	return {
		id: user.id,
		tenantId: user.tenantId,
		name: user.name,
		email: user.email,
		organizationId: user.organizationId,
		status: user.status,
	};
}

export function readCookieToken(context: RestContext): string | null {
	const cookie = context.req.header("cookie") ?? "";
	const match = cookie.match(/(?:^|;\s*)knowledge_session=([^;]+)/);
	return match?.[1] ?? null;
}

export async function readJson(
	context: RestContext,
): Promise<Record<string, unknown>> {
	try {
		return await context.req.json<Record<string, unknown>>();
	} catch {
		return {};
	}
}

export function createAuth(deps: KnowledgeDeps) {
	async function authenticate(context: RestContext) {
		const token = readCookieToken(context);
		if (!token) return null;

		const session = await deps.sessions.findByTokenHash(
			await deps.hashToken(token),
		);
		if (!session || session.expiresAtIso <= deps.clock.nowIso()) return null;

		const user = await deps.users.findById(session.userId);
		if (!user || user.tenantId !== session.tenantId) return null;

		const tenant =
			(await deps.tenants.list()).find((row) => row.id === session.tenantId) ??
			null;
		if (!tenant || user.status === "suspended") return null;
		if (tenant.status === "stopped" && !(await userIsSuperAdmin(user)))
			return null;
		return { user, session, tenant };
	}

	async function userIsSuperAdmin(user: { id: string; tenantId: string }) {
		const roles = await deps.roles.listByTenant(user.tenantId);
		const grants = await deps.grants.listByUser(user.id);
		return grants.some((grant) =>
			roles.some(
				(role) => role.id === grant.roleId && role.fixed === "superAdmin",
			),
		);
	}

	async function requireAuth(context: RestContext) {
		const current = await authenticate(context);
		if (!current) {
			errorResponse(context, "invalidCredentials", 401);
			return null;
		}
		return current;
	}

	async function permitted(
		current: Awaited<ReturnType<typeof authenticate>>,
		permission: PermissionKey,
	) {
		if (!current) return false;
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		return grants.some((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					(role.fixed === "owner" || role.permissions.includes(permission)),
			),
		);
	}

	async function permittedForOrganization(
		current: Awaited<ReturnType<typeof authenticate>>,
		permission: PermissionKey,
		organizationId: string,
	) {
		if (!current) return false;
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		return grants.some((grant) => {
			const role = roles.find((candidate) => candidate.id === grant.roleId);
			if (!role) return false;
			if (role.fixed !== "owner" && !role.permissions.includes(permission))
				return false;
			return RoleViewsOrganization({
				scope: role.fixed === null ? role.viewScope : { kind: "wholeTenant" },
				organizationId,
				ownOrganizationId: current.user.organizationId,
				organizations,
			});
		});
	}

	async function permittedWholeTenant(
		current: Awaited<ReturnType<typeof authenticate>>,
		permission: PermissionKey,
	) {
		if (!current) return false;
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		return grants.some((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					(role.fixed === "owner" ||
						(role.permissions.includes(permission) &&
							role.viewScope.kind === "wholeTenant")),
			),
		);
	}

	async function isSuperAdmin(
		current: Awaited<ReturnType<typeof authenticate>>,
	) {
		if (!current) return false;
		return userIsSuperAdmin(current.user);
	}

	async function invalidateOtherSessions(
		userId: string,
		currentTokenHash: string,
	) {
		await deps.sessions.deleteOtherByUserId(userId, currentTokenHash);
	}

	return {
		authenticate,
		requireAuth,
		permitted,
		permittedForOrganization,
		permittedWholeTenant,
		isSuperAdmin,
		userIsSuperAdmin,
		invalidateOtherSessions,
	};
}
