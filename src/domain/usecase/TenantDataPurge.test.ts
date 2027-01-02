import { describe, expect, it } from "vitest";
import type {
	EvidenceVectorBatch,
	TenantDataRepository,
} from "./adapter-interface/repository/TenantDataRepository";
import type {
	EvidenceVectorIndex,
	EvidenceVectorRecord,
} from "./evidenceVectorIndex";
import { TenantDataPurge } from "./TenantDataPurge";

type PurgeCall =
	| ["listTenantIdsDueForDeletion", string]
	| ["listObjectKeys", string]
	| ["listEvidenceVectorBatch", string, number]
	| ["deleteEvidenceVectorBatch", string, string[]]
	| ["deleteByIds", string, string[]]
	| ["listUserEmails", string]
	| ["listUserEmailsOfOtherTenants", string, string[]]
	| ["deleteEmailVerifications", string[]]
	| ["deleteRowsBatch", string, string, number];

class FakeTenantDataRepository implements TenantDataRepository {
	readonly calls: PurgeCall[] = [];
	private readonly dueTenantIds: string[];
	private pendingPassageIds: string[];
	private readonly objectKeys: string[];

	constructor(
		dueTenantIds: string[],
		passageIds: string[],
		objectKeys: string[] = [],
	) {
		this.dueTenantIds = dueTenantIds;
		this.pendingPassageIds = passageIds;
		this.objectKeys = objectKeys;
	}

	async listTenantIdsDueForDeletion(nowIso: string): Promise<string[]> {
		this.calls.push(["listTenantIdsDueForDeletion", nowIso]);
		return this.dueTenantIds;
	}

	async listRows(): Promise<Record<string, unknown>[]> {
		return [];
	}

	async listObjectKeys(tenantId: string): Promise<string[]> {
		this.calls.push(["listObjectKeys", tenantId]);
		return this.objectKeys;
	}

	async listEvidenceVectorBatch(
		tenantId: string,
		limit: number,
	): Promise<EvidenceVectorBatch | null> {
		this.calls.push(["listEvidenceVectorBatch", tenantId, limit]);
		if (this.pendingPassageIds.length === 0) return null;
		return {
			source: "consultationEmbedding",
			passageIds: this.pendingPassageIds,
			lastRowId: 1,
		};
	}

	async deleteEvidenceVectorBatch(
		tenantId: string,
		batch: EvidenceVectorBatch,
	): Promise<void> {
		this.calls.push(["deleteEvidenceVectorBatch", tenantId, batch.passageIds]);
		this.pendingPassageIds = [];
	}

	async listUserEmails(tenantId: string): Promise<string[]> {
		this.calls.push(["listUserEmails", tenantId]);
		return [];
	}

	async listUserEmailsOfOtherTenants(
		tenantId: string,
		emails: string[],
	): Promise<string[]> {
		this.calls.push(["listUserEmailsOfOtherTenants", tenantId, emails]);
		return [];
	}

	async deleteEmailVerifications(emails: string[]): Promise<void> {
		this.calls.push(["deleteEmailVerifications", emails]);
	}

	async deleteRowsBatch(
		tenantId: string,
		table: string,
		limit: number,
	): Promise<number> {
		this.calls.push(["deleteRowsBatch", tenantId, table, limit]);
		return 0;
	}
}

class FakeEvidenceVectorIndex implements EvidenceVectorIndex {
	readonly calls: PurgeCall[];
	failDeletes = false;

	constructor(calls: PurgeCall[]) {
		this.calls = calls;
	}

	async upsert(_records: EvidenceVectorRecord[]): Promise<void> {}

	async deleteByIds(namespace: string, ids: string[]): Promise<void> {
		this.calls.push(["deleteByIds", namespace, ids]);
		if (this.failDeletes) throw new Error("vector delete failed");
	}

	async query(_input: {
		namespace: string;
		vector: number[];
		topK: number;
		filter: Record<string, string | number | boolean | { $in: string[] }>;
	}): Promise<{ id: string; score: number }[]> {
		return [];
	}

