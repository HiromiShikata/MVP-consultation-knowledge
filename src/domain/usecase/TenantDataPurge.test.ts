import { describe, expect, it } from "vitest";
import type { TenantDataRepository } from "./adapter-interface/repository/TenantDataRepository";
import type {
	EvidenceVectorIndex,
	EvidenceVectorRecord,
} from "./evidenceVectorIndex";
import { TenantDataPurge } from "./TenantDataPurge";

type PurgeCall =
	| ["listTenantIdsDueForDeletion", string]
	| ["listObjectKeys", string]
	| ["deleteObject", string]
	| ["listEvidenceVectorPassageIds", string]
	| ["deleteByIds", string, string[]]
	| ["listUserEmails", string]
	| ["listUserEmailsOfOtherTenants", string, string[]]
	| ["deleteEmailVerifications", string[]]
	| ["deleteAllRows", string];

class FakeTenantDataRepository implements TenantDataRepository {
	readonly calls: PurgeCall[] = [];
	private readonly dueTenantIds: string[];
	private readonly passageIds: string[];

	constructor(dueTenantIds: string[], passageIds: string[]) {
		this.dueTenantIds = dueTenantIds;
		this.passageIds = passageIds;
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
		return [];
	}

	async listEvidenceVectorPassageIds(tenantId: string): Promise<string[]> {
		this.calls.push(["listEvidenceVectorPassageIds", tenantId]);
		return this.passageIds;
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

	async deleteAllRows(tenantId: string): Promise<void> {
		this.calls.push(["deleteAllRows", tenantId]);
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
	}): Promise<string[]> {
		return [];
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
			calls.findIndex((call) => call[0] === "deleteAllRows"),
		);
	});

	it("asks the index to delete only the ids this tenant's repository lists, under its own namespace", async () => {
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
		expect(tenantData.calls.some((call) => call[0] === "deleteAllRows")).toBe(
			false,
		);

		index.failDeletes = false;
		expect((await runPurge(tenantData, index)).purgedTenantIds).toEqual([
			"tenant-a",
		]);
		expect(
			tenantData.calls.filter((call) => call[0] === "deleteAllRows"),
		).toEqual([["deleteAllRows", "tenant-a"]]);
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
		expect(tenantData.calls).toContainEqual(["deleteAllRows", "tenant-a"]);
	});
});
