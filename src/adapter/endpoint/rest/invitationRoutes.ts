import { Hono } from "hono";
import { UserInvitationAccept } from "../../../domain/usecase/UserInvitationAccept";
import { UserInvitationRevoke } from "../../../domain/usecase/UserInvitationRevoke";
import { createAuth, errorResponse, readJson } from "./auth";
import type { KnowledgeDeps } from "./restTypes";
export function createInvitationRoutes(deps: KnowledgeDeps) {
	const routes = new Hono();
	const auth = createAuth(deps);
	routes.get("/:token", async (context) => {
		const token = context.req.param("token");
		const invitation = await deps.invitations.findByTokenHash(
			await deps.hashToken(token),
		);
		if (
			!invitation ||
			invitation.expiresAtIso < deps.clock.nowIso() ||
			invitation.acceptedAtIso ||
			invitation.revokedAtIso
		)
			return errorResponse(context, "invalidInvitation", 404);
		const tenant = await deps.tenants
			.list()
			.then((rows) => rows.find((row) => row.id === invitation.tenantId));
		const user = await deps.users.findByTenantAndEmail(
			invitation.tenantId,
			invitation.email,
		);
		return context.json({
			name: user?.name ?? "",
			email: invitation.email,
			tenantName: tenant?.companyName ?? "",
		});
	});
	routes.post("/accept", async (context) => {
		const body = await readJson(context);
		const result = await UserInvitationAccept(
			{
				invitations: deps.invitations,
				users: deps.users,
				hashToken: deps.hashToken,
				clock: deps.clock,
				hashPassword: deps.hashPassword,
			},
			{
				invitationToken: String(body.invitationToken ?? ""),
				password: String(body.password ?? ""),
			},
		);
		if (
			!result.ok &&
			(result.reason === "invitationExpired" ||
				result.reason === "invitationRevoked")
		)
			return errorResponse(context, "invalidInvitation", 404);
		if (!result.ok) return errorResponse(context, result.reason);
		return context.json(result, 201);
	});
	routes.post("/revoke", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageUsersAndOrganizations")))
			return errorResponse(context, "forbidden", 403);
		const body = await readJson(context);
		const result = await UserInvitationRevoke(
			{ invitations: deps.invitations, clock: deps.clock },
			{ tenantId: current.tenant.id, email: String(body.email ?? "") },
		);
		return context.json(result);
	});
	return routes;
}
