import { afterEach, describe, expect, it, vi } from "vitest";
import type { Role } from "../../../../domain/entity/Role";
import type { TenantContract } from "../../../../domain/entity/TenantContract";
import type { TenantDataExport } from "../../../../domain/entity/TenantDataExport";
import { TenantDataExportStep } from "../../../../domain/usecase/TenantDataExportAdvance";
import { InMemoryTenantAuditLogRepository } from "../../../../domain/usecase/testDoubles";
import {
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "../../../../domain/usecase/tenantDataExportTestDoubles";
import { InMemoryTenantContractRepository } from "../../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import {
	makeApp,
	ownerUser,
	password,
	tenant,
} from "../../../../adapter/endpoint/rest/testApp";
import {
	dataExportDownloadHref,
	listDataExportFiles,
	listDataExports,
	requestDataExport,
} from "./dataExportRequests";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("dataExportRequests", () => {
	it("lists exports with GET /api/tenant/data-exports", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ items: [] }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);
		await expect(listDataExports()).resolves.toEqual({ items: [] });
		expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/tenant/data-exports");
	});

	it("requests an export with POST and returns the created summary", async () => {
		const created = {
			id: "export-2",
			status: "ready",
			requestedAtIso: "2026-12-28T00:00:00Z",
			expiresAtIso: "2027-01-04T00:00:00Z",
		};
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify(created), {
					status: 201,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);
		await expect(requestDataExport()).resolves.toEqual(created);
		expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/tenant/data-exports");
		expect(
			(fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.method,
		).toBe("POST");
	});

	it("builds the download href from the export id", () => {
		expect(dataExportDownloadHref("export-1")).toBe(
			"/api/tenant/data-exports/export-1/download",
		);
		expect(dataExportDownloadHref("a/b")).toBe(
			"/api/tenant/data-exports/a%2Fb/download",
		);
	});

	it("reads the file list of an export created through the assembled application", async () => {
		const videoBytes = new TextEncoder().encode("VIDEO-BYTES")
			.buffer as ArrayBuffer;
		const storage = new InMemoryObjectStorage();
		await storage.put("recordings/a.mp4", videoBytes, "video/mp4");
		const dataExports = new InMemoryTenantDataExportRepository();
		const tenantData = new InMemoryTenantData({
			tenants: [{ id: tenant.id }],
			consultation_recordings: [
				{
					id: "rec-1",
					tenant_id: tenant.id,
					object_key: "recordings/a.mp4",
				},
			],
			consultation_recording_chunks: [
				{
					recording_id: "rec-1",
					sequence: 1,
					tenant_id: tenant.id,
					object_key: "recordings/a.mp4",
					byte_size: 11,
				},
			],
		});
		const exporterRole: Role = {
			id: "role-exporter",
			tenantId: tenant.id,
			name: "Exporter",
			fixed: null,
			permissions: ["exportTenantData"],
			viewScope: { kind: "wholeTenant" },
		};
		const contract: TenantContract = {
			tenantId: tenant.id,
			planId: "standard",
			status: "active",
			currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
			currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
			cancelRequestedAtIso: null,
			deletionScheduledAtIso: null,
			stripeCustomerId: null,
			stripeSubscriptionId: null,
			lastStripeEventAtIso: null,
		};
		const app = makeApp(
			{
				roles: [exporterRole],
				grants: [{ userId: ownerUser.id, roleId: exporterRole.id }],
			},
			{
				identity: {},
				operatorErrors: {},
				paidSignUp: { signUp: {}, billing: {} },
				attemptLimits: {
					reserve: async () => ({
						allowed: true,
						windowStartIso: "2026-12-28T00:00:00.000Z",
					}),
					release: async () => {},
					deleteWindowsStartedBefore: async () => {},
				},
				hashCode: async (value: string) => `hashcode:${value}`,
				audit: {
					auditLogs: new InMemoryTenantAuditLogRepository(),
					dataExports,
					tenantData,
					objectStorage: storage,
					newId: () => "export-1",
				},
				contracts: new InMemoryTenantContractRepository([contract]),
				usages: {},
				plans: [],
			} as never,
		);
		const login = await app.request("/api/login", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email: ownerUser.email, password }),
		});
		expect(login.status).toBe(200);
		const cookie = "knowledge_session=session-token";
		vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			headers.set("cookie", cookie);
			return app.request(String(input), { ...init, headers });
		});
		const created = await requestDataExport();
		expect(created.status).toBe("preparing");
		let current: TenantDataExport | undefined = dataExports.exports[0];
		for (let i = 0; i < 1000 && current?.status === "preparing"; i++)
			current = (
				await TenantDataExportStep(
					{
						tenantData,
						dataExports,
						objectStorage: storage,
						clock: { nowIso: () => "2026-12-28T00:00:00.000Z" },
					},
					current,
				)
			).dataExport;
		expect(current?.status).toBe("ready");
		await expect(listDataExportFiles(created.id)).resolves.toEqual({
			items: [{ index: 0, name: "a.mp4", sizeBytes: 11 }],
		});
	});
});
