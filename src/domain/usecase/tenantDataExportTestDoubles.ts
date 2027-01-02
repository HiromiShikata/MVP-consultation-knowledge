import type {
	TenantDataExport,
	TenantDataExportPart,
} from "../entity/TenantDataExport";
import type { ObjectStorage } from "./adapter-interface/repository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";
import type {
	TenantDataExportFileRowPage,
	TenantDataExportRowPage,
	TenantDataRepository,
	TenantDataRow,
} from "./adapter-interface/repository/TenantDataRepository";

export class InMemoryObjectStorage {
	readonly objects = new Map<
		string,
		{ bytes: Uint8Array; contentType: string }
	>();
	readonly getCalls: string[] = [];
	readonly deleteCalls: string[] = [];
	async put(key: string, body: ArrayBuffer, contentType: string) {
		const bytes = new Uint8Array(body);
		this.objects.set(key, { bytes, contentType });
		return { sizeBytes: bytes.byteLength };
	}
	async head(key: string) {
		const object = this.objects.get(key);
		return object ? { sizeBytes: object.bytes.byteLength } : null;
	}
	async get(key: string) {
		this.getCalls.push(key);
		const object = this.objects.get(key);
		if (!object) return null;
		return {
			body: new Response(object.bytes.buffer.slice(0) as ArrayBuffer)
				.body as ReadableStream,
			contentType: object.contentType,
			sizeBytes: object.bytes.byteLength,
		};
	}
	async delete(key: string) {
		this.deleteCalls.push(key);
		this.objects.delete(key);
	}
}

export const asObjectStorage = (storage: InMemoryObjectStorage) =>
	storage as unknown as ObjectStorage;

export class InMemoryTenantDataExportRepository
	implements TenantDataExportRepository
{
	readonly exports: TenantDataExport[] = [];
	readonly parts: { exportId: string; part: TenantDataExportPart }[] = [];
	async save(dataExport: TenantDataExport) {
		const index = this.exports.findIndex(({ id }) => id === dataExport.id);
		if (index >= 0) this.exports[index] = dataExport;
		else this.exports.push(dataExport);
	}
	async findById(tenantId: string, id: string) {
		return (
			this.exports.find((e) => e.id === id && e.tenantId === tenantId) ?? null
		);
	}
	async listByTenant(tenantId: string) {
		return this.exports.filter((e) => e.tenantId === tenantId);
	}
	async claimLease(id: string, nowIso: string, leaseUntilIso: string) {
		const dataExport = this.exports.find((e) => e.id === id);
		if (
			dataExport === undefined ||
			dataExport.status !== "preparing" ||
			(dataExport.leaseUntilIso !== null &&
				Date.parse(dataExport.leaseUntilIso) > Date.parse(nowIso))
		)
			return false;
		dataExport.leaseUntilIso = leaseUntilIso;
		return true;
	}
	async listPreparing(nowIso: string, limit: number) {
		return this.exports
			.filter(
				(e) =>
					e.status === "preparing" &&
					(e.leaseUntilIso === null ||
						Date.parse(e.leaseUntilIso) <= Date.parse(nowIso)),
			)
			.slice(0, limit);
	}
	async listCleanupTargetIds(nowIso: string, limit: number) {
		const withParts = new Set(this.parts.map(({ exportId }) => exportId));
		return this.exports
			.filter(
				(e) =>
					withParts.has(e.id) &&
					(e.status === "failed" ||
						(e.expiresAtIso !== null &&
							Date.parse(e.expiresAtIso) <= Date.parse(nowIso))),
			)
			.slice(0, limit)
			.map((e) => e.id);
	}
	async savePart(exportId: string, part: TenantDataExportPart) {
		const index = this.parts.findIndex(
			(p) =>
				p.exportId === exportId &&
				p.part.kind === part.kind &&
				p.part.sequence === part.sequence,
		);
		if (index >= 0) this.parts[index] = { exportId, part };
		else this.parts.push({ exportId, part });
	}
	async listParts(exportId: string, kind: TenantDataExportPart["kind"]) {
		return this.parts
			.filter((p) => p.exportId === exportId && p.part.kind === kind)
			.map((p) => p.part)
			.sort((a, b) => a.sequence - b.sequence);
	}
	async deletePart(
		exportId: string,
		kind: TenantDataExportPart["kind"],
		sequence: number,
	) {
		const index = this.parts.findIndex(
			(p) =>
				p.exportId === exportId &&
				p.part.kind === kind &&
				p.part.sequence === sequence,
		);
		if (index >= 0) this.parts.splice(index, 1);
	}
}

export type TenantDataExportReadCall = {
	table: string;
	excludeColumns: string[];
	afterRowid: number;
	limit: number;
};

/**
 * Serves rows in rowid order (the array index plus one), one page per call, the
 * way the D1 repository does. The excluded columns are dropped from each row.
 */
export class InMemoryTenantData {
	readonly readCalls: TenantDataExportReadCall[] = [];
	constructor(private readonly tables: Record<string, TenantDataRow[]>) {}

	private matchesTenant(row: TenantDataRow, tenantId: string) {
		return row.tenant_id === tenantId || row.id === tenantId;
	}

	async listExportRows(input: {
		tenantId: string;
		table: string;
		excludeColumns: string[];
		afterRowid: number;
		limit: number;
	}): Promise<TenantDataExportRowPage> {
		this.readCalls.push({
			table: input.table,
			excludeColumns: input.excludeColumns,
			afterRowid: input.afterRowid,
			limit: input.limit,
		});
		const rows = this.tables[input.table] ?? [];
		const page: TenantDataExportRowPage["rows"] = [];
		for (
			let index = input.afterRowid;
			index < rows.length && page.length < input.limit;
			index++
		) {
			const row = rows[index];
			if (row === undefined || !this.matchesTenant(row, input.tenantId))
				continue;
			page.push({
				rowid: index + 1,
				row: Object.fromEntries(
					Object.entries(row).filter(
						([key]) => !input.excludeColumns.includes(key),
					),
				),
			});
		}
		return { rows: page };
	}

	async listExportFileRows(input: {
		tenantId: string;
		source: { table: string; keyColumn: string; sizeColumn: string | null };
		afterRowid: number;
		limit: number;
	}): Promise<TenantDataExportFileRowPage> {
		const rows = this.tables[input.source.table] ?? [];
		const files: TenantDataExportFileRowPage["files"] = [];
		for (
			let index = input.afterRowid;
			index < rows.length && files.length < input.limit;
			index++
		) {
			const row = rows[index];
			if (row === undefined || !this.matchesTenant(row, input.tenantId))
				continue;
			const key = row[input.source.keyColumn];
			if (typeof key !== "string") continue;
			const size =
				input.source.sizeColumn === null ? null : row[input.source.sizeColumn];
			files.push({
				rowid: index + 1,
				key,
				sizeBytes: typeof size === "number" ? size : null,
			});
		}
		return { files };
	}

	async listObjectKeys(tenantId: string) {
		return (this.tables.consultation_recordings ?? [])
			.filter((row) => row.tenant_id === tenantId)
			.flatMap((row) => [row.object_key, row.thumbnail_key])
			.filter((key): key is string => typeof key === "string");
	}
}

export const asTenantData = (data: InMemoryTenantData) =>
	data as unknown as TenantDataRepository;
