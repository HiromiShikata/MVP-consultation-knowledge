import type { TenantDataExport } from "../entity/TenantDataExport";
import type { ObjectStorage } from "./adapter-interface/repository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";
import type {
	TenantDataRepository,
	TenantDataRow,
} from "./adapter-interface/repository/TenantDataRepository";

export class InMemoryObjectStorage {
	readonly objects = new Map<
		string,
		{ bytes: Uint8Array; contentType: string }
	>();
	readonly getCalls: string[] = [];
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
}

export const asObjectStorage = (storage: InMemoryObjectStorage) =>
	storage as unknown as ObjectStorage;

export class InMemoryTenantDataExportRepository
	implements TenantDataExportRepository
{
	readonly exports: TenantDataExport[] = [];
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
}

/** Returns the rows of a table for a tenant, and the stored R2 keys of a tenant's files. */
export class InMemoryTenantData {
	constructor(private readonly tables: Record<string, TenantDataRow[]>) {}
	async listRows(tenantId: string, table: string) {
		return (this.tables[table] ?? []).filter(
			(row) => row.tenant_id === tenantId || row.id === tenantId,
		);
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
