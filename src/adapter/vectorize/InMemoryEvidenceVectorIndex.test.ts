import { describe, expect, it } from "vitest";
import type { EvidenceVectorRecord } from "../../domain/usecase/evidenceVectorIndex";
import { InMemoryEvidenceVectorIndex } from "./InMemoryEvidenceVectorIndex";

const consultationRecord = (
	id: string,
	namespace: string,
	values: number[],
	organizationId: string,
	assigneeUserId: string,
): EvidenceVectorRecord => ({
	id,
	namespace,
	values,
	metadata: { kind: "consultationPassage", organizationId, assigneeUserId },
});

describe("InMemoryEvidenceVectorIndex query", () => {
	it("returns the ids of the best cosine matches first", async () => {
		const index = new InMemoryEvidenceVectorIndex();
		await index.upsert([
			consultationRecord("far", "tenant", [0, 1], "sales", "user-1"),
			consultationRecord("near", "tenant", [1, 0.1], "sales", "user-1"),
			consultationRecord("same", "tenant", [1, 0], "sales", "user-1"),
		]);
		const ids = await index.query({
			namespace: "tenant",
			vector: [1, 0],
			topK: 3,
			filter: { kind: "consultationPassage" },
		});
		expect(ids.map((match) => match.id)).toEqual(["same", "near", "far"]);
	});

	it("searches only the requested namespace", async () => {
		const index = new InMemoryEvidenceVectorIndex();
		await index.upsert([
			consultationRecord("mine", "tenant", [1, 0], "sales", "user-1"),
			consultationRecord("theirs", "other", [1, 0], "sales", "user-1"),
		]);
		const ids = await index.query({
			namespace: "tenant",
			vector: [1, 0],
			topK: 10,
			filter: { kind: "consultationPassage" },
		});
		expect(ids.map((match) => match.id)).toEqual(["mine"]);
	});

	it("applies every filter key as an AND and reads {$in} as membership", async () => {
		const index = new InMemoryEvidenceVectorIndex();
		await index.upsert([
			consultationRecord("a", "tenant", [1, 0], "sales", "user-1"),
			consultationRecord("b", "tenant", [1, 0], "hr", "user-1"),
			consultationRecord("c", "tenant", [1, 0], "sales", "user-2"),
			consultationRecord("d", "tenant", [1, 0], "legal", "user-1"),
		]);
		const ids = await index.query({
			namespace: "tenant",
			vector: [1, 0],
			topK: 10,
			filter: {
				kind: "consultationPassage",
				assigneeUserId: "user-1",
				organizationId: { $in: ["sales", "hr"] },
			},
		});
		expect(ids.map((match) => match.id).sort()).toEqual(["a", "b"]);
	});

	it("returns at most topK ids and records the largest topK it was asked for", async () => {
		const index = new InMemoryEvidenceVectorIndex();
		await index.upsert(
			[1, 2, 3, 4, 5].map((n) =>
				consultationRecord(`p${n}`, "tenant", [1, n / 10], "sales", "user-1"),
			),
		);
		const first = await index.query({
			namespace: "tenant",
			vector: [1, 0],
			topK: 2,
			filter: { kind: "consultationPassage" },
		});
		expect(first).toHaveLength(2);
		await index.query({
			namespace: "tenant",
			vector: [1, 0],
			topK: 100,
			filter: { kind: "consultationPassage" },
		});
		expect(index.maxTopKSeen).toBe(100);
		expect(index.queryCount).toBe(2);
	});
});

describe("InMemoryEvidenceVectorIndex failure injection", () => {
	it("throws on each upsert or delete while failNextMutations is positive, then succeeds", async () => {
		const index = new InMemoryEvidenceVectorIndex();
		index.failNextMutations = 2;
		const record = consultationRecord(
			"p1",
			"tenant",
			[1, 0],
			"sales",
			"user-1",
		);
		await expect(index.upsert([record])).rejects.toThrow();
		await expect(index.deleteByIds("tenant", ["p1"])).rejects.toThrow();
		expect(index.failNextMutations).toBe(0);
		await index.upsert([record]);
		expect(index.records.get("p1")).toEqual(record);
	});

	it("leaves the stored records unchanged by a failed upsert", async () => {
		const index = new InMemoryEvidenceVectorIndex();
		index.failNextMutations = 1;
		await expect(
			index.upsert([
				consultationRecord("p1", "tenant", [1, 0], "sales", "user-1"),
			]),
		).rejects.toThrow();
		expect(index.records.has("p1")).toBe(false);
	});
});
