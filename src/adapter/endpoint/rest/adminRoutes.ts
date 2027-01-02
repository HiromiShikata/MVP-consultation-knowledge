import { Hono } from "hono";
import { isEmailAddressFormat } from "../../../domain/entity/EmailAddress";
import { TenantCreate } from "../../../domain/usecase/TenantCreate";
import { TenantStatusChange } from "../../../domain/usecase/TenantStatusChange";
import { UserInvite } from "../../../domain/usecase/UserInvite";
import { errorResponse, readJson } from "./auth";
import type { createAuth } from "./auth";
import type { KnowledgeDeps } from "./restTypes";

const STATUSES = ["active", "stopped"] as const;

export function createAdminRoutes(
	deps: KnowledgeDeps,
	auth: ReturnType<typeof createAuth>,
) {
	const routes = new Hono();

	const superAdminDenial = async (
		context: Parameters<typeof auth.authenticate>[0],
	) => {
		const current = await auth.authenticate(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.isSuperAdmin(current)))
			return errorResponse(context, "forbidden");
		return null;
	};

	routes.get("/tenants", async (context) => {
		const denial = await superAdminDenial(context);
		if (denial) return denial;
		return context.json({ tenants: await deps.tenants.list() });
	});

	routes.post("/tenants", async (context) => {
		const denial = await superAdminDenial(context);
		if (denial) return denial;
		const body = await readJson(context);
		const ownerEmail = String(body.ownerEmail ?? "");
		if (!isEmailAddressFormat(ownerEmail))
			return errorResponse(context, "invalidEmail", 422);
		const created = await TenantCreate(
			{
				tenants: deps.tenants,
				roles: deps.roles,
				organizations: deps.organizations,
				clock: deps.clock,
				newTenantId: () => crypto.randomUUID(),
			},
			{
				slug: String(body.slug ?? ""),
				companyName: String(body.companyName ?? ""),
				industry: typeof body.industry === "string" ? body.industry : null,
			},
		);
		if (!created.ok) return errorResponse(context, created.reason, 422);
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
				tenantId: created.tenantId,
				email: ownerEmail,
				name: String(body.ownerName ?? ""),
				organizationId: `organization-root-${created.tenantId}`,
				roleIds: [`role-owner-${created.tenantId}`],
				expiresInHours: 72,
			},
		);
		if (!invited.ok) return errorResponse(context, invited.reason, 422);
		return context.json(
			{
				tenantId: created.tenantId,
				invitationPath: `/invitations/${invited.invitationToken}`,
			},
			201,
		);
	});

	routes.get("/tenants/:slug", async (context) => {
		const denial = await superAdminDenial(context);
		if (denial) return denial;
		const tenant = await deps.tenants.findBySlug(context.req.param("slug"));
		if (!tenant) return errorResponse(context, "notFound", 404);
		const usage = await deps.tenants.findUsageBySlug(tenant.slug);
		if (!usage) return errorResponse(context, "notFound", 404);
		return context.json({ tenant, usage });
	});

	routes.put("/tenants/:slug/status", async (context) => {
		const denial = await superAdminDenial(context);
		if (denial) return denial;
		const body = await readJson(context);
		const status = STATUSES.find((value) => value === body.status);
		if (!status) return errorResponse(context, "invalidStatus", 422);
		const result = await TenantStatusChange(
			{ tenants: deps.tenants },
			{ tenantSlug: context.req.param("slug"), status },
		);
		if (!result.ok) return errorResponse(context, result.reason, 404);
		return context.json({ ok: true });
	});

	return routes;
}
