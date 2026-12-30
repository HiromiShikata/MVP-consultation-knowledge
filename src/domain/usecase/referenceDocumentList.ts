import type {
	ReferenceDocument,
	ReferenceDocumentKind,
	ReferenceDocumentStatus,
} from "../consultation/types";
import type { OrganizationTreeNode } from "../entity/Organization";
import { isReferenceDocumentVisible } from "./referenceDocumentVisibility";

export const REFERENCE_DOCUMENT_TABS = [
	"all",
	"valid",
	"pendingUpdate",
] as const;
export type ReferenceDocumentTab = (typeof REFERENCE_DOCUMENT_TABS)[number];

export type ReferenceDocumentListItem = {
	id: string;
	name: string;
	kind: ReferenceDocumentKind;
	organization: { id: string; name: string };
	sharedToChildOrganizations: boolean;
	status: ReferenceDocumentStatus;
	updatedAt: string;
};

export type ReferenceDocumentListResult = {
	items: ReferenceDocumentListItem[];
	total: number;
	limit: number;
	offset: number;
	counts: { all: number; valid: number; pendingUpdate: number };
};

export function ReferenceDocumentListQuery(input: {
	documents: ReferenceDocument[];
	organizations: (OrganizationTreeNode & { name: string })[];
	visibleOrganizationIds: ReadonlySet<string>;
	tab: ReferenceDocumentTab;
	query: string;
	limit: number;
	offset: number;
}): ReferenceDocumentListResult {
	const visible = input.documents.filter((document) =>
		isReferenceDocumentVisible({
			document,
			visibleOrganizationIds: input.visibleOrganizationIds,
			organizations: input.organizations,
		}),
	);
	const organizationNameOf = (id: string) =>
		input.organizations.find((row) => row.id === id)?.name ?? "";
	const matchesTab = (document: ReferenceDocument) =>
		input.tab === "all" || document.status === input.tab;
	const normalizedQuery = input.query.trim();
	const matching = visible
		.filter(matchesTab)
		.filter((document) => document.name.includes(normalizedQuery))
		.sort(
			(left, right) =>
				right.updatedAt.localeCompare(left.updatedAt) ||
				left.id.localeCompare(right.id),
		);
	return {
		items: matching
			.slice(input.offset, input.offset + input.limit)
			.map((document) => ({
				id: document.id,
				name: document.name,
				kind: document.kind,
				organization: {
					id: document.organizationId,
					name: organizationNameOf(document.organizationId),
				},
				sharedToChildOrganizations: document.sharedToChildOrganizations,
				status: document.status,
				updatedAt: document.updatedAt,
			})),
		total: matching.length,
		limit: input.limit,
		offset: input.offset,
		counts: {
			all: visible.length,
			valid: visible.filter((document) => document.status === "valid").length,
			pendingUpdate: visible.filter(
				(document) => document.status === "pendingUpdate",
			).length,
		},
	};
}
