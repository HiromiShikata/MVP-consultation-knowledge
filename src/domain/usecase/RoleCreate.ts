import type { RoleRepository } from "./adapter-interface/repository";
import {
	RoleDefinitionCheck,
	type RoleDefinitionInput,
} from "./RoleDefinitionCheck";

export async function RoleCreate(
	deps: { roles: RoleRepository },
	input: RoleDefinitionInput & { tenantId: string },
) {
	const check = RoleDefinitionCheck(input);
	if (!check.ok) return check;
	const roles = await deps.roles.listByTenant(input.tenantId);
	if (roles.some((role) => role.name === input.name))
		return { ok: false as const, reason: "nameTaken" as const };
	const role = {
		id: crypto.randomUUID(),
		tenantId: input.tenantId,
		name: input.name,
		fixed: null,
		permissions: check.permissions,
		viewScope: input.viewScope,
	};
	await deps.roles.save(role);
	return { ok: true as const, role };
}
