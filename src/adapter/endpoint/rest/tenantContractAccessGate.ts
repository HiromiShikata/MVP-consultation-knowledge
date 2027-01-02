import type { Hono } from "hono";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import type { Clock } from "../../../domain/usecase/adapter-interface/repository";
import type { TenantContractRepository } from "../../../domain/usecase/adapter-interface/repository/TenantContractRepository";
import { TenantAccessResolve } from "../../../domain/usecase/TenantAccessResolve";
import { errorResponse, type createAuth } from "./auth";

export type TenantContractRouteKind = "product" | "billingOrExport";

export type TenantContractAccessDenial = {
	status: 403;
	code: "contractNotActive";
};

export function tenantContractAccessDenial(input: {
	contract: TenantContract | null;
	routeKind: TenantContractRouteKind;
	nowIso: string;
}): TenantContractAccessDenial | null {
	const access = TenantAccessResolve({
		contract: input.contract,
		nowIso: input.nowIso,
	});
	const allowed =
		input.routeKind === "product"
			? access.consultationsAndQuestions
			: access.billingAndExport;
	return allowed ? null : { status: 403, code: "contractNotActive" };
}

const ALWAYS_ALLOWED_PREFIXES = [
	"/api/auth/config",
	"/api/plan",
	"/api/me",
	"/api/logout",
	"/api/login",
	"/api/terms",
	"/api/sso",
	"/api/stripe/webhook",
];
const BILLING_OR_EXPORT_PREFIXES = ["/api/billing", "/api/tenant/data-exports"];

const isUnder = (path: string, prefixes: string[]) =>
	prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export function registerTenantContractGate(
	app: Hono,
	deps: { clock: Clock },
	contracts: TenantContractRepository,
	auth: ReturnType<typeof createAuth>,
) {
	app.use("/api/*", async (context, next) => {
		const path = context.req.path;
		if (isUnder(path, ALWAYS_ALLOWED_PREFIXES)) return next();
		const current = await auth.authenticate(context);
		if (!current) return next();
		const denial = tenantContractAccessDenial({
			contract: await contracts.findByTenantId(current.tenant.id),
			routeKind: isUnder(path, BILLING_OR_EXPORT_PREFIXES)
				? "billingOrExport"
				: "product",
			nowIso: deps.clock.nowIso(),
		});
		if (denial === null || (await auth.isSuperAdmin(current))) return next();
		return errorResponse(context, denial.code, denial.status);
	});
}
