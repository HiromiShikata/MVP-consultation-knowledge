import {
	listDescendantOrganizationIds,
	type OrganizationTreeNode,
} from "../entity/Organization";
import type { RoleViewScope } from "../entity/Role";

export function RoleViewsOrganization(input: {
	scope: RoleViewScope;
	organizationId: string;
	ownOrganizationId: string | null;
	organizations: OrganizationTreeNode[];
}): boolean {
	const { scope, organizationId, ownOrganizationId, organizations } = input;
	switch (scope.kind) {
		case "wholeTenant":
			return true;
		case "ownConsultations":
			return false;
		case "belongingOrganization":
			return (
				ownOrganizationId !== null &&
				listDescendantOrganizationIds(
					organizations,
					ownOrganizationId,
				).includes(organizationId)
			);
		case "selectedOrganizations":
			return scope.organizationIds.some((selectedId) =>
				(scope.includeChildren
					? listDescendantOrganizationIds(organizations, selectedId)
					: [selectedId]
				).includes(organizationId),
			);
	}
}
