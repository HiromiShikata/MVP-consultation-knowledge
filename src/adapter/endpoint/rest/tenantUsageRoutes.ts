import { Hono } from "hono";
import { toUtcMonth } from "../../../domain/entity/TenantMonthlyUsage";
import {
	nextUtcMonthResetIso,
	type TenantMonthlyUsageGate,
} from "../../../domain/usecase/tenantMonthlyUsageLimit";
import { createAuth, errorResponse } from "./auth";
import type { KnowledgeDeps } from "./restTypes";

export type TenantUsageRouteDeps = KnowledgeDeps & {
	tenantUsage?: TenantMonthlyUsageGate;
};

export function createTenantUsageRoutes(deps: TenantUsageRouteDeps) {
	const app = new Hono();
	const auth = createAuth(deps);

	app.get("/tenant/usage", async (context) => {
		const gate = deps.tenantUsage;
		if (!gate || gate.limit === null)
			return errorResponse(context, "notFound", 404);
		const current = await auth.authenticate(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await gate.hasContract(current.tenant.id)))
			return errorResponse(context, "notFound", 404);
		const nowIso = deps.clock.nowIso();
		const utcMonth = toUtcMonth(new Date(nowIso));
		const usage = await gate.monthlyUsages.findByTenantAndMonth(
			current.tenant.id,
			utcMonth,
		);
		return context.json({
			utcMonth,
			recordingSeconds: usage?.recordingSeconds ?? 0,
			questionCount: usage?.questionCount ?? 0,
			limit: gate.limit,
			resetAtIso: nextUtcMonthResetIso(nowIso),
		});
	});

	return app;
}
