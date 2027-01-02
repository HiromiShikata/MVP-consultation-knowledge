import type {
	EvidenceVectorFilter,
	EvidenceVectorFilterValue,
	EvidenceVectorIndex,
	EvidenceVectorMatch,
	EvidenceVectorRecord,
} from "../../domain/usecase/evidenceVectorIndex";

const cosine = (left: number[], right: number[]): number => {
	let dot = 0;
	let leftNorm = 0;
	let rightNorm = 0;
	for (let index = 0; index < left.length; index += 1) {
		const a = left[index] ?? 0;
		const b = right[index] ?? 0;
		dot += a * b;
		leftNorm += a * a;
		rightNorm += b * b;
	}
	if (leftNorm === 0 || rightNorm === 0) return 0;
	return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
};

const matchesValue = (
	actual: unknown,
	expected: EvidenceVectorFilterValue,
): boolean =>
	typeof expected === "object"
		? expected.$in.includes(String(actual))
		: actual === expected;

const matchesFilter = (
	record: EvidenceVectorRecord,
	filter: EvidenceVectorFilter,
): boolean =>
	Object.entries(filter).every(([key, expected]) =>
		matchesValue((record.metadata as Record<string, unknown>)[key], expected),
	);

/**
 * An EvidenceVectorIndex held in memory, for tests. It keeps the behaviour the
 * adapter relies on: namespace and filter are applied before topK, and the
 * test can inspect how many queries ran and the largest topK requested.
 */
export class InMemoryEvidenceVectorIndex implements EvidenceVectorIndex {
	readonly records = new Map<string, EvidenceVectorRecord>();
	queryCount = 0;
	maxTopKSeen = 0;
	failNextMutations = 0;

	private failIfScheduled(): void {
		if (this.failNextMutations > 0) {
			this.failNextMutations -= 1;
			throw new Error("injected vectorize mutation failure");
		}
	}

	async upsert(records: EvidenceVectorRecord[]): Promise<void> {
		this.failIfScheduled();
		for (const record of records) this.records.set(record.id, record);
	}

	async deleteByIds(namespace: string, ids: string[]): Promise<void> {
		this.failIfScheduled();
		for (const id of ids) {
			const record = this.records.get(id);
			if (record !== undefined && record.namespace === namespace)
				this.records.delete(id);
		}
	}

	async query(input: {
		namespace: string;
		vector: number[];
		topK: number;
		filter: EvidenceVectorFilter;
	}): Promise<EvidenceVectorMatch[]> {
		this.queryCount += 1;
		this.maxTopKSeen = Math.max(this.maxTopKSeen, input.topK);
		const scored: { id: string; score: number }[] = [];
		for (const record of this.records.values()) {
			if (record.namespace !== input.namespace) continue;
			if (!matchesFilter(record, input.filter)) continue;
			scored.push({
				id: record.id,
				score: cosine(input.vector, record.values),
			});
		}
		return scored
			.sort((left, right) =>
				right.score !== left.score
					? right.score - left.score
					: left.id.localeCompare(right.id),
			)
			.slice(0, input.topK);
	}

	async fetchValues(ids: string[]): Promise<Map<string, number[]>> {
		const values = new Map<string, number[]>();
		for (const id of ids) {
			const record = this.records.get(id);
			if (record !== undefined) values.set(id, record.values);
		}
		return values;
	}
}
