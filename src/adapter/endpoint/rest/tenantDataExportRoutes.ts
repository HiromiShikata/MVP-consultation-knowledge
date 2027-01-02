import { Hono, type Context } from "hono";
import { errorResponse } from "./auth";
import { tenantContractAccessDenial } from "./tenantContractAccessGate";
import {
	createTenantAuditRecorder,
	tenantAuditEntry,
} from "./tenantAuditRecorder";
import {
	isTenantDataExportDownloadable,
	TENANT_DATA_EXPORT_STEPS_PER_RUN,
	type TenantDataExport,
	type TenantDataExportPart,
} from "../../../domain/entity/TenantDataExport";
import type {
	Clock,
	ObjectStorage,
} from "../../../domain/usecase/adapter-interface/repository";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import type { TenantContractRepository } from "../../../domain/usecase/adapter-interface/repository/TenantContractRepository";
import type { TenantDataExportRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataExportRepository";
import type { TenantDataRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import { TenantDataExportRequest } from "../../../domain/usecase/TenantDataExportRequest";
import { TenantDataExportAdvanceSteps } from "../../../domain/usecase/TenantDataExportAdvance";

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
	/** Called once when an export is marked failed. */
	notifyFailure?: (error: Error, dataExport: TenantDataExport) => Promise<void>;
};

const exportSummaryJson = (dataExport: TenantDataExport) => ({
	id: dataExport.id,
	status: dataExport.status,
	requestedByUserId: dataExport.requestedByUserId,
	requestedAtIso: dataExport.requestedAtIso,
	expiresAtIso: dataExport.expiresAtIso,
});

type TenantDataExportFileEntry = {
	key: string;
	name: string;
	sizeBytes: number | null;
};

/** Concatenates stored objects in order, one object at a time, so the body never sits in memory whole. */
const concatenatedStream = (
	keys: string[],
	objectStorage: ObjectStorage,
): ReadableStream<Uint8Array> => {
	let next = 0;
	let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			for (;;) {
				if (reader === null) {
					if (next >= keys.length) {
						controller.close();
						return;
					}
					const key = keys[next];
					next += 1;
					const object =
						key === undefined ? null : await objectStorage.get(key, null);
					if (object === null) {
						controller.error(new Error("export part is missing"));
						return;
					}
					reader =
						object.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
				}
				const chunk = await reader.read();
				if (chunk.done) {
					reader = null;
					continue;
				}
				controller.enqueue(chunk.value);
				return;
			}
		},
		async cancel() {
			await reader?.cancel();
		},
	});
};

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

	const advanceSteps = (dataExport: TenantDataExport) =>
		TenantDataExportAdvanceSteps(
			{
				tenantData: deps.tenantData,
				dataExports: deps.dataExports,
				objectStorage: deps.objectStorage,
				clock: deps.clock,
				notifyFailure: deps.notifyFailure,
			},
			dataExport,
			TENANT_DATA_EXPORT_STEPS_PER_RUN,
		);

	/** Runs up to one scheduled run's steps after the response is sent. Without an execution context, the scheduled drain continues the export. */
	const inBackground = (context: Context, work: () => Promise<unknown>) => {
		let executionContext: { waitUntil(promise: Promise<unknown>): void };
		try {
			executionContext = context.executionCtx;
		} catch {
			return;
		}
		executionContext.waitUntil(
			work().catch((error: unknown) => {
				console.error("tenant data export step failed", error);
			}),
		);
	};

	const readManifestPage = async (
		part: TenantDataExportPart,
	): Promise<TenantDataExportFileEntry[] | null> => {
		const object = await deps.objectStorage.get(part.objectKey, null);
		if (object === null) return null;
		const parsed: unknown = await new Response(object.body).json();
		return Array.isArray(parsed) && parsed.every(isFileEntry) ? parsed : null;
	};

	/** Reads every manifest page of an export, in order. */
	const allManifestEntries = async (
		dataExport: TenantDataExport,
	): Promise<{ index: number; entry: TenantDataExportFileEntry }[] | null> => {
		const parts = await deps.dataExports.listParts(dataExport.id, "manifest");
		const items: { index: number; entry: TenantDataExportFileEntry }[] = [];
		for (const part of parts) {
			const entries = await readManifestPage(part);
			if (entries === null) return null;
			for (const [offset, entry] of entries.entries())
				items.push({ index: part.firstItem + offset, entry });
		}
		return items;
	};

	routes.post("/tenant/data-exports", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const dataExport = await TenantDataExportRequest(
			{
				dataExports: deps.dataExports,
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
		inBackground(context, () => advanceSteps(dataExport));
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
		const bodyParts = await deps.dataExports.listParts(dataExport.id, "body");
		if (bodyParts.length === 0) return errorResponse(context, "notFound", 404);
		await recordDownload(context, guarded.who, dataExport.id);
		return new Response(
			concatenatedStream(
				bodyParts.map((part) => part.objectKey),
				deps.objectStorage,
			),
			{
				headers: {
					"content-type": "application/json",
					"content-disposition": `attachment; filename="tenant-data-export-${dataExport.id}.json"`,
				},
			},
		);
	});

	/** Lists the stored files of one export by index, with each file's name and size. Only the small manifest pages are read. */
	routes.get("/tenant/data-exports/:id/files", async (context) => {
		const guarded = await guard(context);
		if ("response" in guarded) return guarded.response;
		const dataExport = await downloadableExport(
			guarded.who.tenantId,
			context.req.param("id"),
			deps.clock.nowIso(),
		);
		if (typeof dataExport === "string") return refuse(context, dataExport);
		const items = await allManifestEntries(dataExport);
		if (items === null) return errorResponse(context, "notFound", 404);
		return context.json({
			items: items.map(({ index, entry: { name, sizeBytes } }) => ({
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
		const position = Number(index);
		const part = (
			await deps.dataExports.listParts(dataExport.id, "manifest")
		).find(
			(candidate) =>
				position >= candidate.firstItem &&
				position < candidate.firstItem + candidate.itemCount,
		);
		if (part === undefined) return errorResponse(context, "notFound", 404);
		const entries = await readManifestPage(part);
		const entry = entries?.[position - part.firstItem];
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

	return routes;
}
