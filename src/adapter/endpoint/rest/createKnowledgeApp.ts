import { Hono } from "hono";
import { errorKindOf } from "../../errorKindOf";
import {
	PERMISSION_KEYS,
	type PermissionKey,
} from "../../../domain/entity/Permission";
import { createAdminRoutes } from "./adminRoutes";
import { createAuth, errorResponse, readJson } from "./auth";
import { createAuthRoutes } from "./authRoutes";
import {
	createConsultationRoutes,
	type ConsultationRouteDeps,
} from "./consultationRoutes";
import { createConsultationRecordingRoutes } from "./consultationRecordingRoutes";
import {
	createConsultationReviewRoutes,
	type ConsultationReviewDeps,
} from "./consultationReviewRoutes";
import type { ConsultationRecordingDeps } from "./consultationRecordingRoutes";
import { createHomeRoutes } from "./homeRoutes";
import { createInvitationRoutes } from "./invitationRoutes";
import { createOrganizationRoutes } from "./organizationRoutes";
import { createQuestionRoutes, type QuestionRouteDeps } from "./questionRoutes";
import { createReferenceDocumentRoutes } from "./referenceDocumentRoutes";
import type { KnowledgeDeps } from "./restTypes";
import { createRoleRoutes } from "./roleRoutes";
import { paidDepsOf, type KnowledgeExtraDeps } from "./featureDeps";
import { mountFeatureRoutes, tenantUsageGateOf } from "./featureRoutes";
import { registerTenantContractGate } from "./tenantContractAccessGate";
import { createTenantRoutes } from "./tenantRoutes";
import { createTenantAuditRoutes } from "./tenantAuditRoutes";
import { createUserRoutes } from "./userRoutes";
import { recordRequestAudit } from "./recordRequestAudit";

const auditMutationOf = (method: string, pathname: string) => {
	const parts = pathname.split("/").filter(Boolean);
	if (parts[0] !== "api") return null;
	if (pathname === "/api/invitations/accept" && method === "POST")
		return {
			action: "invitationAccept" as const,
			targetType: "user" as const,
			targetId: null,
		};
	const [, collection, id, operation] = parts;
	if (collection === "users" && method === "POST")
		return id === "csv"
			? {
					action: "userImport" as const,
					targetType: "user" as const,
					targetId: null,
				}
			: {
					action: "userCreate" as const,
					targetType: "user" as const,
					targetId: null,
				};
	if (collection === "users" && id && method === "PUT") {
		if (operation === "status")
			return {
				action: "userStatusUpdate" as const,
				targetType: "user" as const,
				targetId: id,
			};
		if (operation === "grants")
			return {
				action: "userGrantsUpdate" as const,
				targetType: "user" as const,
				targetId: id,
			};
		return {
			action: "userUpdate" as const,
			targetType: "user" as const,
			targetId: id,
		};
	}
	if (collection === "organizations" && method === "POST")
		return id === "csv"
			? {
					action: "organizationImport" as const,
					targetType: "organization" as const,
					targetId: null,
				}
			: {
					action: "organizationCreate" as const,
					targetType: "organization" as const,
					targetId: null,
				};
	if (collection === "organizations" && id && method === "PUT")
		return {
			action: "organizationUpdate" as const,
			targetType: "organization" as const,
			targetId: id,
		};
	if (collection === "roles" && method === "POST")
		return {
			action: "roleCreate" as const,
			targetType: "role" as const,
			targetId: null,
		};
	if (collection === "roles" && id && method === "PUT")
		return {
			action: "roleUpdate" as const,
			targetType: "role" as const,
			targetId: id,
		};
	if (collection === "roles" && id && method === "DELETE")
		return {
			action: "roleDelete" as const,
			targetType: "role" as const,
			targetId: id,
		};
	if (collection === "tenant" && method === "PUT")
		return {
			action: "tenantSettingsUpdate" as const,
			targetType: "tenant" as const,
			targetId: null,
		};
	return null;
};

export type { KnowledgeDeps } from "./restTypes";

const ORIGIN_CHECK_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

export type AppDeps = KnowledgeDeps &
	ConsultationRouteDeps &
	ConsultationRecordingDeps &
	ConsultationReviewDeps &
	QuestionRouteDeps;

