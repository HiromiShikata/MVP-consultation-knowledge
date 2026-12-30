import {
	listDescendantOrganizationIds,
	type Organization,
} from "../entity/Organization";
import type { PermissionKey } from "../entity/Permission";
import type { Role } from "../entity/Role";
import { RoleViewsOrganization } from "../usecase/RoleViewsOrganization";

export type OrganizationViewScope =
	{ kind: "all" } | { kind: "organizations"; organizationIds: string[] };

export function roleGrantsPermission(
	role: Role,
	permission: PermissionKey,
): boolean {
	if (role.fixed === "owner") return true;
	if (role.fixed === "superAdmin") return false;
	return role.permissions.includes(permission);
}

export function organizationScopeOfRole(input: {
	role: Role;
	organizations: Organization[];
	ownOrganizationId: string | null;
}): OrganizationViewScope {
	const scope =
		input.role.fixed === "owner"
			? ({ kind: "wholeTenant" } as const)
			: input.role.viewScope;
	if (scope.kind === "wholeTenant") return { kind: "all" };
	if (scope.kind === "ownConsultations")
		return { kind: "organizations", organizationIds: [] };
	return {
		kind: "organizations",
		organizationIds: input.organizations
			.filter((organization) =>
				RoleViewsOrganization({
					scope,
					organizationId: organization.id,
					ownOrganizationId: input.ownOrganizationId,
					organizations: input.organizations,
				}),
			)
			.map((organization) => organization.id),
	};
}

export function viewScopeForPermission(input: {
	permission: PermissionKey;
	roles: Role[];
	grantedRoleIds: string[];
	organizations: Organization[];
	ownOrganizationId: string | null;
}): OrganizationViewScope {
	const scopes = input.roles
		.filter(
			(role) =>
				input.grantedRoleIds.includes(role.id) &&
				roleGrantsPermission(role, input.permission),
		)
		.map((role) =>
			organizationScopeOfRole({
				role,
				organizations: input.organizations,
				ownOrganizationId: input.ownOrganizationId,
			}),
		);
	return mergeOrganizationViewScopes(scopes);
}

export function mergeOrganizationViewScopes(
	scopes: OrganizationViewScope[],
): OrganizationViewScope {
	if (scopes.some((scope) => scope.kind === "all")) return { kind: "all" };
	return {
		kind: "organizations",
		organizationIds: [
			...new Set(
				scopes.flatMap((scope) =>
					scope.kind === "organizations" ? scope.organizationIds : [],
				),
			),
		],
	};
}

export function canRecordInOrganization(input: {
	scope: OrganizationViewScope;
	organizationId: string;
	ownOrganizationId: string | null;
}): boolean {
	if (input.scope.kind === "all") return true;
	return (
		input.scope.organizationIds.includes(input.organizationId) ||
		input.organizationId === input.ownOrganizationId
	);
}

export function canViewConsultation(
	consultation: { assigneeUserId: string; organizationId: string },
	viewer: { userId: string },
	scope: OrganizationViewScope,
): boolean {
	if (consultation.assigneeUserId === viewer.userId) return true;
	if (scope.kind === "all") return true;
	return scope.organizationIds.includes(consultation.organizationId);
}

export function canViewReferenceDocument(
	document: {
		organizationId: string;
		sharedToChildOrganizations: boolean;
	},
	scope: OrganizationViewScope,
	organizations: Organization[],
): boolean {
	if (scope.kind === "all") return true;
	if (scope.organizationIds.includes(document.organizationId)) return true;
	if (!document.sharedToChildOrganizations) return false;
	return scope.organizationIds.some((viewedId) =>
		listDescendantOrganizationIds(
			organizations,
			document.organizationId,
		).includes(viewedId),
	);
}
