import { describe, expect, it, vi } from "vitest";
import { CloudflareEvidenceVectorIndex } from "./CloudflareEvidenceVectorIndex";

const fakeBinding = (
	overrides: {
		query?: ReturnType<typeof vi.fn>;
		upsert?: ReturnType<typeof vi.fn>;
		deleteByIds?: ReturnType<typeof vi.fn>;
	} = {},
) => ({
	upsert: overrides.upsert ?? vi.fn(async () => ({ count: 1 })),
	deleteByIds: overrides.deleteByIds ?? vi.fn(async () => ({ count: 1 })),
	query:
		overrides.query ??
		vi.fn(async () => ({ matches: [] as { id: string; score?: number }[] })),
});

describe("CloudflareEvidenceVectorIndex upsert", () => {
	it("sends each record with its tenant namespace and consultation metadata", async () => {
		const binding = fakeBinding();
		await new CloudflareEvidenceVectorIndex(binding).upsert([
			{
				id: "passage-1",
				namespace: "tenant-a",
				values: [0.5, 0.25],
				metadata: {
					kind: "consultationPassage",
					organizationId: "sales",
					assigneeUserId: "user-1",
				},
			},
		]);
		expect(binding.upsert).toHaveBeenCalledTimes(1);
		expect(binding.upsert).toHaveBeenCalledWith([
			{
				id: "passage-1",
				values: [0.5, 0.25],
				namespace: "tenant-a",
				metadata: {
					kind: "consultationPassage",
					organizationId: "sales",
					assigneeUserId: "user-1",
				},
			},
		]);
	});

	it("sends the shared flag of a reference document passage as a boolean in its metadata", async () => {
		const binding = fakeBinding();
		await new CloudflareEvidenceVectorIndex(binding).upsert([
			{
				id: "section-1",
				namespace: "tenant-a",
				values: [1, 0],
				metadata: {
					kind: "referenceDocumentPassage",
					organizationId: "sales",
					sharedToChildOrganizations: true,
				},
			},
		]);
		expect(binding.upsert).toHaveBeenCalledWith([
			expect.objectContaining({
				id: "section-1",
				namespace: "tenant-a",
				metadata: {
					kind: "referenceDocumentPassage",
					organizationId: "sales",
					sharedToChildOrganizations: true,
				},
			}),
		]);
	});

	it("propagates a rejected Vectorize upsert so the caller can retry", async () => {
		const binding = fakeBinding({
			upsert: vi.fn(async () => {
				throw new Error("vectorize unavailable");
			}),
		});
		await expect(
			new CloudflareEvidenceVectorIndex(binding).upsert([
				{
					id: "passage-1",
					namespace: "tenant-a",
					values: [1, 0],
					metadata: {
						kind: "consultationPassage",
						organizationId: "sales",
						assigneeUserId: "user-1",
					},
				},
			]),
		).rejects.toThrow("vectorize unavailable");
	});
});

describe("CloudflareEvidenceVectorIndex query", () => {
	it("sends the namespace, the filter, a topK within 100, and asks for no vector values", async () => {
		const binding = fakeBinding();
		const filter = {
			kind: "consultationPassage",
			organizationId: { $in: ["sales", "hr"] },
		};
		await new CloudflareEvidenceVectorIndex(binding).query({
			namespace: "tenant-a",
			vector: [1, 0],
			topK: 50,
			filter,
		});
		expect(binding.query).toHaveBeenCalledTimes(1);
		const [vector, options] = binding.query.mock.calls[0] as [
			number[],
			{
				namespace?: string;
				filter?: unknown;
				topK?: number;
				returnValues?: boolean;
			},
		];
		expect(vector).toEqual([1, 0]);
		expect(options.namespace).toBe("tenant-a");
		expect(options.filter).toEqual(filter);
		expect(options.topK).toBeLessThanOrEqual(100);
		expect(options.topK).toBe(50);
		expect(options.returnValues).toBe(false);
	});

	it("caps the topK it sends at 100 when the caller asks for more", async () => {
		const binding = fakeBinding();
		await new CloudflareEvidenceVectorIndex(binding).query({
			namespace: "tenant-a",
			vector: [1, 0],
			topK: 500,
			filter: { kind: "referenceDocumentPassage" },
		});
		const [, options] = binding.query.mock.calls[0] as [
			number[],
			{ topK?: number },
		];
		expect(options.topK).toBeLessThanOrEqual(100);
	});

	it("returns the match ids in the order Vectorize ranks them", async () => {
		const binding = fakeBinding({
			query: vi.fn(async () => ({
				matches: [
					{ id: "passage-2", score: 0.9 },
					{ id: "passage-1", score: 0.5 },
				],
			})),
		});
		const ids = await new CloudflareEvidenceVectorIndex(binding).query({
			namespace: "tenant-a",
			vector: [1, 0],
			topK: 10,
			filter: { kind: "consultationPassage" },
		});
		expect(ids.map((match) => match.id)).toEqual(["passage-2", "passage-1"]);
	});

	it("propagates a rejected Vectorize query instead of returning an empty list", async () => {
		const binding = fakeBinding({
			query: vi.fn(async () => {
				throw new Error("query failed");
			}),
		});
		await expect(
			new CloudflareEvidenceVectorIndex(binding).query({
				namespace: "tenant-a",
				vector: [1, 0],
				topK: 10,
				filter: { kind: "consultationPassage" },
			}),
		).rejects.toThrow("query failed");
	});
});

describe("CloudflareEvidenceVectorIndex deleteByIds", () => {
	it("deletes by id only, because the Vectorize delete call takes no namespace argument", async () => {
		const binding = fakeBinding();
		await new CloudflareEvidenceVectorIndex(binding).deleteByIds("tenant-a", [
			"passage-1",
			"passage-2",
		]);
		expect(binding.deleteByIds).toHaveBeenCalledTimes(1);
		expect(binding.deleteByIds).toHaveBeenCalledWith([
			"passage-1",
			"passage-2",
		]);
	});

	it("propagates a rejected Vectorize delete so the caller can retry", async () => {
		const binding = fakeBinding({
			deleteByIds: vi.fn(async () => {
				throw new Error("delete failed");
			}),
		});
		await expect(
			new CloudflareEvidenceVectorIndex(binding).deleteByIds("tenant-a", [
				"passage-1",
			]),
		).rejects.toThrow("delete failed");
	});
});
