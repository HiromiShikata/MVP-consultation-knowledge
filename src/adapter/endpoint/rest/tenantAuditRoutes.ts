import { Hono, type Context } from "hono";
import type { TenantAuditLog } from "../../../domain/entity/TenantAuditLog";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import { errorResponse } from "./auth";

export type TenantAuditAuthorization =
	| { status: "ok"; userId: string; tenantId: string }
	| { status: "unauthenticated" }
	| { status: "forbidden" };

export type TenantAuditRoutesDeps = {
	auditLogs: TenantAuditLogRepository;
	authorize: (context: Context) => Promise<TenantAuditAuthorization>;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const parseIsoQuery = (
	value: string | undefined,
): string | null | "invalid" => {
	if (value === undefined) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? "invalid" : new Date(time).toISOString();
};

const parseLimit = (value: string | undefined): number | null => {
	if (value === undefined) return DEFAULT_LIMIT;
	if (!/^\d+$/.test(value)) return null;
	const limit = Number(value);
	return limit >= 1 && limit <= MAX_LIMIT ? limit : null;
};

const auditLogJson = (log: TenantAuditLog) => ({
	id: log.id,
	userId: log.userId,
	action: log.action,
	targetType: log.targetType,
	targetId: log.targetId,
	occurredAtIso: log.occurredAtIso,
	clientIp: log.clientIp,
});

export function createTenantAuditRoutes(deps: TenantAuditRoutesDeps) {
	const routes = new Hono();

	routes.get("/audit-logs", async (context) => {
		const who = await deps.authorize(context);
		if (who.status === "unauthenticated")
			return errorResponse(context, "invalidCredentials", 401);
		if (who.status === "forbidden") return errorResponse(context, "forbidden");
		const from = parseIsoQuery(context.req.query("from"));
		const to = parseIsoQuery(context.req.query("to"));
		const limit = parseLimit(context.req.query("limit"));
		if (from === "invalid" || to === "invalid" || limit === null)
			return errorResponse(context, "invalidQuery", 422);
		const logs = await deps.auditLogs.list({
			tenantId: who.tenantId,
			fromIso: from,
			toIso: to,
			userId: context.req.query("userId") ?? null,
			afterId: context.req.query("cursor") ?? null,
			limit: limit + 1,
		});
		const items = logs.slice(0, limit);
		return context.json({
			items: items.map(auditLogJson),
			nextCursor:
				logs.length > limit ? (items[items.length - 1]?.id ?? null) : null,
		});
	});

	return routes;
}
