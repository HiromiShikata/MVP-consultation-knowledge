import { describe, expect, it } from "vitest";
import { FixedClock } from "./testDoubles";
import { TenantDataExportRequest } from "./TenantDataExportRequest";
import {
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "./tenantDataExportTestDoubles";

describe("TenantDataExportRequest", () => {
	it("records a preparing export and returns at once, without reading rows or writing any object", async () => {
		const storage = new InMemoryObjectStorage();
		const exports = new InMemoryTenantDataExportRepository();
		const tenantData = new InMemoryTenantData({
			users: [{ id: "u-a", tenant_id: "tenant-a", email: "a@example.com" }],
		});
		const dataExport = await TenantDataExportRequest(
			{
				dataExports: exports,
				clock: new FixedClock("2026-12-28T00:00:00.000Z"),
				newId: () => "export-1",
			},
			{ tenantId: "tenant-a", requestedByUserId: "u-a" },
		);
		expect(dataExport).toEqual({
			id: "export-1",
			tenantId: "tenant-a",
			requestedByUserId: "u-a",
			status: "preparing",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
			progress: {
				section: 0,
				afterRowid: 0,
				bodySequence: 0,
				manifestSequence: 0,
				fileIndex: 0,
				filesOpened: false,
			},
			failureCount: 0,
			leaseUntilIso: null,
		});
		expect(exports.exports).toEqual([dataExport]);
		expect(tenantData.readCalls).toEqual([]);
		expect(storage.objects.size).toBe(0);
		expect(storage.getCalls).toEqual([]);
	});
});
