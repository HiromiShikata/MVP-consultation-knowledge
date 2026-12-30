import type {
	ReferenceDocument,
	ReferenceDocumentPassage,
} from "../consultation/types";
import type {
	ReferenceDocumentInsert,
	ReferenceDocumentPassageEmbedding,
	ReferenceDocumentRepository,
} from "./referenceDocumentPorts";
import type { ConsultationAi, EmbeddingResult } from "./consultationPorts";

export class InMemoryReferenceDocumentRepository
	implements ReferenceDocumentRepository
{
	readonly documents: ReferenceDocument[] = [];
	readonly passages: ReferenceDocumentPassage[] = [];
	readonly embeddings: ReferenceDocumentPassageEmbedding[] = [];

	async listByTenant(tenantId: string) {
		return this.documents.filter((row) => row.tenantId === tenantId);
	}

	async findById(tenantId: string, id: string) {
		return (
			this.documents.find(
				(row) => row.tenantId === tenantId && row.id === id,
			) ?? null
		);
	}

	async listPassages(referenceDocumentId: string) {
		return this.passages
			.filter((row) => row.referenceDocumentId === referenceDocumentId)
			.sort((left, right) => left.sequence - right.sequence);
	}

	async insert(row: ReferenceDocumentInsert) {
		this.documents.push(row.document);
		this.passages.push(...row.passages);
		this.embeddings.push(...row.embeddings);
	}
}

export class StubConsultationAi implements ConsultationAi {
	readonly mode = "fixture" as const;
	readonly modelIds = {
		transcription: "stub-transcription",
		masking: "stub-masking",
		summary: "stub-summary",
		embedding: "stub-embedding",
		answer: "stub-answer",
	};
	readonly embedCalls: string[][] = [];

	constructor(
		private readonly embedResult: (texts: string[]) => EmbeddingResult,
	) {}

	async embed(input: { texts: string[] }) {
		this.embedCalls.push(input.texts);
		return this.embedResult(input.texts);
	}

	async transcribe(): Promise<never> {
		throw new Error("not used by reference documents");
	}
	async proposeMasks(): Promise<never> {
		throw new Error("not used by reference documents");
	}
	async summarize(): Promise<never> {
		throw new Error("not used by reference documents");
	}
	async answer(): Promise<never> {
		throw new Error("not used by reference documents");
	}
}
