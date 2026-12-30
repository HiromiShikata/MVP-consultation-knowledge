import { Hono } from "hono";
import { errorResponse, readJson } from "./auth";
import { MAX_RETENTION_DAYS } from "../../../domain/entity/Tenant";
import type { KnowledgeDeps } from "./restTypes";
export function createTenantRoutes(
	deps: KnowledgeDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	const routes = new Hono();
	const get = async (context: Parameters<typeof auth.requireAuth>[0]) =>
		auth.requireAuth(context);
	const response = (tenant: {
		companyName: string;
		industry: string | null;
		retentionDays: number;
		minimumExperienceYears?: number;
	}) => ({
		companyName: tenant.companyName,
		industry: tenant.industry,
		retentionDays: tenant.retentionDays,
		minimumExperienceYears: tenant.minimumExperienceYears ?? 3,
	});
	routes.get("/", async (context) => {
		const current = await get(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return context.json(response(current.tenant));
	});
	routes.put("/", async (context) => {
		const current = await get(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageTenantSettings")))
			return errorResponse(context, "forbidden");
		const body = await readJson(context);
		const retentionDays = Number(body.retentionDays);
		if (
			!Number.isInteger(retentionDays) ||
			retentionDays < 1 ||
			retentionDays > MAX_RETENTION_DAYS
		)
			return errorResponse(context, "invalidRetentionDays", 422);
		const minimumExperienceYears =
			body.minimumExperienceYears === undefined
				? (current.tenant.minimumExperienceYears ?? 3)
				: body.minimumExperienceYears;
		if (
			typeof minimumExperienceYears !== "number" ||
			!Number.isSafeInteger(minimumExperienceYears) ||
			minimumExperienceYears < 0
		)
			return errorResponse(context, "invalidMinimumExperienceYears", 422);
		current.tenant.minimumExperienceYears = minimumExperienceYears;
		current.tenant.companyName = String(
			body.companyName ?? current.tenant.companyName,
		);
		current.tenant.retentionDays = retentionDays;
		current.tenant.industry =
			typeof body.industry === "string"
				? body.industry
				: current.tenant.industry;
		await deps.tenants.save(current.tenant);
		return context.json(response(current.tenant));
	});
	routes.post("/", async (context) => {
		const current = await get(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return errorResponse(context, "forbidden");
	});
	return routes;
}
