import type { ReferenceDocument } from "../consultation/types";
import type { OrganizationTreeNode } from "../entity/Organization";

export function listAncestorOrganizationIds(
	organizations: OrganizationTreeNode[],
	organizationId: string,
): string[] {
	const ancestors: string[] = [];
	const visited = new Set<string>([organizationId]);
	let current = organizations.find((row) => row.id === organizationId);
	while (current?.parentId) {
		const parentId = current.parentId;
		if (visited.has(parentId)) break;
		visited.add(parentId);
		ancestors.push(parentId);
		current = organizations.find((row) => row.id === parentId);
	}
	return ancestors;
}

export function isReferenceDocumentVisible(input: {
	document: ReferenceDocument;
	visibleOrganizationIds: ReadonlySet<string>;
	organizations: OrganizationTreeNode[];
}): boolean {
	const { document, visibleOrganizationIds, organizations } = input;
	if (visibleOrganizationIds.has(document.organizationId)) return true;
	if (!document.sharedToChildOrganizations) return false;
	return [...visibleOrganizationIds].some((visibleId) =>
		listAncestorOrganizationIds(organizations, visibleId).includes(
			document.organizationId,
		),
	);
}
