import type { Organization } from "../../../domain/entity/Organization";
import type { PermissionKey } from "../../../domain/entity/Permission";
import type { Role } from "../../../domain/entity/Role";
import type { User } from "../../../domain/entity/User";
import {
	mergeOrganizationViewScopes,
	roleGrantsPermission,
	viewScopeForPermission,
	type OrganizationViewScope,
} from "../../../domain/consultation/consultationVisibility";
import type { KnowledgeDeps } from "./restTypes";

export type ConsultationViewer = {
	userId: string;
	roles: Role[];
	grantedRoleIds: string[];
	organizations: Organization[];
	ownOrganizationId: string | null;
};

export async function loadConsultationViewer(
	deps: KnowledgeDeps,
	input: { user: User; tenantId: string },
): Promise<ConsultationViewer> {
	const grants = await deps.grants.listByUser(input.user.id);
	return {
		userId: input.user.id,
		roles: await deps.roles.listByTenant(input.tenantId),
		grantedRoleIds: grants.map((grant) => grant.roleId),
		organizations: await deps.organizations.listByTenant(input.tenantId),
		ownOrganizationId: input.user.organizationId,
	};
}

export function hasPermission(
	viewer: ConsultationViewer,
	permission: PermissionKey,
): boolean {
	return viewer.roles.some(
		(role) =>
			viewer.grantedRoleIds.includes(role.id) &&
			roleGrantsPermission(role, permission),
	);
}

export async function listRecordableUsers(
	deps: KnowledgeDeps,
	tenantId: string,
) {
	const users = await deps.users.listByTenant(tenantId);
	const recordableUsers = [];
	for (const user of users) {
		if (user.status !== "active") continue;
		const viewer = await loadConsultationViewer(deps, { user, tenantId });
		if (hasPermission(viewer, "recordConsultation"))
			recordableUsers.push({
				id: user.id,
				name: user.name,
				organizationId: user.organizationId,
			});
	}
	return recordableUsers;
}

export function scopeOfPermission(
	viewer: ConsultationViewer,
	permission: PermissionKey,
): OrganizationViewScope {
	return viewScopeForPermission({
		permission,
		roles: viewer.roles,
		grantedRoleIds: viewer.grantedRoleIds,
		organizations: viewer.organizations,
		ownOrganizationId: viewer.ownOrganizationId,
	});
}

export function scopeOfPermissions(
	viewer: ConsultationViewer,
	permissions: PermissionKey[],
): OrganizationViewScope {
	return mergeOrganizationViewScopes(
		permissions
			.filter((permission) => hasPermission(viewer, permission))
			.map((permission) => scopeOfPermission(viewer, permission)),
	);
}
