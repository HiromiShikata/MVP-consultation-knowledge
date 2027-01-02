/**
 * The nearest-neighbour index of evidence passages. D1 stays the source of
 * truth: the index only narrows the candidates, and every id it returns is
 * read back from D1 and checked before use.
 */
export type EvidenceVectorMetadata =
	| {
			kind: "consultationPassage";
			organizationId: string;
			assigneeUserId: string;
	  }
	| {
			kind: "consultationPassageWithdrawn";
			organizationId: string;
			assigneeUserId: string;
	  }
	| {
			kind: "referenceDocumentPassage";
			organizationId: string;
			sharedToChildOrganizations: boolean;
	  }
	| {
			kind: "referenceDocumentPassageWithdrawn";
			organizationId: string;
			sharedToChildOrganizations: boolean;
	  };

export type EvidenceVectorRecord = {
	id: string;
	namespace: string;
	values: number[];
	metadata: EvidenceVectorMetadata;
};

/** A plain value matches equal metadata; `{ $in }` matches any listed value. */
export type EvidenceVectorFilterValue =
	string | number | boolean | { $in: string[] };

/** The keys are ANDed. */
export type EvidenceVectorFilter = Record<string, EvidenceVectorFilterValue>;

export type EvidenceVectorMatch = { id: string; score: number };

export interface EvidenceVectorIndex {
	upsert(records: EvidenceVectorRecord[]): Promise<void>;
	deleteByIds(namespace: string, ids: string[]): Promise<void>;
	query(input: {
		namespace: string;
		vector: number[];
		topK: number;
		filter: EvidenceVectorFilter;
	}): Promise<EvidenceVectorMatch[]>;
	fetchValues(ids: string[]): Promise<Map<string, number[]>>;
}
