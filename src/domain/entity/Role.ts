import type { PermissionKey } from "./Permission";

export type RoleViewScope =
	| { kind: "ownConsultations" }
	| { kind: "belongingOrganization" }
	| {
			kind: "selectedOrganizations";
			organizationIds: string[];
			includeChildren: boolean;
	  }
	| { kind: "wholeTenant" };

export type Role = {
	id: string;
	tenantId: string;
	name: string;
	fixed: "owner" | "superAdmin" | null;
	permissions: PermissionKey[];
	viewScope: RoleViewScope;
};
