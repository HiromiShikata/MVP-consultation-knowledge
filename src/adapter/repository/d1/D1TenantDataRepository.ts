import {
	TENANT_EMAIL_KEYED_TABLES,
	TENANT_LINKED_TABLES,
	TENANT_OWNED_TABLES,
	TENANT_STORED_OBJECT_COLUMNS,
} from "../../../domain/entity/TenantDataTable";
import type {
	EvidenceVectorBatch,
	TenantDataExportFileRowPage,
	TenantDataExportRowPage,
	TenantDataRepository,
} from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

const columnNameCache = new Map<string, string[]>();

const changesOf = (result: unknown): number => {
	const value = result as { meta?: { changes?: number }; changes?: number };
	return value.meta?.changes ?? value.changes ?? 0;
};

const scopeOf = (table: string): string => {
	const owned = TENANT_OWNED_TABLES.find((entry) => entry.table === table);
	if (owned) return `${owned.ownerColumn} = ?`;
	const linked = TENANT_LINKED_TABLES.find((entry) => entry.table === table);
	if (!linked) throw new Error(`unclassified tenant table: ${table}`);
	return `${linked.link.column} IN (SELECT ${linked.link.parentColumn} FROM ${linked.link.parentTable} WHERE ${scopeOf(linked.link.parentTable)})`;
};

