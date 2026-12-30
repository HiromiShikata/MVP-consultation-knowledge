import type {
	ReferenceDocument,
	ReferenceDocumentPassage,
} from "../consultation/types";

export type ReferenceDocumentPassageEmbedding = {
	passageId: string;
	modelId: string;
	vector: number[];
};

export type ReferenceDocumentInsert = {
	document: ReferenceDocument;
	passages: ReferenceDocumentPassage[];
	embeddings: ReferenceDocumentPassageEmbedding[];
};

export interface ReferenceDocumentRepository {
	listByTenant(tenantId: string): Promise<ReferenceDocument[]>;
	findById(tenantId: string, id: string): Promise<ReferenceDocument | null>;
	listPassages(
		referenceDocumentId: string,
	): Promise<ReferenceDocumentPassage[]>;
	insert(row: ReferenceDocumentInsert): Promise<void>;
}
