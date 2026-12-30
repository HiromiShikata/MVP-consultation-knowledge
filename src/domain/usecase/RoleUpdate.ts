import type { RoleRepository } from "./adapter-interface/repository";
import {
	RoleDefinitionCheck,
	type RoleDefinitionInput,
} from "./RoleDefinitionCheck";

export async function RoleUpdate(
	deps: { roles: RoleRepository },
	input: RoleDefinitionInput & { tenantId: string; roleId: string },
) {
	const role = await deps.roles.findById(input.roleId);
	if (!role || role.tenantId !== input.tenantId)
		return { ok: false as const, reason: "notFound" as const };
	if (role.fixed)
		return { ok: false as const, reason: "fixedRoleCannotChange" as const };
	const check = RoleDefinitionCheck(input);
	if (!check.ok) return check;
	await deps.roles.save({
		...role,
		name: input.name,
		permissions: check.permissions,
		viewScope: input.viewScope,
	});
	return { ok: true as const };
}