export class D1TenantDataRepository implements TenantDataRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async listTenantIdsDueForDeletion(nowIso: string): Promise<string[]> {
		const result = await this.db
			.prepare(
				"SELECT tenant_id FROM tenant_contracts WHERE status = 'ended' AND deletion_scheduled_at_iso IS NOT NULL AND deletion_scheduled_at_iso <= ? ORDER BY tenant_id",
			)
			.bind(nowIso)
			.all<{ tenant_id: string }>();
		return result.results.map((row) => row.tenant_id);
	}

	async listExportRows(input: {
		tenantId: string;
		table: string;
		excludeColumns: string[];
		afterRowid: number;
		limit: number;
	}): Promise<TenantDataExportRowPage> {
		const columns = (await this.columnsOf(input.table)).filter(
			(column) => !input.excludeColumns.includes(column),
		);
		const result = await this.db
			.prepare(
				`SELECT rowid AS export_rowid, ${columns.join(", ")} FROM ${input.table} WHERE ${scopeOf(input.table)} AND rowid > ? ORDER BY rowid LIMIT ?`,
			)
			.bind(input.tenantId, input.afterRowid, input.limit)
			.all<Record<string, unknown>>();
		return {
			rows: result.results.map((record) => {
				const { export_rowid: rowid, ...row } = record;
				return { rowid: Number(rowid), row };
			}),
		};
	}

	async listExportFileRows(input: {
		tenantId: string;
		source: { table: string; keyColumn: string; sizeColumn: string | null };
		afterRowid: number;
		limit: number;
	}): Promise<TenantDataExportFileRowPage> {
		const { table, keyColumn, sizeColumn } = input.source;
		const result = await this.db
			.prepare(
				`SELECT rowid AS export_rowid, ${keyColumn} AS file_key, ${sizeColumn ?? "NULL"} AS file_size FROM ${table} WHERE ${scopeOf(table)} AND rowid > ? ORDER BY rowid LIMIT ?`,
			)
			.bind(input.tenantId, input.afterRowid, input.limit)
			.all<{
				export_rowid: number;
				file_key: string;
				file_size: number | null;
			}>();
		return {
			files: result.results.map((row) => ({
				rowid: Number(row.export_rowid),
				key: row.file_key,
				sizeBytes: typeof row.file_size === "number" ? row.file_size : null,
			})),
		};
	}

	/** The column names of a table, read once per isolate. The table names come from code, never from input. */
	private async columnsOf(table: string): Promise<string[]> {
		const cached = columnNameCache.get(table);
		if (cached !== undefined) return cached;
		const result = await this.db
			.prepare(`PRAGMA table_info(${table})`)
			.all<{ name: string }>();
		const names = result.results.map((row) => row.name);
		columnNameCache.set(table, names);
		return names;
	}

	async listObjectKeys(tenantId: string): Promise<string[]> {
		const keys: string[] = [];
		for (const { table, columns } of TENANT_STORED_OBJECT_COLUMNS) {
			const result = await this.db
				.prepare(
					`SELECT ${columns.join(", ")} FROM ${table} WHERE ${scopeOf(table)}`,
				)
				.bind(tenantId)
				.all<Record<string, unknown>>();
			for (const row of result.results)
				for (const column of columns) {
					const value = row[column];
					if (typeof value === "string") keys.push(value);
				}
		}
		return keys;
	}

	async listEvidenceVectorBatch(
		tenantId: string,
		limit: number,
	): Promise<EvidenceVectorBatch | null> {
		const sources: {
			source: EvidenceVectorBatch["source"];
			sql: string;
		}[] = [
			{
				source: "outbox",
				sql: "SELECT id AS rid, passage_id FROM evidence_vector_outbox WHERE tenant_id = ? ORDER BY id LIMIT ?",
			},
			{
				source: "consultationEmbedding",
				sql: `SELECT e.rowid AS rid, e.passage_id AS passage_id FROM consultation_passage_embeddings e
					JOIN consultations c ON c.id = e.consultation_id
					WHERE c.tenant_id = ? ORDER BY e.rowid LIMIT ?`,
			},
			{
				source: "referenceEmbedding",
				sql: `SELECT e.rowid AS rid, e.passage_id AS passage_id FROM reference_document_passage_embeddings e
					JOIN reference_document_passages p ON p.id = e.passage_id
					JOIN reference_documents d ON d.id = p.reference_document_id
					WHERE d.tenant_id = ? ORDER BY e.rowid LIMIT ?`,
			},
		];
		for (const { source, sql } of sources) {
			const result = await this.db
				.prepare(sql)
				.bind(tenantId, limit)
				.all<{ rid: number; passage_id: string }>();
			if (result.results.length === 0) continue;
			return {
				source,
				passageIds: result.results.map((row) => row.passage_id),
				lastRowId: Math.max(...result.results.map((row) => row.rid)),
			};
		}
		return null;
	}

	async deleteEvidenceVectorBatch(
		tenantId: string,
		batch: EvidenceVectorBatch,
	): Promise<void> {
		const statement =
			batch.source === "outbox"
				? "DELETE FROM evidence_vector_outbox WHERE rowid <= ? AND tenant_id = ?"
				: batch.source === "consultationEmbedding"
					? "DELETE FROM consultation_passage_embeddings WHERE rowid <= ? AND consultation_id IN (SELECT id FROM consultations WHERE tenant_id = ?)"
					: "DELETE FROM reference_document_passage_embeddings WHERE rowid <= ? AND passage_id IN (SELECT p.id FROM reference_document_passages p JOIN reference_documents d ON d.id = p.reference_document_id WHERE d.tenant_id = ?)";
		await this.db.prepare(statement).bind(batch.lastRowId, tenantId).run();
	}

	async deleteRowsBatch(
		tenantId: string,
		table: string,
		limit: number,
	): Promise<number> {
		const result = await this.db
			.prepare(
				`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${scopeOf(table)} LIMIT ?)`,
			)
			.bind(tenantId, limit)
			.run();
		return changesOf(result);
	}

	async listUserEmails(tenantId: string): Promise<string[]> {
		const result = await this.db
			.prepare(
				"SELECT DISTINCT lower(email) AS email FROM users WHERE tenant_id = ?",
			)
			.bind(tenantId)
			.all<{ email: string }>();
		return result.results.map((row) => row.email);
	}

	async listUserEmailsOfOtherTenants(
		tenantId: string,
		emails: string[],
	): Promise<string[]> {
		const found: string[] = [];
		for (const email of emails) {
			const result = await this.db
				.prepare(
					"SELECT 1 AS found FROM users WHERE tenant_id <> ? AND lower(email) = ? LIMIT 1",
				)
				.bind(tenantId, email)
				.all<{ found: number }>();
			if (result.results.length > 0) found.push(email);
		}
		return found;
	}

	async deleteEmailVerifications(emails: string[]): Promise<void> {
		for (const { table, column } of TENANT_EMAIL_KEYED_TABLES)
			for (const email of emails)
				await this.db
					.prepare(`DELETE FROM ${table} WHERE lower(${column}) = ?`)
					.bind(email)
					.run();
	}
}
