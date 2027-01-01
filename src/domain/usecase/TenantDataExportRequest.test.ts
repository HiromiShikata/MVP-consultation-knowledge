import { describe, expect, it } from "vitest";
import { FixedClock } from "./testDoubles";
import { TenantDataExportRequest } from "./TenantDataExportRequest";
import {
	asObjectStorage,
	asTenantData,
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "./tenantDataExportTestDoubles";

const seededTables = () => ({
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
	consultation_passages: [
		{
			id: "p-a",
			consultation_id: "c-a",
			tenant_id: "tenant-a",
			text: "PASSAGE-A",
		},
	],
});

describe("TenantDataExportRequest", () => {
	it("stores the tenant's rows without secrets or other tenants' data, and lists its files by key", async () => {
		const storage = new InMemoryObjectStorage();
		const exports = new InMemoryTenantDataExportRepository();
		const dataExport = await TenantDataExportRequest(
			{
				tenantData: asTenantData(new InMemoryTenantData(seededTables())),
				dataExports: exports,
				objectStorage: asObjectStorage(storage),
				clock: new FixedClock("2026-12-28T00:00:00.000Z"),
				newId: () => "export-1",
			},
			{ tenantId: "tenant-a", requestedByUserId: "u-a" },
		);
		expect(dataExport).toEqual({
			id: "export-1",
			tenantId: "tenant-a",
			requestedByUserId: "u-a",
			status: "ready",
			objectKey: "tenant-exports/tenant-a/export-1.json",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
		});
		expect(exports.exports).toEqual([dataExport]);

		const stored = storage.objects.get("tenant-exports/tenant-a/export-1.json");
		const text = new TextDecoder().decode(stored?.bytes);
		for (const secret of [
			"PH-SECRET",
			"TH-SECRET",
			"SESSION-SECRET",
			"PH-OTHER",
			"b@example.com",
			"tenant-b",
			"r-b.webm",
		])
			expect(text).not.toContain(secret);
		expect(text).toContain("PASSAGE-A");
		const body = JSON.parse(text) as {
			tables: Record<string, Array<Record<string, unknown>>>;
			files: Array<{ index: number; key: string }>;
		};
		expect(body.tables.users?.[0]).not.toHaveProperty("password_hash");
		expect(body.tables.invitations).toBeUndefined();
		expect(body.tables).not.toHaveProperty("sessions");
		expect(body.files).toEqual([{ index: 0, key: "recordings/r-a.webm" }]);
	});

	it("references recording files by key without reading them", async () => {
		const storage = new InMemoryObjectStorage();
		await TenantDataExportRequest(
			{
				tenantData: asTenantData(new InMemoryTenantData(seededTables())),
				dataExports: new InMemoryTenantDataExportRepository(),
				objectStorage: asObjectStorage(storage),
				clock: new FixedClock("2026-12-28T00:00:00.000Z"),
				newId: () => "export-2",
			},
			{ tenantId: "tenant-a", requestedByUserId: "u-a" },
		);
		expect(storage.getCalls).toEqual([]);
	});

	it("records a failed export and rethrows when storing the object fails", async () => {
		const exports = new InMemoryTenantDataExportRepository();
		const storage = new InMemoryObjectStorage();
		storage.put = async () => {
			throw new Error("r2 unavailable");
		};
		await expect(
			TenantDataExportRequest(
				{
					tenantData: asTenantData(new InMemoryTenantData(seededTables())),
					dataExports: exports,
					objectStorage: asObjectStorage(storage),
					clock: new FixedClock("2026-12-28T00:00:00.000Z"),
					newId: () => "export-3",
				},
				{ tenantId: "tenant-a", requestedByUserId: "u-a" },
			),
		).rejects.toThrow("r2 unavailable");
		expect(exports.exports).toEqual([
			expect.objectContaining({
				id: "export-3",
				status: "failed",
				objectKey: null,
				expiresAtIso: null,
			}),
		]);
	});
});
