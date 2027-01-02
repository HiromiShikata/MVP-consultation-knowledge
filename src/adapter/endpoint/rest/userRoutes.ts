import { Hono, type Context } from "hono";
import type { PermissionKey } from "../../../domain/entity/Permission";
import type { Role } from "../../../domain/entity/Role";
import type { User } from "../../../domain/entity/User";
import { UserCsvImport } from "../../../domain/usecase/UserCsvImport";
import { UserInvite } from "../../../domain/usecase/UserInvite";
import { errorResponse, readJson, type createAuth } from "./auth";
import type { KnowledgeDeps } from "./restTypes";

type Auth = ReturnType<typeof createAuth>;
type Current = NonNullable<Awaited<ReturnType<Auth["authenticate"]>>>;

const USER_STATUSES = ["active", "suspended"] as const;

export function createUserRoutes(deps: KnowledgeDeps, auth: Auth) {
	const routes = new Hono();

	const authorized = async (context: Context) => {
		const current = await auth.requireAuth(context);
		if (!current)
			return { denial: errorResponse(context, "invalidCredentials", 401) };
		if (!(await auth.permitted(current, "manageUsersAndOrganizations")))
			return { denial: errorResponse(context, "forbidden") };
		return { current };
	};

	const canManageOrganization = async (
		current: Current,
		organizationId: string | null,
	) =>
		organizationId === null
			? auth.permitted(current, "manageUsersAndOrganizations")
			: auth.permittedForOrganization(
					current,
					"manageUsersAndOrganizations",
					organizationId,
				);

	const canHoldPermissionForScope = async (
		current: Current,
		permission: PermissionKey,
		role: Role,
		organizationId: string | null,
	) => {
		if (role.viewScope.kind === "wholeTenant")
			return auth.permittedWholeTenant(current, permission);
		if (role.viewScope.kind === "selectedOrganizations") {
			for (const selectedId of role.viewScope.organizationIds)
				if (
					!(await auth.permittedForOrganization(
						current,
						permission,
						selectedId,
					))
				)
					return false;
			return true;
		}
		return organizationId === null
			? auth.permittedWholeTenant(current, permission)
			: auth.permittedForOrganization(current, permission, organizationId);
	};

	const canGrantRole = async (
		current: Current,
		role: Role,
		organizationId: string | null,
	) => {
		if (role.fixed === "superAdmin") return false;
		if (role.fixed === "owner")
			return auth.isSuperAdmin(current) || isOwner(current);
		for (const permission of role.permissions)
			if (
				!(await canHoldPermissionForScope(
					current,
					permission,
					role,
					organizationId,
				))
			)
				return false;
		return true;
	};

	const canManageUser = async (current: Current, user: User) => {
		if (!(await auth.userIsSuperAdmin(user))) return true;
		return auth.isSuperAdmin(current);
	};

	const isOwner = async (current: Current) => {
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		return grants.some((grant) =>
			roles.some((role) => role.id === grant.roleId && role.fixed === "owner"),
		);
	};

	const validExperienceStartYear = (value: unknown) =>
		value === undefined ||
		value === null ||
		(typeof value === "number" &&
			Number.isInteger(value) &&
			value >= 1 &&
			value <= new Date(deps.clock.nowIso()).getUTCFullYear());
	const validPosition = (value: unknown) =>
		value === undefined || value === null || typeof value === "string";

	const userView = async (user: User, tenantId: string) => {
		const roles = await deps.roles.listByTenant(tenantId);
		const grants = await deps.grants.listByUser(user.id);
		return {
			id: user.id,
			name: user.name,
			email: user.email,
			organizationId: user.organizationId,
			position: user.position ?? null,
			experienceStartYear: user.experienceStartYear ?? null,
			status:
				user.status === "active" && user.passwordHash === null
					? "invited"
					: user.status,
			lastLoginAtIso: user.lastLoginAtIso,
			roleIds: grants
				.map((grant) => grant.roleId)
				.filter((roleId) => roles.some((role) => role.id === roleId)),
		};
	};

	routes.get("/", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const users = await deps.users.listByTenant(result.current.tenant.id);
		const roles = await deps.roles.listByTenant(result.current.tenant.id);
		const visible = [];
		for (const user of users) {
			const grants = await deps.grants.listByUser(user.id);
			const isSuperAdminUser = grants.some((grant) =>
				roles.some(
					(role) => role.id === grant.roleId && role.fixed === "superAdmin",
				),
			);
			if (isSuperAdminUser) continue;
			if (await canManageOrganization(result.current, user.organizationId))
				visible.push(await userView(user, result.current.tenant.id));
		}
		return context.json({ users: visible });
	});

	routes.get("/:id", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== result.current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (!(await canManageOrganization(result.current, user.organizationId)))
			return errorResponse(context, "forbidden");
		return context.json(await userView(user, result.current.tenant.id));
	});

	routes.post("/", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const body = await readJson(context);
		if (
			!validExperienceStartYear(body.experienceStartYear) ||
			!validPosition(body.position)
		)
			return errorResponse(context, "invalidUserProfile", 422);
		const organizationId =
			typeof body.organizationId === "string" ? body.organizationId : null;
		if (!(await canManageOrganization(result.current, organizationId)))
			return errorResponse(context, "forbidden");
		const roleIds = Array.isArray(body.roleIds) ? body.roleIds.map(String) : [];
		const roles = await deps.roles.listByTenant(result.current.tenant.id);
		for (const roleId of roleIds) {
			const role = roles.find((candidate) => candidate.id === roleId);
			if (!role) return errorResponse(context, "invalidReference", 422);
			if (!(await canGrantRole(result.current, role, organizationId)))
				return errorResponse(context, "forbidden");
		}
		const invited = await UserInvite(
			{
				users: deps.users,
				invitations: deps.invitations,
				organizations: deps.organizations,
				grants: deps.grants,
				clock: deps.clock,
				newInvitationToken: deps.newInvitationToken,
				hashToken: deps.hashToken,
			},
			{
				tenantId: result.current.tenant.id,
				email: String(body.email ?? ""),
				name: String(body.name ?? ""),
				organizationId,
				position:
					typeof body.position === "string"
						? body.position.trim() || null
						: null,
				experienceStartYear:
					typeof body.experienceStartYear === "number"
						? body.experienceStartYear
						: null,
				roleIds,
				expiresInHours: 72,
			},
		);
		if (!invited.ok) return errorResponse(context, invited.reason, 422);
		return context.json(
			{
				id: invited.userId,
				invitationPath: `/invitations/${invited.invitationToken}`,
			},
			201,
		);
	});

	routes.put("/:id", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== result.current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (!(await canManageOrganization(result.current, user.organizationId)))
			return errorResponse(context, "forbidden");
		if (!(await canManageUser(result.current, user)))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		if (
			!validExperienceStartYear(body.experienceStartYear) ||
			!validPosition(body.position)
		)
			return errorResponse(context, "invalidUserProfile", 422);
		const organizationId =
			typeof body.organizationId === "string"
				? body.organizationId
				: user.organizationId;
		if (!(await canManageOrganization(result.current, organizationId)))
			return errorResponse(context, "forbidden");
		const email = typeof body.email === "string" ? body.email : user.email;
		const existing = await deps.users.findByTenantAndEmail(
			user.tenantId,
			email,
		);
		if (existing && existing.id !== user.id)
			return errorResponse(context, "emailTaken", 409);
		user.name = typeof body.name === "string" ? body.name : user.name;
		user.email = email;
		user.organizationId = organizationId;
		if (body.position !== undefined)
			user.position =
				typeof body.position === "string" ? body.position.trim() || null : null;
		if (body.experienceStartYear !== undefined)
			user.experienceStartYear =
				typeof body.experienceStartYear === "number"
					? body.experienceStartYear
					: null;
		await deps.users.save(user);
		return context.json(await userView(user, user.tenantId));
	});

	routes.put("/:id/status", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== result.current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (!(await canManageOrganization(result.current, user.organizationId)))
			return errorResponse(context, "forbidden");
		if (!(await canManageUser(result.current, user)))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const status = USER_STATUSES.find((value) => value === body.status);
		if (!status) return errorResponse(context, "invalidStatus", 422);
		if (user.id === result.current.user.id)
			return errorResponse(context, "forbidden");
		user.status = status;
		await deps.users.save(user);
		if (status === "suspended")
			await deps.sessions.deleteOtherByUserId(user.id, "");
		return context.json(await userView(user, user.tenantId));
	});

	routes.put("/:id/grants", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const user = await deps.users.findById(context.req.param("id"));
		if (!user || user.tenantId !== result.current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (!(await canManageOrganization(result.current, user.organizationId)))
			return errorResponse(context, "forbidden");
		if (!(await canManageUser(result.current, user)))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const roleIds = Array.isArray(body.roleIds) ? body.roleIds.map(String) : [];
		const roles = await deps.roles.listByTenant(result.current.tenant.id);
		for (const roleId of roleIds) {
			const role = roles.find((candidate) => candidate.id === roleId);
			if (!role) return errorResponse(context, "invalidReference", 422);
			if (!(await canGrantRole(result.current, role, user.organizationId)))
				return errorResponse(context, "forbidden");
		}
		await deps.grants.replaceByUser(
			user.id,
			roleIds.map((roleId) => ({ userId: user.id, roleId })),
		);
		return context.json(await userView(user, user.tenantId));
	});

	routes.post("/csv", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const body = await readJson(context);
		const imported = await UserCsvImport(
			{
				users: deps.users,
				organizations: deps.organizations,
				roles: deps.roles,
				grants: deps.grants,
				invitations: deps.invitations,
				clock: deps.clock,
				newInvitationToken: deps.newInvitationToken,
				hashToken: deps.hashToken,
				isUserChangeAllowed: async (change) =>
					(change.existingUser === null ||
						(await canManageUser(result.current, change.existingUser))) &&
					(await canManageOrganization(result.current, change.organizationId)),
				isRoleGrantAllowed: (role, change) =>
					canGrantRole(result.current, role, change.organizationId),
			},
			{
				tenantId: result.current.tenant.id,
				csvText: String(body.csvText ?? ""),
			},
		);
		if (!imported.ok)
			return context.json(
				{ error: { code: "invalidCsv", errors: imported.errors } },
				422,
			);
		return context.json({
			createdCount: imported.createdCount,
			updatedCount: imported.updatedCount,
			invitationPaths: imported.invitations.map((invitation) => ({
				email: invitation.email,
				invitationPath: `/invitations/${invitation.invitationToken}`,
			})),
		});
	});

	return routes;
}
