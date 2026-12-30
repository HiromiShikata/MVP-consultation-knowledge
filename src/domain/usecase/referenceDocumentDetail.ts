import type {
	ReferenceDocument,
	ReferenceDocumentKind,
	ReferenceDocumentPassage,
	ReferenceDocumentStatus,
} from "../consultation/types";
import type { OrganizationTreeNode } from "../entity/Organization";
import { isReferenceDocumentVisible } from "./referenceDocumentVisibility";

export type ReferenceDocumentDetailResult = {
	version: string | null;
	issuingDepartment: string | null;
	lastUpdatedAt: string | null;
	url: string | null;
	id: string;
	name: string;
	kind: ReferenceDocumentKind;
	organization: { id: string; name: string };
	sharedToChildOrganizations: boolean;
	status: ReferenceDocumentStatus;
	contentType: ReferenceDocument["contentType"];
	passages: {
		items: {
			id: string;
			sequence: number;
			text: string;
			heading: string | null;
		}[];
		total: number;
		limit: number;
		offset: number;
	};
};

export function ReferenceDocumentDetailQuery(input: {
	document: ReferenceDocument | null;
	passages: ReferenceDocumentPassage[];
	organizations: (OrganizationTreeNode & { name: string })[];
	visibleOrganizationIds: ReadonlySet<string>;
	limit: number;
	offset: number;
}): ReferenceDocumentDetailResult | null {
	const { document } = input;
	if (
		document === null ||
		!isReferenceDocumentVisible({
			document,
			visibleOrganizationIds: input.visibleOrganizationIds,
			organizations: input.organizations,
		})
	)
		return null;
	const ordered = [...input.passages].sort(
		(left, right) => left.sequence - right.sequence,
	);
	return {
		version: document.version ?? null,
		issuingDepartment: document.issuingDepartment ?? null,
		lastUpdatedAt: document.lastUpdatedAt ?? null,
		url: document.url ?? null,
		id: document.id,
		name: document.name,
		kind: document.kind,
		organization: {
			id: document.organizationId,
			name:
				input.organizations.find((row) => row.id === document.organizationId)
					?.name ?? "",
		},
		sharedToChildOrganizations: document.sharedToChildOrganizations,
		status: document.status,
		contentType: document.contentType,
		passages: {
			items: ordered
				.slice(input.offset, input.offset + input.limit)
				.map((passage) => ({
					id: passage.id,
					sequence: passage.sequence,
					text: passage.text,
					heading: passage.heading ?? null,
				})),
			total: ordered.length,
			limit: input.limit,
			offset: input.offset,
		},
	};
}
