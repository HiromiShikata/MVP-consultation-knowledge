import type { Tenant } from "../entity/Tenant";
import type { TenantRepository } from "./adapter-interface/repository";

export async function TenantStatusChange(
	deps: { tenants: TenantRepository },
	input: { tenantSlug: string; status: Tenant["status"] },
) {
	const tenant = await deps.tenants.findBySlug(input.tenantSlug);
	if (!tenant) return { ok: false as const, reason: "notFound" as const };
	await deps.tenants.save({ ...tenant, status: input.status });
	return { ok: true as const };
}
