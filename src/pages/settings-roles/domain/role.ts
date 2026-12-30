import type { PermissionKey } from "../../../domain/entity/Permission";
import type { RoleViewScope } from "../../../domain/entity/Role";

export type RoleSummary = {
	id: string;
	name: string;
	fixed: "owner" | "superAdmin" | null;
	permissions: PermissionKey[];
	viewScope: RoleViewScope;
};

export type RoleInput = {
	name: string;
	permissions: PermissionKey[];
	viewScope: RoleViewScope;
};

export const VIEW_SCOPE_KINDS = [
	"ownConsultations",
	"belongingOrganization",
	"selectedOrganizations",
	"wholeTenant",
] as const satisfies ReadonlyArray<RoleViewScope["kind"]>;

export const VIEW_SCOPE_LABELS: Record<RoleViewScope["kind"], string> = {
	ownConsultations: "自分の相談",
	belongingOrganization: "所属の組織",
	selectedOrganizations: "選んだ組織",
	wholeTenant: "全社",
};

export function viewScopeLabel(viewScope: RoleViewScope): string {
	return VIEW_SCOPE_LABELS[viewScope.kind];
}

const FIXED_ORDER: Record<"owner" | "superAdmin", number> = {
	owner: 0,
	superAdmin: 1,
};

export function sortRoles(roles: readonly RoleSummary[]): RoleSummary[] {
	const rank = (role: RoleSummary) =>
		role.fixed === null ? Number.MAX_SAFE_INTEGER : FIXED_ORDER[role.fixed];
	return [...roles].sort(
		(left, right) =>
			rank(left) - rank(right) || left.name.localeCompare(right.name, "ja"),
	);
}

export function splitRolesByFixed(roles: readonly RoleSummary[]): {
	fixedRoles: RoleSummary[];
	customRoles: RoleSummary[];
} {
	const sorted = sortRoles(roles);
	return {
		fixedRoles: sorted.filter((role) => role.fixed !== null),
		customRoles: sorted.filter((role) => role.fixed === null),
	};
}

export function roleDisplayName(
	role: Pick<RoleSummary, "name" | "fixed">,
): string {
	switch (role.fixed) {
		case "owner":
			return "オーナー";
		case "superAdmin":
			return "全テナント管理者";
		case null:
			return role.name;
	}
}

export function assignableRoles<T extends Pick<RoleSummary, "fixed">>(
	roles: readonly T[],
): T[] {
	return roles.filter((role) => role.fixed !== "superAdmin");
}

export function visibleRoles<T extends Pick<RoleSummary, "fixed">>(
	roles: readonly T[],
	{ viewerIsSuperAdmin }: { viewerIsSuperAdmin: boolean },
): T[] {
	return viewerIsSuperAdmin ? [...roles] : assignableRoles(roles);
}
