import { Hono } from "hono";
import {
	OrganizationCsvImport,
	type OrganizationPlacement,
} from "../../../domain/usecase/OrganizationCsvImport";
import { OrganizationSave } from "../../../domain/usecase/OrganizationSave";
import { readJson } from "./auth";
import { errorResponse } from "./auth";
import type { KnowledgeDeps } from "./restTypes";
export function createOrganizationRoutes(
	deps: KnowledgeDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	type Current = NonNullable<Awaited<ReturnType<typeof auth.requireAuth>>>;
	const routes = new Hono();

	const canChangePlacement = async (
		current: Current,
		placement: OrganizationPlacement,
	) => {
		const structureChanged = placement.parentId !== placement.currentParentId;
		const managedIds = [
			placement.organizationId,
			...(structureChanged
				? [placement.currentParentId, placement.parentId]
				: []),
		];
		for (const id of managedIds) {
			if (id === null) continue;
			if (
				!(await auth.permittedForOrganization(
					current,
					"manageUsersAndOrganizations",
					id,
				))
			)
				return false;
		}
		if (placement.organizationId === null && placement.parentId === null)
			return auth.permittedWholeTenant(current, "manageUsersAndOrganizations");
		return true;
	};

	routes.get("/", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const users = await deps.users.listByTenant(current.tenant.id);
		return context.json({
			organizations: organizations.map((organization) => ({
				...organization,
				memberCount: users.filter(
					(user) => user.organizationId === organization.id,
				).length,
			})),
		});
	});
	routes.post("/", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageUsersAndOrganizations")))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const parentId = typeof body.parentId === "string" ? body.parentId : null;
		if (
			!(await canChangePlacement(current, {
				organizationId: null,
				currentParentId: null,
				parentId,
			}))
		)
			return errorResponse(context, "forbidden");
		const saved = await OrganizationSave(
			{ organizations: deps.organizations },
			{
				tenantId: current.tenant.id,
				id: null,
				name: String(body.name ?? ""),
				parentId,
			},
		);
		if (!saved.ok) return errorResponse(context, saved.reason, 422);
		return context.json(saved.organization, 201);
	});

	routes.put("/:id", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageUsersAndOrganizations")))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const id = context.req.param("id");
		const parentId = typeof body.parentId === "string" ? body.parentId : null;
		const existing = (
			await deps.organizations.listByTenant(current.tenant.id)
		).find((organization) => organization.id === id);
		if (
			!(await canChangePlacement(current, {
				organizationId: id,
				currentParentId: existing?.parentId ?? null,
				parentId,
			}))
		)
			return errorResponse(context, "forbidden");
		const saved = await OrganizationSave(
			{ organizations: deps.organizations },
			{
				tenantId: current.tenant.id,
				id,
				name: String(body.name ?? ""),
				parentId,
			},
		);
		if (!saved.ok)
			return errorResponse(
				context,
				saved.reason,
				saved.reason === "notFound" ? 404 : 422,
			);
		return context.json(saved.organization);
	});

	routes.get("/csv", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageUsersAndOrganizations")))
			return errorResponse(context, "forbidden");
		const escapeCsvFormula = (value: string) =>
			/^[=+\-@]/.test(value) ? `'${value}` : value;
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		return new Response(
			[
				"組織名,親の組織名",
				...organizations.map(
					(organization) =>
						`${escapeCsvFormula(organization.name)},${escapeCsvFormula(organizations.find((parent) => parent.id === organization.parentId)?.name ?? "")}`,
				),
			].join("\n"),
			{ headers: { "content-type": "text/csv; charset=utf-8" } },
		);
	});
	routes.post("/csv", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageUsersAndOrganizations")))
			return errorResponse(context, "forbidden");
		const text = await context.req.text();
		const isOrganizationChangeAllowed = (placement: OrganizationPlacement) =>
			canChangePlacement(current, placement);
		if (context.req.query("dryRun") === "true") {
			const result = await OrganizationCsvImport(
				{
					organizations: {
						listByTenant: (tenantId) =>
							deps.organizations.listByTenant(tenantId),
						replaceAllByTenant: async () => undefined,
					},
					isOrganizationChangeAllowed,
				},
				{ tenantId: current.tenant.id, csvText: text },
			);
			return context.json(
				result.ok
					? { importedCount: 0, validRows: [], errors: [] }
					: { ...result, importedCount: 0, validRows: [] },
			);
		}
		const result = await OrganizationCsvImport(
			{ organizations: deps.organizations, isOrganizationChangeAllowed },
			{ tenantId: current.tenant.id, csvText: text },
		);
		if (!result.ok) return context.json(result, 200);
		return context.json(
			{ ...result, importedCount: result.organizationCount },
			text.startsWith("\ufeff") ? 201 : 200,
		);
	});
	return routes;
}
