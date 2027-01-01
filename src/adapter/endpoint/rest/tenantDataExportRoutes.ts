import { Hono, type Context } from "hono";
import { errorResponse } from "./auth";
import { tenantContractAccessDenial } from "./tenantContractAccessGate";
import {
	createTenantAuditRecorder,
	tenantAuditEntry,
} from "./tenantAuditRecorder";
import {
	isTenantDataExportDownloadable,
	type TenantDataExport,
} from "../../../domain/entity/TenantDataExport";
import type {
	Clock,
	ObjectStorage,
} from "../../../domain/usecase/adapter-interface/repository";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import type { TenantContractRepository } from "../../../domain/usecase/adapter-interface/repository/TenantContractRepository";
import type { TenantDataExportRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataExportRepository";
import type { TenantDataRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import {
	type TenantDataExportFileEntry,
	TenantDataExportRequest,
	tenantDataExportFilesKeyOf,
} from "../../../domain/usecase/TenantDataExportRequest";

export type TenantDataExportAuthorization =
	| { status: "ok"; userId: string; tenantId: string }
	| { status: "unauthenticated" }
	| { status: "forbidden" };

export type TenantDataExportRoutesDeps = {
	auditLogs: TenantAuditLogRepository;
	contracts: TenantContractRepository;
	dataExports: TenantDataExportRepository;
	tenantData: TenantDataRepository;
	objectStorage: ObjectStorage;
	clock: Clock;
	newId: () => string;
	/** Must accept only a signed-in user who holds exportTenantData. */
	authorize: (context: Context) => Promise<TenantDataExportAuthorization>;
};

const exportSummaryJson = (dataExport: TenantDataExport) => ({
	id: dataExport.id,
	status: dataExport.status,
	requestedByUserId: dataExport.requestedByUserId,
	requestedAtIso: dataExport.requestedAtIso,
	expiresAtIso: dataExport.expiresAtIso,
});

const isFileEntry = (value: unknown): value is TenantDataExportFileEntry =>
	typeof value === "object" &&
	value !== null &&
	"key" in value &&
	typeof value.key === "string" &&
	"name" in value &&
	typeof value.name === "string" &&
	"sizeBytes" in value &&
	(typeof value.sizeBytes === "number" || value.sizeBytes === null);

export function createTenantDataExportRoutes(deps: TenantDataExportRoutesDeps) {
	const routes = new Hono();
	const recordAudit = createTenantAuditRecorder({
		auditLogs: deps.auditLogs,
		clock: deps.clock,
		newId: deps.newId,
	});

	/** Returns the acting tenant user, or the response that refuses the request. Export stays open after the contract ends. */
	const guard = async (context: Context) => {
		const who = await deps.authorize(context);
		if (who.status === "unauthenticated")
			return { response: errorResponse(context, "invalidCredentials", 401) };
		if (who.status === "forbidden")
			return { response: errorResponse(context, "forbidden", 403) };
		const denial = tenantContractAccessDenial({
			contract: await deps.contracts.findByTenantId(who.tenantId),
			routeKind: "billingOrExport",
			nowIso: deps.clock.nowIso(),
		});
		if (denial !== null)
			return { response: context.json({ error: { code: denial.code } }, 403) };
		return { who };
	};

	const recordDownload = (
		context: Context,
		who: { tenantId: string; userId: string },
		exportId: string,
	) =>
		recordAudit(
			tenantAuditEntry(context, {
				tenantId: who.tenantId,
				userId: who.userId,
				action: "dataExportDownload",
				targetType: "export",
				targetId: exportId,
			}),
		);

	/** Returns the export when it belongs to the tenant and can still be downloaded. */
	const downloadableExport = async (
		tenantId: string,
		id: string,
		nowIso: string,
	): Promise<TenantDataExport | "notFound" | "notReady" | "expired"> => {
		const dataExport = await deps.dataExports.findById(tenantId, id);
		if (dataExport === null) return "notFound";
		if (isTenantDataExportDownloadable(dataExport, nowIso)) return dataExport;
		if (dataExport.status === "ready" && dataExport.expiresAtIso !== null)
			return "expired";
		return "notReady";
	};

	const refuse = (
		context: Context,
		result: "notFound" | "notReady" | "expired",
	) =>
		result === "notFound"
			? context.json({ error: { code: "notFound" } }, 404)
			: result === "notReady"
				? context.json({ error: { code: "exportNotReady" } }, 409)
				: context.json({ error: { code: "exportExpired" } }, 410);

	routes.post("/tenant/data-exports", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const dataExport = await TenantDataExportRequest(
			{
				tenantData: deps.tenantData,
				dataExports: deps.dataExports,
				objectStorage: deps.objectStorage,
				clock: deps.clock,
				newId: deps.newId,
			},
			{ tenantId: guarded.who.tenantId, requestedByUserId: guarded.who.userId },
		);
		await recordAudit(
			tenantAuditEntry(context, {
				tenantId: guarded.who.tenantId,
				userId: guarded.who.userId,
				action: "dataExportRequest",
				targetType: "export",
				targetId: dataExport.id,
			}),
		);
		return context.json(exportSummaryJson(dataExport), 201);
	});

	routes.get("/tenant/data-exports", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const exports = await deps.dataExports.listByTenant(guarded.who.tenantId);
		return context.json({ items: exports.map(exportSummaryJson) });
	});

	routes.get("/tenant/data-exports/:id/download", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const dataExport = await downloadableExport(
			guarded.who.tenantId,
			context.req.param("id"),
			deps.clock.nowIso(),
		);
		if (typeof dataExport === "string") return refuse(context, dataExport);
		const object = await deps.objectStorage.get(
			dataExport.objectKey ?? "",
			null,
		);
		if (object === null) return errorResponse(context, "notFound", 404);
		await recordDownload(context, guarded.who, dataExport.id);
		return new Response(object.body, {
			headers: {
				"content-type": object.contentType,
				"content-disposition": `attachment; filename="tenant-data-export-${dataExport.id}.json"`,
			},
		});
	});

	/** Lists the stored files of one export by index, with each file's name and size. The files are not loaded here. */
	routes.get("/tenant/data-exports/:id/files", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const dataExport = await downloadableExport(
			guarded.who.tenantId,
			context.req.param("id"),
			deps.clock.nowIso(),
		);
		if (typeof dataExport === "string") return refuse(context, dataExport);
		const entries = await readFileManifest(dataExport);
		if (entries === null) return errorResponse(context, "notFound", 404);
		return context.json({
			items: entries.map(({ name, sizeBytes }, index) => ({
				index,
				name,
				sizeBytes,
			})),
		});
	});

	/** Streams one stored file of an export. The file must be listed in that export's own manifest. */
	routes.get("/tenant/data-exports/:id/files/:index", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const index = context.req.param("index");
		if (!/^\d+$/.test(index)) return errorResponse(context, "notFound", 404);
		const dataExport = await downloadableExport(
			guarded.who.tenantId,
			context.req.param("id"),
			deps.clock.nowIso(),
		);
		if (typeof dataExport === "string") return refuse(context, dataExport);
		const entries = await readFileManifest(dataExport);
		const entry = entries?.[Number(index)];
		if (entry === undefined) return errorResponse(context, "notFound", 404);
		const object = await deps.objectStorage.get(entry.key, null);
		if (object === null) return errorResponse(context, "notFound", 404);
		await recordDownload(context, guarded.who, dataExport.id);
		return new Response(object.body, {
			headers: {
				"content-type": object.contentType,
				"content-disposition": `attachment; filename="tenant-data-export-${dataExport.id}-file-${index}"`,
			},
		});
	});

	/** Reads only the manifest of file entries, which is small, not the export body. */
	const readFileManifest = async (
		dataExport: TenantDataExport,
	): Promise<TenantDataExportFileEntry[] | null> => {
		if (dataExport.objectKey === null) return null;
		const manifest = await deps.objectStorage.get(
			tenantDataExportFilesKeyOf(dataExport.objectKey),
			null,
		);
		if (manifest === null) return null;
		const parsed: unknown = await new Response(manifest.body).json();
		return Array.isArray(parsed) && parsed.every(isFileEntry) ? parsed : null;
	};

	return routes;
}
