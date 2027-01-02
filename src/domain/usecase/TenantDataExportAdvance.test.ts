import { describe, expect, it } from "vitest";
import type { TenantDataExport } from "../entity/TenantDataExport";
import { exportedTenantTables } from "../entity/TenantDataTable";
import type { TenantDataRow } from "./adapter-interface/repository/TenantDataRepository";
import { FixedClock } from "./testDoubles";
import { TenantDataExportCleanup } from "./TenantDataExportCleanup";
import { TenantDataExportRequest } from "./TenantDataExportRequest";
import { TenantDataExportStep } from "./TenantDataExportAdvance";
import {
	asObjectStorage,
	asTenantData,
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "./tenantDataExportTestDoubles";

const NOW = "2026-12-28T00:00:00.000Z";

const seededTables = (): Record<string, Record<string, unknown>[]> => ({
	tenants: [
		{ id: "tenant-a", company_name: "A" },
		{ id: "tenant-b", company_name: "B" },
	],
	organizations: [{ id: "o-a", tenant_id: "tenant-a", name: "Org A" }],
	users: [
		{
			id: "u-a",
			tenant_id: "tenant-a",
			email: "a@example.com",
			password_hash: "PH-SECRET",
		},
		{
			id: "u-b",
			tenant_id: "tenant-b",
			email: "b@example.com",
			password_hash: "PH-OTHER",
		},
	],
	invitations: [{ id: "i-a", tenant_id: "tenant-a", token_hash: "TH-SECRET" }],
	sessions: [
		{ token_hash: "SESSION-SECRET", user_id: "u-a", tenant_id: "tenant-a" },
	],
	consultations: [{ id: "c-a", tenant_id: "tenant-a", title: "Consult A" }],
	consultation_recordings: [
		{
			id: "r-a",
			consultation_id: "c-a",
			tenant_id: "tenant-a",
			object_key: "recordings/r-a.webm",
			thumbnail_key: null,
		},
		{
			id: "r-b",
			consultation_id: "c-b",
			tenant_id: "tenant-b",
			object_key: "recordings/r-b.webm",
			thumbnail_key: null,
		},
	],
	consultation_recording_chunks: [
		{
			recording_id: "r-a",
			sequence: 1,
			tenant_id: "tenant-a",
			object_key: "recordings/r-a-1.webm",
			byte_size: 1234,
		},
		{
			recording_id: "r-b",
			sequence: 1,
			tenant_id: "tenant-b",
			object_key: "recordings/r-b-1.webm",
			byte_size: 99,
		},
	],
	consultation_passages: [
		{
			id: "p-a",
			consultation_id: "c-a",
			tenant_id: "tenant-a",
			text: "PASSAGE-A",
		},
	],
});

/**
 * Serves rows generated from their rowid, so a large table costs no memory. The
 * count of returned rows is kept, and every read is recorded like the real one.
 */
class GeneratedTenantData extends InMemoryTenantData {
	returnedRows = 0;
	constructor(
		private readonly counts: Record<string, number>,
		private readonly rowAt: (table: string, rowid: number) => TenantDataRow,
	) {
		super({});
	}

	override async listExportRows(input: {
		tenantId: string;
		table: string;
		excludeColumns: string[];
		afterRowid: number;
		limit: number;
	}) {
		this.readCalls.push({
			table: input.table,
			excludeColumns: input.excludeColumns,
			afterRowid: input.afterRowid,
			limit: input.limit,
		});
		const count = this.counts[input.table] ?? 0;
		const rows: { rowid: number; row: TenantDataRow }[] = [];
		for (
			let rowid = input.afterRowid + 1;
			rowid <= count && rows.length < input.limit;
			rowid++
		)
			rows.push({
				rowid,
				row: Object.fromEntries(
					Object.entries(this.rowAt(input.table, rowid)).filter(
						([key]) => !input.excludeColumns.includes(key),
					),
				),
			});
		this.returnedRows += rows.length;
		return { rows };
	}

	override async listExportFileRows(input: {
		tenantId: string;
		source: { table: string; keyColumn: string; sizeColumn: string | null };
		afterRowid: number;
		limit: number;
	}) {
		const count = this.counts[input.source.table] ?? 0;
		const files: { rowid: number; key: string; sizeBytes: number | null }[] =
			[];
		for (
			let rowid = input.afterRowid + 1;
			rowid <= count && files.length < input.limit;
			rowid++
		) {
			const row = this.rowAt(input.source.table, rowid);
			const key = row[input.source.keyColumn];
			const size =
				input.source.sizeColumn === null ? null : row[input.source.sizeColumn];
			if (typeof key === "string")
				files.push({
					rowid,
					key,
					sizeBytes: typeof size === "number" ? size : null,
				});
		}
		this.returnedRows += files.length;
		return { files };
	}
}

type Harness = {
	storage: InMemoryObjectStorage;
	exports: InMemoryTenantDataExportRepository;
	data: InMemoryTenantData;
	deps: Parameters<typeof TenantDataExportStep>[0];
	notified: string[];
};

const harness = (
	tables: Record<string, Record<string, unknown>[]>,
	pageRows: number,
): Harness => {
	const storage = new InMemoryObjectStorage();
	const exports = new InMemoryTenantDataExportRepository();
	const data = new InMemoryTenantData(tables);
	const notified: string[] = [];
	return {
		storage,
		exports,
		data,
		notified,
		deps: {
			tenantData: asTenantData(data),
			dataExports: exports,
			objectStorage: asObjectStorage(storage),
			clock: new FixedClock(NOW),
			pageRows,
			notifyFailure: async (_error, dataExport) => {
				notified.push(dataExport.id);
			},
		},
	};
};

const requestExport = async (h: Harness): Promise<TenantDataExport> =>
	TenantDataExportRequest(
		{
			dataExports: h.exports,
			clock: new FixedClock(NOW),
			newId: () => "export-1",
		},
		{ tenantId: "tenant-a", requestedByUserId: "u-a" },
	);

/** Runs steps until the export is no longer preparing. Returns the number of steps. */
const runToEnd = async (
	h: Harness,
	dataExport: TenantDataExport,
	maxSteps = 100000,
): Promise<{ steps: number; last: TenantDataExport }> => {
	let current = dataExport;
	let steps = 0;
	while (current.status === "preparing" && steps < maxSteps) {
		const result = await TenantDataExportStep(h.deps, current);
		current = result.dataExport;
		steps += 1;
		if (result.outcome !== "advanced" && result.outcome !== "finished") break;
	}
	return { steps, last: current };
};

/** Joins the body parts of an export in order and parses the result. */
const readBody = async (h: Harness, id: string) => {
	const parts = await h.exports.listParts(id, "body");
	const chunks = parts.map((part) => {
		const object = h.storage.objects.get(part.objectKey);
		if (object === undefined) throw new Error(`missing ${part.objectKey}`);
		return object.bytes;
	});
	const total = chunks.reduce((sum, bytes) => sum + bytes.byteLength, 0);
	const joined = new Uint8Array(total);
	let offset = 0;
	for (const bytes of chunks) {
		joined.set(bytes, offset);
		offset += bytes.byteLength;
	}
	return JSON.parse(new TextDecoder().decode(joined)) as {
		tenantId: string;
		requestedAtIso: string;
		tables: Record<string, Record<string, unknown>[]>;
		files: { index: number; key: string }[];
	};
};

describe("TenantDataExportStep", () => {
	it("builds the same export content in pages, with the excluded columns never read", async () => {
		const h = harness(seededTables(), 1);
		const started = await requestExport(h);
		const { steps, last } = await runToEnd(h, started);
		expect(last.status).toBe("ready");
		expect(steps).toBeGreaterThan(exportedTenantTables().length);

		const body = await readBody(h, started.id);
		expect(body.tenantId).toBe("tenant-a");
		expect(body.requestedAtIso).toBe(NOW);
		expect(Object.keys(body.tables).sort()).toEqual(
			exportedTenantTables()
				.map((entry) => entry.table)
				.sort(),
		);
		expect(body.tables.users).toEqual([
			{ id: "u-a", tenant_id: "tenant-a", email: "a@example.com" },
		]);
		expect(body.tables.consultation_passages).toEqual([
			{
				id: "p-a",
				consultation_id: "c-a",
				tenant_id: "tenant-a",
				text: "PASSAGE-A",
			},
		]);
		expect(body.files).toEqual([{ index: 0, key: "recordings/r-a-1.webm" }]);
		const text = JSON.stringify(body);
		for (const secret of [
			"PH-SECRET",
			"TH-SECRET",
			"SESSION-SECRET",
			"PH-OTHER",
			"b@example.com",
			"r-b.webm",
		])
			expect(text).not.toContain(secret);

		const usersCalls = h.data.readCalls.filter((c) => c.table === "users");
		expect(usersCalls.length).toBeGreaterThan(0);
		for (const call of usersCalls)
			expect(call.excludeColumns).toEqual(["password_hash"]);
		for (const call of h.data.readCalls) expect(call.limit).toBe(1);
	});

	it("lists the file entries with sizes from the stored size column, without reading any stored object", async () => {
		const h = harness(seededTables(), 200);
		const started = await requestExport(h);
		await runToEnd(h, started);
		const manifest = await h.exports.listParts(started.id, "manifest");
		expect(manifest).toEqual([
			{
				kind: "manifest",
				sequence: 1,
				objectKey: `tenant-exports/tenant-a/export-1/files-000001.json`,
				firstItem: 0,
				itemCount: 1,
			},
		]);
		const page = JSON.parse(
			new TextDecoder().decode(
				h.storage.objects.get(manifest[0]?.objectKey ?? "")?.bytes,
			),
		) as { key: string; name: string; sizeBytes: number | null }[];
		expect(page).toEqual([
			{ key: "recordings/r-a-1.webm", name: "r-a-1.webm", sizeBytes: 1234 },
		]);
		expect(h.storage.getCalls).toEqual([]);
	});

	it("advances one piece per step and never marks an export ready before its last piece", async () => {
		const h = harness(seededTables(), 200);
		const started = await requestExport(h);
		const first = await TenantDataExportStep(h.deps, started);
		expect(first.outcome).toBe("advanced");
		expect(first.dataExport.status).toBe("preparing");
		expect(first.dataExport.progress.section).toBe(1);
		expect(first.dataExport.progress.bodySequence).toBe(1);
		const partsAfterFirst = h.exports.parts.length;
		expect(partsAfterFirst).toBe(1);
	});

	it("does nothing when another step holds the lease", async () => {
		const h = harness(seededTables(), 200);
		const started = await requestExport(h);
		const [a, b] = await Promise.all([
			TenantDataExportStep(h.deps, started),
			TenantDataExportStep(h.deps, started),
		]);
		expect([a.outcome, b.outcome].sort()).toEqual(["advanced", "busy"]);
		expect(h.exports.parts.length).toBe(1);
		expect(h.data.readCalls.length).toBe(1);
	});

	it("keeps the position after a failed piece, and marks the export failed on the third failure in a row", async () => {
		const h = harness(seededTables(), 200);
		const started = await requestExport(h);
		h.storage.put = async () => {
			throw new Error("r2 unavailable");
		};
		let current = started;
		const outcomes: string[] = [];
		for (let i = 0; i < 3; i++) {
			const result = await TenantDataExportStep(h.deps, current);
			outcomes.push(result.outcome);
			current = result.dataExport;
		}
		expect(outcomes).toEqual(["retry", "retry", "failed"]);
		expect(current.status).toBe("failed");
		expect(current.failureCount).toBe(3);
		expect(h.notified).toEqual(["export-1"]);

		const recovered = harness(seededTables(), 200);
		const again = await requestExport(recovered);
		const recoveredPut = recovered.storage.put.bind(recovered.storage);
		let failedOnce = false;
		recovered.storage.put = async (key, body, type) => {
			if (!failedOnce) {
				failedOnce = true;
				throw new Error("r2 unavailable once");
			}
			return recoveredPut(key, body, type);
		};
		const retry = await TenantDataExportStep(recovered.deps, again);
		expect(retry.outcome).toBe("retry");
		expect(retry.dataExport.progress.bodySequence).toBe(0);
		const resumed = await runToEnd(recovered, retry.dataExport);
		expect(resumed.last.status).toBe("ready");
		expect(resumed.last.failureCount).toBe(0);
		expect((await readBody(recovered, again.id)).tables.users?.length).toBe(1);
	});

	it("removes the stored parts of an expired export and keeps its row", async () => {
		const h = harness(seededTables(), 200);
		const started = await requestExport(h);
		const { last } = await runToEnd(h, started);
		expect(h.exports.parts.length).toBeGreaterThan(0);
		const expired = { ...last, expiresAtIso: "2026-12-27T00:00:00.000Z" };
		await h.exports.save(expired);

		const removed = await TenantDataExportCleanup(
			{
				dataExports: h.exports,
				objectStorage: asObjectStorage(h.storage),
				clock: new FixedClock(NOW),
			},
			{ limit: 10, partLimit: 1000 },
		);
		expect(removed).toBe(1);
		expect(h.exports.parts).toEqual([]);
		expect(h.storage.deleteCalls.length).toBeGreaterThan(0);
		expect(h.storage.objects.size).toBe(0);
		expect(h.exports.exports).toEqual([expired]);
	});

	it("keeps the JSON whole when a page ends exactly on a table's last row or on an empty table", async () => {
		const tables = seededTables();
		tables.consultation_passages = Array.from({ length: 9 }, (_, i) => ({
			id: `p-${i}`,
			consultation_id: "c-a",
			tenant_id: "tenant-a",
			text: `発話 ${i}`,
		}));
		tables.consultation_recording_chunks = Array.from(
			{ length: 6 },
			(_, i) => ({
				recording_id: "r-a",
				sequence: i + 1,
				tenant_id: "tenant-a",
				object_key: `recordings/r-a-${i + 1}.webm`,
				byte_size: 10 + i,
			}),
		);
		const h = harness(tables, 3);
		const started = await requestExport(h);
		const { last } = await runToEnd(h, started);
		expect(last.status).toBe("ready");
		const body = await readBody(h, started.id);
		expect(body.tables.consultation_passages?.map((row) => row.id)).toEqual(
			Array.from({ length: 9 }, (_, i) => `p-${i}`),
		);
		expect(body.tables.consultation_recording_chunks?.length).toBe(6);
		expect(body.tables).not.toHaveProperty("sessions");
		expect(body.files.map((file) => file.index)).toEqual([0, 1, 2, 3, 4, 5]);
	});

	it("removes an expired export's parts a few at a time, so one run makes a bounded number of calls", async () => {
		const h = harness(seededTables(), 1);
		const started = await requestExport(h);
		const { last } = await runToEnd(h, started);
		const partCount = h.exports.parts.length;
		expect(partCount).toBeGreaterThan(3);
		await h.exports.save({ ...last, expiresAtIso: "2026-12-27T00:00:00.000Z" });
		const cleanup = (partLimit: number) =>
			TenantDataExportCleanup(
				{
					dataExports: h.exports,
					objectStorage: asObjectStorage(h.storage),
					clock: new FixedClock(NOW),
				},
				{ limit: 10, partLimit },
			);
		await cleanup(2);
		expect(h.storage.deleteCalls.length).toBe(2);
		expect(h.exports.parts.length).toBe(partCount - 2);
		await cleanup(1000);
		expect(h.exports.parts).toEqual([]);
		expect(h.storage.deleteCalls.length).toBe(partCount);
	});

	it("exports a 360-hour recording (216,000 passages and 43,200 files) in bounded pages", async () => {
		const passageCount = 216_000;
		const fileCount = 43_200;
		const data = new GeneratedTenantData(
			{
				consultation_passages: passageCount,
				consultation_recording_chunks: fileCount,
			},
			(table, rowid) =>
				table === "consultation_passages"
					? {
							id: `p-${rowid}`,
							consultation_id: "c-a",
							tenant_id: "tenant-a",
							text: `発話 ${rowid}`,
						}
					: {
							recording_id: "r-a",
							sequence: rowid,
							tenant_id: "tenant-a",
							object_key: `recordings/r-a-${rowid}.webm`,
							byte_size: 100_000 + rowid,
						},
		);
		const storage = new InMemoryObjectStorage();
		const exports = new InMemoryTenantDataExportRepository();
		const h: Harness = {
			storage,
			exports,
			data,
			notified: [],
			deps: {
				tenantData: asTenantData(data),
				dataExports: exports,
				objectStorage: asObjectStorage(storage),
				clock: new FixedClock(NOW),
				pageRows: 200,
			},
		};
		const started = await requestExport(h);
		const { steps, last } = await runToEnd(h, started, 5000);
		expect(last.status).toBe("ready");

		const passageReads = data.readCalls.filter(
			(c) => c.table === "consultation_passages",
		);
		expect(
			passageReads.reduce((sum, c) => sum + c.limit, 0) / passageReads.length,
		).toBe(200);
		expect(Math.max(...data.readCalls.map((c) => c.limit))).toBe(200);
		expect(data.returnedRows).toBe(passageCount + fileCount * 2);
		const bodyParts = await h.exports.listParts(started.id, "body");
		const largestPart = Math.max(
			...bodyParts.map(
				(part) => storage.objects.get(part.objectKey)?.bytes.byteLength ?? 0,
			),
		);
		expect(largestPart).toBeLessThan(200 * 1024);
		expect(storage.getCalls).toEqual([]);
		const manifest = await h.exports.listParts(started.id, "manifest");
		expect(manifest.reduce((sum, part) => sum + part.itemCount, 0)).toBe(
			fileCount,
		);
		expect(steps).toBeGreaterThanOrEqual(passageCount / 200 + fileCount / 200);
	}, 120_000);
});
