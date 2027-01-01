import type { TenantContract } from "../../../domain/entity/TenantContract";
import { TenantAccessResolve } from "../../../domain/usecase/TenantAccessResolve";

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
