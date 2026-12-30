import type { PermissionKey } from "../../../domain/entity/Permission";

export type LoginDestinationSource = {
	tenantSlug: string;
	isSuperAdmin: boolean;
	permissions: readonly PermissionKey[];
};

export function loginDestination({
	tenantSlug,
	isSuperAdmin,
	permissions,
}: LoginDestinationSource): string {
	if (isSuperAdmin) return "/admin/tenants";
	if (
		permissions.includes("manageReferenceDocuments") &&
		!permissions.some((permission) =>
			["recordConsultation", "reviewConsultation", "askQuestion"].includes(
				permission,
			),
		)
	)
		return `/t/${tenantSlug}/reference-documents`;
	return `/t/${tenantSlug}/home`;
}
