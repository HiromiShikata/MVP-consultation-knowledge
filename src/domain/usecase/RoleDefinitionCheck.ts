import { PERMISSION_KEYS, type PermissionKey } from "../entity/Permission";
import type { RoleViewScope } from "../entity/Role";

export type RoleDefinitionInput = {
	name: string;
	permissions: string[];
	viewScope: RoleViewScope;
};

export type RoleDefinitionReason =
	"nameEmpty" | "unknownPermission" | "viewScopeInvalid";

export function RoleDefinitionCheck(
	input: RoleDefinitionInput,
):
	| { ok: true; permissions: PermissionKey[] }
	| { ok: false; reason: RoleDefinitionReason } {
	if (!input.name) return { ok: false, reason: "nameEmpty" };
	const known = PERMISSION_KEYS as readonly string[];
	if (input.permissions.some((permission) => !known.includes(permission)))
		return { ok: false, reason: "unknownPermission" };
	if (
		input.viewScope.kind === "selectedOrganizations" &&
		input.viewScope.organizationIds.length === 0
	)
		return { ok: false, reason: "viewScopeInvalid" };
	return {
		ok: true,
		permissions: input.permissions as PermissionKey[],
	};
}
