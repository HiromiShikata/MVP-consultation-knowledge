import type {
	RoleRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";

export async function RoleDelete(
	deps: { roles: RoleRepository; grants: UserRoleGrantRepository },
	input: { tenantId: string; roleId: string },
) {
	const role = await deps.roles.findById(input.roleId);
	if (!role || role.tenantId !== input.tenantId)
		return { ok: false as const, reason: "notFound" as const };
	if (role.fixed)
		return { ok: false as const, reason: "fixedRoleCannotDelete" as const };
	await deps.grants.deleteByRole?.(input.roleId);
	await deps.roles.delete(input.roleId);
	return { ok: true as const };
}