	async fetchValues(_ids: string[]): Promise<Map<string, number[]>> {
		return new Map();
	}
}

const runPurge = (
	tenantData: FakeTenantDataRepository,
	evidenceVectors?: EvidenceVectorIndex,
) =>
	TenantDataPurge({
		tenantData,
		objects: { delete: async () => {} },
		clock: { nowIso: () => "2027-04-01T00:00:00.000Z" },
		evidenceVectors,
	});

const rowDeletions = (calls: PurgeCall[]) =>
	calls.filter((call) => call[0] === "deleteRowsBatch");

describe("TenantDataPurge evidence vectors", () => {
	it("removes the tenant's evidence vectors before deleting its rows", async () => {
		const tenantData = new FakeTenantDataRepository(
			["tenant-a"],
			["passage-a"],
		);
		const calls = tenantData.calls;
		const index = new FakeEvidenceVectorIndex(calls);

		await runPurge(tenantData, index);

		expect(calls.findIndex((call) => call[0] === "deleteByIds")).toBeLessThan(
			calls.findIndex((call) => call[0] === "deleteRowsBatch"),
		);
	});

	it("asks the index to delete only the ids of the batch, under the tenant's namespace", async () => {
		const tenantData = new FakeTenantDataRepository(
			["tenant-a"],
			["tenant-a-passage-1", "tenant-a-passage-2"],
		);
		const index = new FakeEvidenceVectorIndex(tenantData.calls);

		await runPurge(tenantData, index);

		expect(tenantData.calls).toContainEqual([
			"deleteByIds",
			"tenant-a",
			["tenant-a-passage-1", "tenant-a-passage-2"],
		]);
	});

	it("keeps the tenant's rows and does not report it purged when the vector delete fails, then purges it on the next run", async () => {
		const tenantData = new FakeTenantDataRepository(
			["tenant-a"],
			["passage-a"],
		);
		const index = new FakeEvidenceVectorIndex(tenantData.calls);
		index.failDeletes = true;

		await expect(runPurge(tenantData, index)).rejects.toBeInstanceOf(
			AggregateError,
		);
		expect(rowDeletions(tenantData.calls)).toEqual([]);

		index.failDeletes = false;
		expect((await runPurge(tenantData, index)).purgedTenantIds).toEqual([
			"tenant-a",
		]);
		expect(rowDeletions(tenantData.calls).at(-1)).toEqual([
			"deleteRowsBatch",
			"tenant-a",
			"tenants",
			1000,
		]);
	});

	it("does not touch the index when no evidence vector index is given", async () => {
		const tenantData = new FakeTenantDataRepository(
			["tenant-a"],
			["passage-a"],
		);

		await runPurge(tenantData);

		expect(tenantData.calls.some((call) => call[0] === "deleteByIds")).toBe(
			false,
		);
		expect(rowDeletions(tenantData.calls).at(-1)).toEqual([
			"deleteRowsBatch",
			"tenant-a",
			"tenants",
			1000,
		]);
	});
});

describe("TenantDataPurge export parts", () => {
	it("deletes the stored export part files, and the export parts before the export row", async () => {
		const tenantData = new FakeTenantDataRepository(
			["tenant-1"],
			[],
			["tenant-1/exports/export-1/body-1.ndjson"],
		);
		const deletedObjects: string[] = [];
		await TenantDataPurge({
			tenantData,
			objects: {
				delete: async (key) => {
					deletedObjects.push(key);
				},
			},
			clock: { nowIso: () => "2027-04-01T00:00:00.000Z" },
		});
		expect(deletedObjects).toEqual(["tenant-1/exports/export-1/body-1.ndjson"]);
		const tables = rowDeletions(tenantData.calls).map((call) => call[2]);
		expect(tables).toContain("tenant_export_parts");
		expect(tables.indexOf("tenant_export_parts")).toBeLessThan(
			tables.indexOf("tenant_data_exports"),
		);
	});
});
