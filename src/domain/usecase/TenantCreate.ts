import { DEFAULT_RETENTION_DAYS } from "../entity/Tenant";
import { PERMISSION_KEYS } from "../entity/Permission";
import type {
	Clock,
	OrganizationRepository,
	RoleRepository,
	TenantRepository,
} from "./adapter-interface/repository";
import { TenantCreateInputCheck } from "./TenantCreateInputCheck";

export async function TenantCreate(
	deps: {
		tenants: TenantRepository;
		roles: RoleRepository;
		clock: Clock;
		newTenantId: () => string;
		organizations?: OrganizationRepository;
	},
	input: {
		slug: string;
		companyName: string;
		industry: string | null;
	},
) {
	const check = await TenantCreateInputCheck(deps.tenants, input);
	if (!check.ok) return check;
	const tenantId = deps.newTenantId();
	await deps.tenants.save({
		id: tenantId,
		slug: input.slug,
		companyName: input.companyName,
		industry: input.industry,
		retentionDays: DEFAULT_RETENTION_DAYS,
		status: "active",
	});
	await deps.roles.save({
		id: `role-owner-${tenantId}`,
		tenantId,
		name: "Owner",
		fixed: "owner",
		permissions: [...PERMISSION_KEYS],
		viewScope: { kind: "wholeTenant" },
	});
	if (deps.organizations)
		await deps.organizations.replaceAllByTenant(tenantId, [
			{
				id: `organization-root-${tenantId}`,
				tenantId,
				name: input.companyName,
				parentId: null,
			},
		]);
	return { ok: true as const, tenantId };
}
