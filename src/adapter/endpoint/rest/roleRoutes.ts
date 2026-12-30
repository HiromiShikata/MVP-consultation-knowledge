import { Hono, type Context } from "hono";
import type { Role, RoleViewScope } from "../../../domain/entity/Role";
import { RoleCreate } from "../../../domain/usecase/RoleCreate";
import { RoleDelete } from "../../../domain/usecase/RoleDelete";
import { RoleUpdate } from "../../../domain/usecase/RoleUpdate";
import { errorResponse, readJson, type createAuth } from "./auth";
import type { KnowledgeDeps } from "./restTypes";

type Auth = ReturnType<typeof createAuth>;

export function parseViewScope(value: unknown): RoleViewScope | null {
	if (typeof value !== "object" || value === null) return null;
	const scope = value as Record<string, unknown>;
	switch (scope.kind) {
		case "ownConsultations":
		case "belongingOrganization":
		case "wholeTenant":
			return { kind: scope.kind };
		case "selectedOrganizations":
			return {
				kind: "selectedOrganizations",
				organizationIds: Array.isArray(scope.organizationIds)
					? scope.organizationIds.map(String)
					: [],
				includeChildren: scope.includeChildren === true,
			};
		default:
			return null;
	}
}

const roleJson = (role: Role) => ({
	id: role.id,
	name: role.name,
	fixed: role.fixed,
	permissions: role.permissions,
	viewScope: role.viewScope,
});

export function createRoleRoutes(deps: KnowledgeDeps, auth: Auth) {
	const routes = new Hono();

	const authorized = async (
		context: Context,
		permissions: Array<
			"manageTenantSettings" | "manageUsersAndOrganizations"
		> = ["manageTenantSettings"],
	) => {
		const current = await auth.requireAuth(context);
		if (!current)
			return { denial: errorResponse(context, "invalidCredentials", 401) };
		if (
			!(
				await Promise.all(
					permissions.map((permission) => auth.permitted(current, permission)),
				)
			).some(Boolean)
		)
			return { denial: errorResponse(context, "forbidden") };
		return { tenantId: current.tenant.id };
	};

	routes.get("/", async (context) => {
		const result = await authorized(context, [
			"manageTenantSettings",
			"manageUsersAndOrganizations",
		]);
		if ("denial" in result) return result.denial;
		const roles = await deps.roles.listByTenant(result.tenantId);
		return context.json({ roles: roles.map(roleJson) });
	});

	routes.get("/:id", async (context) => {
		const result = await authorized(context, [
			"manageTenantSettings",
			"manageUsersAndOrganizations",
		]);
		if ("denial" in result) return result.denial;
		const role = await deps.roles.findById(context.req.param("id"));
		if (!role || role.tenantId !== result.tenantId)
			return errorResponse(context, "notFound", 404);
		return context.json(roleJson(role));
	});

	routes.post("/", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const body = await readJson(context);
		const viewScope = parseViewScope(body.viewScope);
		if (!viewScope) return errorResponse(context, "viewScopeInvalid", 422);
		const created = await RoleCreate(
			{ roles: deps.roles },
			{
				tenantId: result.tenantId,
				name: String(body.name ?? ""),
				permissions: Array.isArray(body.permissions)
					? body.permissions.map(String)
					: [],
				viewScope,
			},
		);
		if (!created.ok) return errorResponse(context, created.reason, 422);
		return context.json({ ok: true, id: created.role.id }, 201);
	});

	routes.put("/:id", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const body = await readJson(context);
		const viewScope = parseViewScope(body.viewScope);
		if (!viewScope) return errorResponse(context, "viewScopeInvalid", 422);
		const updated = await RoleUpdate(
			{ roles: deps.roles },
			{
				tenantId: result.tenantId,
				roleId: context.req.param("id"),
				name: String(body.name ?? ""),
				permissions: Array.isArray(body.permissions)
					? body.permissions.map(String)
					: [],
				viewScope,
			},
		);
		if (!updated.ok)
			return errorResponse(
				context,
				updated.reason,
				updated.reason === "notFound" ? 404 : 422,
			);
		return context.json({ ok: true });
	});

	routes.delete("/:id", async (context) => {
		const result = await authorized(context);
		if ("denial" in result) return result.denial;
		const deleted = await RoleDelete(
			{ roles: deps.roles, grants: deps.grants },
			{ tenantId: result.tenantId, roleId: context.req.param("id") },
		);
		if (!deleted.ok)
			return errorResponse(
				context,
				deleted.reason,
				deleted.reason === "notFound" ? 404 : 409,
			);
		return context.body(null, 204);
	});

	return routes;
}