export function createKnowledgeApp(deps: AppDeps, extra?: KnowledgeExtraDeps) {
	const app = new Hono();
	const auth = createAuth(deps);
	const paid = extra ? paidDepsOf(extra) : null;
	const usageDeps = {
		...deps,
		tenantUsage: paid ? tenantUsageGateOf(extra) : undefined,
	};

	app.use("/api/*", async (context, next) => {
		const mutation = auditMutationOf(context.req.method, context.req.path);
		if (ORIGIN_CHECK_METHODS.includes(context.req.method)) {
			const origin = context.req.header("origin");
			const requestOrigin = new URL(context.req.url).origin;
			if (origin && origin !== requestOrigin)
				return errorResponse(context, "originForbidden");
		}
		const actor = mutation ? await auth.authenticate(context) : null;
		await next();
		if (mutation && context.res.ok) {
			try {
				let targetId = mutation.targetId;
				if (
					context.req.method === "POST" &&
					!context.req.path.endsWith("/csv")
				) {
					const responseBody = (await context.res
						.clone()
						.json()
						.catch(() => null)) as { id?: unknown; userId?: unknown } | null;
					if (typeof responseBody?.id === "string") targetId = responseBody.id;
					if (typeof responseBody?.userId === "string")
						targetId = responseBody.userId;
				}
				if (context.req.path === "/api/tenant")
					targetId = actor?.tenant.id ?? null;
				await recordRequestAudit(deps, {
					mutation,
					actor,
					path: context.req.path,
					targetId,
					clientIp: context.req.header("cf-connecting-ip") ?? null,
				});
			} catch (error) {
				console.error("auditLogRecordFailed", {
					errorKind: errorKindOf(error),
				});
			}
		}
	});
	app.onError((error, context) => {
		console.error("unhandledError", { errorKind: errorKindOf(error) });
		return context.text("Internal Server Error", 500);
	});

	if (extra && paid)
		registerTenantContractGate(app, deps, extra.contracts, auth);
	app.route(
		"/api",
		createAuthRoutes({
			...deps,
			attemptLimit: paid
				? {
						repository: paid.attemptLimits,
						clock: deps.clock,
						hashCode: paid.hashCode,
					}
				: undefined,
			loginChallenge: extra?.accountSecurity
				? {
						twoFactors: extra.accountSecurity.twoFactors,
						challenges: extra.accountSecurity.challenges,
						clock: deps.clock,
						newLoginChallengeToken: deps.newSessionToken,
						hashToken: deps.hashToken,
					}
				: undefined,
		}),
	);
	app.route("/api", createConsultationRoutes(deps));
	app.route("/api", createConsultationRecordingRoutes(usageDeps));
	app.route("/api", createHomeRoutes(deps));
	app.route("/api", createConsultationReviewRoutes(deps));
	app.route("/api", createQuestionRoutes(usageDeps));
	app.route("/api", createReferenceDocumentRoutes(deps));
	app.get("/api/me", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const permissions: PermissionKey[] = [];
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		for (const key of PERMISSION_KEYS)
			if (await auth.permitted(current, key)) permissions.push(key);
		return context.json({
			id: current.user.id,
			name: current.user.name,
			email: current.user.email,
			organizationId: current.user.organizationId,
			organizationName:
				organizations.find(
					(organization) => organization.id === current.user.organizationId,
				)?.name ?? null,
			tenantId: current.tenant.id,
			tenantName: current.tenant.companyName,
			tenantSlug: current.tenant.slug,
			isSuperAdmin: await auth.isSuperAdmin(current),
			permissions,
		});
	});
	app.put("/api/me", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body = await readJson(context);
		const password = typeof body.password === "string" ? body.password : null;
		if (password !== null && password.length < 8)
			return errorResponse(context, "passwordTooShort", 422);
		if (password !== null) {
			const valid =
				typeof body.currentPassword === "string" &&
				current.user.passwordHash !== null &&
				(await deps.verifyPassword(
					body.currentPassword,
					current.user.passwordHash,
				));
			if (!valid) return errorResponse(context, "invalidCredentials", 401);
		}
		if (typeof body.name === "string") current.user.name = body.name;
		if (typeof body.email === "string") {
			const existing = await deps.users.findByTenantAndEmail(
				current.tenant.id,
				body.email,
			);
			if (existing && existing.id !== current.user.id)
				return errorResponse(context, "emailTaken", 409);
			current.user.email = body.email;
		}
		if (password !== null)
			current.user.passwordHash = await deps.hashPassword(password);
		await deps.users.save(current.user);
		if (password !== null)
			await auth.invalidateOtherSessions(
				current.user.id,
				current.session.tokenHash,
			);
		return context.json({ ok: true });
	});
	app.route("/api/users", createUserRoutes(deps, auth));
	app.route("/api/organizations", createOrganizationRoutes(deps, auth));
	app.route("/api/roles", createRoleRoutes(deps, auth));
	app.route("/api/admin", createAdminRoutes(deps, auth));
	app.route("/api/invitations", createInvitationRoutes(deps));
	app.route("/api/tenant", createTenantRoutes(deps, auth));
	app.route(
		"/api/tenant",
		createTenantAuditRoutes({
			auditLogs: deps.auditLogs,
			authorize: async (context) => {
				const current = await auth.authenticate(context);
				if (!current) return { status: "unauthenticated" };
				if (!(await auth.permitted(current, "manageTenantSettings")))
					return { status: "forbidden" };
				return {
					status: "ok",
					userId: current.user.id,
					tenantId: current.tenant.id,
				};
			},
		}),
	);
	mountFeatureRoutes(app, deps, auth, extra);

	return app;
}
