import type {
	EvidenceVectorFilter,
	EvidenceVectorIndex,
	EvidenceVectorMatch,
	EvidenceVectorRecord,
} from "../../domain/usecase/evidenceVectorIndex";
import { EVIDENCE_VECTOR_TOP_K } from "../../domain/question/evidenceVectorFilter";

const VECTORIZE_BATCH_LIMIT = 1000;
const VECTORIZE_GET_BY_IDS_LIMIT = 20;

/** The subset of the Vectorize binding this adapter uses. */
export type VectorizeIndexLike = {
	upsert(
		vectors: {
			id: string;
			values: number[];
			namespace?: string;
			metadata?: Record<string, string | number | boolean>;
		}[],
	): Promise<unknown>;
	deleteByIds(ids: string[]): Promise<unknown>;
	getByIds(ids: string[]): Promise<{ id: string; values?: number[] }[]>;
	query(
		vector: number[],
		options: {
			topK?: number;
			namespace?: string;
			filter?: EvidenceVectorFilter;
			returnMetadata?: "none" | "indexed" | "all";
			returnValues?: boolean;
		},
	): Promise<{ matches: { id: string; score?: number }[] }>;
};

/**
 * EvidenceVectorIndex on the Cloudflare Vectorize binding. Vectorize's delete
 * call takes no namespace, so deleteByIds sends the ids alone; passage ids are
 * unique rows, so an id cannot belong to another company's namespace.
 */
export class CloudflareEvidenceVectorIndex implements EvidenceVectorIndex {
	constructor(private readonly binding: VectorizeIndexLike) {}

	async upsert(records: EvidenceVectorRecord[]): Promise<void> {
		if (records.length === 0) return;
		await this.binding.upsert(
			records.map((record) => ({
				id: record.id,
				values: record.values,
				namespace: record.namespace,
				metadata: { ...record.metadata },
			})),
		);
	}

	async deleteByIds(_namespace: string, ids: string[]): Promise<void> {
		for (let start = 0; start < ids.length; start += VECTORIZE_BATCH_LIMIT)
			await this.binding.deleteByIds(
				ids.slice(start, start + VECTORIZE_BATCH_LIMIT),
			);
	}

	async fetchValues(ids: string[]): Promise<Map<string, number[]>> {
		const values = new Map<string, number[]>();
		for (
			let start = 0;
			start < ids.length;
			start += VECTORIZE_GET_BY_IDS_LIMIT
		) {
			const found = await this.binding.getByIds(
				ids.slice(start, start + VECTORIZE_GET_BY_IDS_LIMIT),
			);
			for (const vector of found)
				if (vector.values !== undefined) values.set(vector.id, vector.values);
		}
		return values;
	}

	async query(input: {
		namespace: string;
		vector: number[];
		topK: number;
		filter: EvidenceVectorFilter;
	}): Promise<EvidenceVectorMatch[]> {
		const response = await this.binding.query(input.vector, {
			topK: Math.min(input.topK, EVIDENCE_VECTOR_TOP_K),
			namespace: input.namespace,
			filter: input.filter,
			returnMetadata: "none",
			returnValues: false,
		});
		return response.matches.map((match) => ({
			id: match.id,
			score: match.score ?? 0,
		}));
	}
}
