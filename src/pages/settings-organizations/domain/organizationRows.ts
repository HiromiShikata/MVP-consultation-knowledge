export type OrganizationSummary = {
	id: string;
	name: string;
	parentId: string | null;
	memberCount: number;
};

export type OrganizationRow = OrganizationSummary & { depth: number };

export function organizationRows(
	organizations: readonly OrganizationSummary[],
): OrganizationRow[] {
	const childrenOf = (parentId: string | null) =>
		organizations
			.filter((organization) => organization.parentId === parentId)
			.sort((a, b) => a.name.localeCompare(b.name, "ja"));
	const rows: OrganizationRow[] = [];
	const visit = (parentId: string | null, depth: number) => {
		for (const organization of childrenOf(parentId)) {
			rows.push({ ...organization, depth });
			visit(organization.id, depth + 1);
		}
	};
	visit(null, 0);
	return rows;
}

export function organizationAndDescendantIds(
	organizations: readonly OrganizationSummary[],
	organizationId: string,
): string[] {
	const ids = [organizationId];
	for (let index = 0; index < ids.length; index += 1) {
		for (const organization of organizations) {
			if (organization.parentId === ids[index]) ids.push(organization.id);
		}
	}
	return ids;
}
