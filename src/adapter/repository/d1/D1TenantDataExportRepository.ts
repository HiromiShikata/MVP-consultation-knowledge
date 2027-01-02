import {
	initialTenantDataExportProgress,
	type TenantDataExport,
	type TenantDataExportPart,
	type TenantDataExportProgress,
} from "../../../domain/entity/TenantDataExport";
import type { TenantDataExportRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataExportRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	id: string;
	tenant_id: string;
	requested_by_user_id: string;
	status: TenantDataExport["status"];
	requested_at_iso: string;
	expires_at_iso: string | null;
	progress_json: string;
	failure_count: number;
	lease_until_iso: string | null;
};

type PartRow = {
	kind: TenantDataExportPart["kind"];
	sequence: number;
	object_key: string;
	first_item: number;
	item_count: number;
};

const toExport = (row: Row): TenantDataExport => ({
	id: row.id,
	tenantId: row.tenant_id,
	requestedByUserId: row.requested_by_user_id,
	status: row.status,
	requestedAtIso: row.requested_at_iso,
	expiresAtIso: row.expires_at_iso,
	progress: JSON.parse(row.progress_json) as TenantDataExportProgress,
	failureCount: row.failure_count,
	leaseUntilIso: row.lease_until_iso,
});

const COLUMNS =
	"id, tenant_id, requested_by_user_id, status, requested_at_iso, expires_at_iso, progress_json, failure_count, lease_until_iso";

export class D1TenantDataExportRepository
	implements TenantDataExportRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(dataExport: TenantDataExport) {
		await this.db
			.prepare(
				`INSERT INTO tenant_data_exports (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT(id) DO UPDATE SET status = excluded.status, expires_at_iso = excluded.expires_at_iso,
				progress_json = excluded.progress_json, failure_count = excluded.failure_count, lease_until_iso = excluded.lease_until_iso`,
			)
			.bind(
				dataExport.id,
				dataExport.tenantId,
				dataExport.requestedByUserId,
				dataExport.status,
				dataExport.requestedAtIso,
				dataExport.expiresAtIso,
				JSON.stringify(dataExport.progress ?? initialTenantDataExportProgress),
				dataExport.failureCount,
				dataExport.leaseUntilIso,
			)
			.run();
	}

	async findById(tenantId: string, id: string) {
		const row = await this.db
			.prepare(
				`SELECT ${COLUMNS} FROM tenant_data_exports WHERE id = ? AND tenant_id = ?`,
			)
			.bind(id, tenantId)
			.first<Row>();
		return row ? toExport(row) : null;
	}

	async listByTenant(tenantId: string) {
		const result = await this.db
			.prepare(
				`SELECT ${COLUMNS} FROM tenant_data_exports WHERE tenant_id = ? ORDER BY requested_at_iso, id`,
			)
			.bind(tenantId)
			.all<Row>();
		return result.results.map(toExport);
	}

	/** The conditional update takes the lease only when it is free or expired; the read-back tells whether this call took it. */
	async claimLease(id: string, nowIso: string, leaseUntilIso: string) {
		await this.db
			.prepare(
				`UPDATE tenant_data_exports SET lease_until_iso = ?
				WHERE id = ? AND status = 'preparing' AND (lease_until_iso IS NULL OR lease_until_iso <= ?)`,
			)
			.bind(leaseUntilIso, id, nowIso)
			.run();
		const row = await this.db
			.prepare("SELECT lease_until_iso FROM tenant_data_exports WHERE id = ?")
			.bind(id)
			.first<{ lease_until_iso: string | null }>();
		return row?.lease_until_iso === leaseUntilIso;
	}

	async listPreparing(nowIso: string, limit: number) {
		const result = await this.db
			.prepare(
				`SELECT ${COLUMNS} FROM tenant_data_exports
				WHERE status = 'preparing' AND (lease_until_iso IS NULL OR lease_until_iso <= ?)
				ORDER BY requested_at_iso, id LIMIT ?`,
			)
			.bind(nowIso, limit)
			.all<Row>();
		return result.results.map(toExport);
	}

	async listCleanupTargetIds(nowIso: string, limit: number) {
		const result = await this.db
			.prepare(
				`SELECT DISTINCT e.id AS id FROM tenant_data_exports e
				JOIN tenant_export_parts p ON p.export_id = e.id
				WHERE e.status = 'failed' OR (e.expires_at_iso IS NOT NULL AND e.expires_at_iso <= ?)
				ORDER BY e.id LIMIT ?`,
			)
			.bind(nowIso, limit)
			.all<{ id: string }>();
		return result.results.map((row) => row.id);
	}

	async savePart(exportId: string, part: TenantDataExportPart) {
		await this.db
			.prepare(
				`INSERT INTO tenant_export_parts (export_id, kind, sequence, object_key, first_item, item_count)
				VALUES (?, ?, ?, ?, ?, ?)
				ON CONFLICT(export_id, kind, sequence) DO UPDATE SET object_key = excluded.object_key,
				first_item = excluded.first_item, item_count = excluded.item_count`,
			)
			.bind(
				exportId,
				part.kind,
				part.sequence,
				part.objectKey,
				part.firstItem,
				part.itemCount,
			)
			.run();
	}

	async listParts(exportId: string, kind: TenantDataExportPart["kind"]) {
		const result = await this.db
			.prepare(
				`SELECT kind, sequence, object_key, first_item, item_count FROM tenant_export_parts
				WHERE export_id = ? AND kind = ? ORDER BY sequence`,
			)
			.bind(exportId, kind)
			.all<PartRow>();
		return result.results.map((row) => ({
			kind: row.kind,
			sequence: row.sequence,
			objectKey: row.object_key,
			firstItem: row.first_item,
			itemCount: row.item_count,
		}));
	}

	async deletePart(
		exportId: string,
		kind: TenantDataExportPart["kind"],
		sequence: number,
	) {
		await this.db
			.prepare(
				"DELETE FROM tenant_export_parts WHERE export_id = ? AND kind = ? AND sequence = ?",
			)
			.bind(exportId, kind, sequence)
			.run();
	}
}
