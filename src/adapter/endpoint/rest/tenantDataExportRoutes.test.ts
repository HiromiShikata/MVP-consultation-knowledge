import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	TENANT_DATA_EXPORT_PAGE_ROWS,
	TENANT_DATA_EXPORT_STEPS_PER_RUN,
	type TenantDataExport,
} from "../../../domain/entity/TenantDataExport";
import { TenantDataExportStep } from "../../../domain/usecase/TenantDataExportAdvance";
import {
	asObjectStorage,
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
	asTenantData,
} from "../../../domain/usecase/tenantDataExportTestDoubles";
import {
	FixedClock,
	InMemoryTenantAuditLogRepository,
} from "../../../domain/usecase/testDoubles";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import {
	type TenantDataExportAuthorization,
	createTenantDataExportRoutes,
} from "./tenantDataExportRoutes";

const endedContract = (tenantId: string): TenantContract => ({
	tenantId,
	planId: "plan",
	status: "ended",
	currentPeriodStartIso: "2026-10-01T00:00:00.000Z",
	currentPeriodEndIso: "2026-11-01T00:00:00.000Z",
	cancelRequestedAtIso: "2026-10-15T00:00:00.000Z",
	deletionScheduledAtIso: "2027-01-30T00:00:00.000Z",
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

const setup = (authorization: TenantDataExportAuthorization) => {
	const tables = {
		organizations: [{ id: "org-a", tenant_id: "tenant-a", name: "A社" }],
		users: [
			{
				id: "u-a",
				tenant_id: "tenant-a",
				name: "A",
				email: "a@example.com",
				password_hash: "PH-SECRET",
			},
			{
				id: "u-b",
				tenant_id: "tenant-b",
				name: "B",
				email: "b@example.com",
				password_hash: "PH-OTHER",
			},
		],
		sessions: [{ token_hash: "TOKEN-SECRET", tenant_id: "tenant-a" }],
		tenant_identity_providers: [
			{ tenant_id: "tenant-a", encrypted_client_secret: "SSO-SECRET" },
		],
		consultations: [
			{ id: "c-a", tenant_id: "tenant-a", title: "PASSAGE-A" },
			{ id: "c-b", tenant_id: "tenant-b", title: "PASSAGE-B" },
		],
		consultation_recordings: [
			{ id: "rec-a", tenant_id: "tenant-a", object_key: "r-a.webm" },
			{ id: "rec-b", tenant_id: "tenant-b", object_key: "r-b.webm" },
		],
		consultation_recording_chunks: [
			{
				recording_id: "rec-a",
				sequence: 1,
				tenant_id: "tenant-a",
				object_key: "r-a.webm",
				byte_size: 7,
			},
			{
				recording_id: "rec-b",
				sequence: 1,
				tenant_id: "tenant-b",
				object_key: "r-b.webm",
				byte_size: 7,
			},
		],
	};
	const storage = new InMemoryObjectStorage();
	storage.objects.set("r-a.webm", {
		bytes: new TextEncoder().encode("AUDIO-A"),
		contentType: "video/webm",
	});
	storage.objects.set("r-b.webm", {
		bytes: new TextEncoder().encode("AUDIO-B"),
		contentType: "video/webm",
	});
	const dataExports = new InMemoryTenantDataExportRepository();
	const auditLogs = new InMemoryTenantAuditLogRepository();
	const app = new Hono().route(
		"/api",
		createTenantDataExportRoutes({
			auditLogs,
			contracts: new InMemoryTenantContractRepository([
				endedContract("tenant-a"),
			]),
			dataExports,
			tenantData: asTenantData(new InMemoryTenantData(tables)),
			objectStorage: asObjectStorage(storage),
			clock: new FixedClock("2026-12-28T00:00:00.000Z"),
			newId: (() => {
				let n = 0;
				return () => `export-${++n}`;
			})(),
			authorize: async () => authorization,
		}),
	);
	return { app, storage, auditLogs, dataExports, tables };
};

/** Runs the steps a scheduled run would run, until the export is ready. */
const prepare = async (setupResult: ReturnType<typeof setup>) => {
	const { dataExports, tables, storage } = setupResult;
	const deps = {
		tenantData: asTenantData(new InMemoryTenantData(tables)),
		dataExports,
		objectStorage: asObjectStorage(storage),
		clock: new FixedClock("2026-12-28T00:00:00.000Z"),
	};
	let current: TenantDataExport | undefined = dataExports.exports[0];
	for (let i = 0; i < 1000 && current?.status === "preparing"; i++) {
		const result = await TenantDataExportStep(deps, current);
		current = result.dataExport;
	}
	expect(current?.status).toBe("ready");
};

const allowed: TenantDataExportAuthorization = {
	status: "ok",
	userId: "u-a",
	tenantId: "tenant-a",
};

describe("tenant data export routes", () => {
	it("creates an export as preparing and lists only the tenant's exports", async () => {
		const setupResult = setup(allowed);
		const created = await setupResult.app.request("/api/tenant/data-exports", {
			method: "POST",
		});
		expect(created.status).toBe(201);
		expect(await created.json()).toEqual(
			expect.objectContaining({ id: "export-1", status: "preparing" }),
		);
		const list = await setupResult.app.request("/api/tenant/data-exports");
		const body = (await list.json()) as {
			items: { id: string; status: string }[];
		};
		expect(body.items).toEqual([
			expect.objectContaining({ id: "export-1", status: "preparing" }),
		]);
	});

	it("refuses the download and the file list while the export is preparing", async () => {
		const { app } = setup(allowed);
		await app.request("/api/tenant/data-exports", { method: "POST" });
		const download = await app.request(
			"/api/tenant/data-exports/export-1/download",
		);
		expect(download.status).toBe(409);
		const files = await app.request("/api/tenant/data-exports/export-1/files");
		expect(files.status).toBe(409);
	});

	it("runs the steps in the background after the response until a small export is ready", async () => {
		const setupResult = setup(allowed);
		const background: Promise<unknown>[] = [];
		const created = await setupResult.app.request(
			"/api/tenant/data-exports",
			{ method: "POST" },
			undefined,
			{
				waitUntil: (promise: Promise<unknown>) => background.push(promise),
				passThroughOnException: () => {},
			} as unknown as ExecutionContext,
		);
		expect(created.status).toBe(201);
		expect(background.length).toBe(1);
		await Promise.all(background);
		expect(setupResult.dataExports.exports[0]?.status).toBe("ready");
	});

	it("runs at most the scheduled step budget in the background and leaves the rest to the scheduled run", async () => {
		const setupResult = setup(allowed);
		const rowCount =
			TENANT_DATA_EXPORT_PAGE_ROWS * TENANT_DATA_EXPORT_STEPS_PER_RUN;
		for (let i = 0; i < rowCount; i++)
			setupResult.tables.consultations.push({
				id: `bulk-${i}`,
				tenant_id: "tenant-a",
				title: "BULK",
			});
		const saves = vi.spyOn(setupResult.dataExports, "save");
		const background: Promise<unknown>[] = [];
		await setupResult.app.request(
			"/api/tenant/data-exports",
			{ method: "POST" },
			undefined,
			{
				waitUntil: (promise: Promise<unknown>) => background.push(promise),
				passThroughOnException: () => {},
			} as unknown as ExecutionContext,
		);
		await Promise.all(background);
		// One save for the request itself, then one save per step.
		expect(saves).toHaveBeenCalledTimes(1 + TENANT_DATA_EXPORT_STEPS_PER_RUN);
		expect(setupResult.dataExports.exports[0]?.status).toBe("preparing");
		await prepare(setupResult);
	});

	it("keeps other tenants' rows and secrets out of the downloaded export", async () => {
		const setupResult = setup(allowed);
		await setupResult.app.request("/api/tenant/data-exports", {
			method: "POST",
		});
		await prepare(setupResult);
		const download = await setupResult.app.request(
			"/api/tenant/data-exports/export-1/download",
		);
		expect(download.status).toBe(200);
		expect(download.headers.get("content-type")).toBe("application/json");
		const text = await download.text();
		expect(text).toContain("PASSAGE-A");
		for (const leaked of [
			"PASSAGE-B",
			"PH-SECRET",
			"PH-OTHER",
			"TOKEN-SECRET",
			"SSO-SECRET",
			"b@example.com",
			"r-b.webm",
		])
			expect(text).not.toContain(leaked);
		expect(JSON.parse(text)).toEqual(
			expect.objectContaining({ tenantId: "tenant-a" }),
		);
	});

	it("records each download of an export in the audit log", async () => {
		const setupResult = setup(allowed);
		await setupResult.app.request("/api/tenant/data-exports", {
			method: "POST",
		});
		await prepare(setupResult);
		await setupResult.app.request("/api/tenant/data-exports/export-1/download");
		expect(
			setupResult.auditLogs.logs.filter(
				(log) => log.action === "dataExportDownload",
			),
		).toEqual([
			expect.objectContaining({
				action: "dataExportDownload",
				targetType: "export",
				targetId: "export-1",
			}),
		]);
	});

	it("downloads one listed file by index and refuses an index outside the manifest", async () => {
		const setupResult = setup(allowed);
		const { app } = setupResult;
		await app.request("/api/tenant/data-exports", { method: "POST" });
		await prepare(setupResult);
		const listed = await app.request("/api/tenant/data-exports/export-1/files");
		expect(await listed.json()).toEqual({
			items: [{ index: 0, name: "r-a.webm", sizeBytes: 7 }],
		});
		const file = await app.request("/api/tenant/data-exports/export-1/files/0");
		expect(file.status).toBe(200);
		expect(await file.text()).toBe("AUDIO-A");
		const outside = await app.request(
			"/api/tenant/data-exports/export-1/files/1",
		);
		expect(outside.status).toBe(404);
	});

	it("refuses a user without exportTenantData with 403", async () => {
		const { app } = setup({ status: "forbidden" });
		const response = await app.request("/api/tenant/data-exports", {
			method: "POST",
		});
		expect(response.status).toBe(403);
	});

	it("refuses an unauthenticated request with 401", async () => {
		const { app } = setup({ status: "unauthenticated" });
		const response = await app.request("/api/tenant/data-exports");
		expect(response.status).toBe(401);
	});
});
