export type TenantDataRow = Record<string, unknown>;

/** One page of a table's rows for a tenant, read in rowid order after `afterRowid`. */
export type TenantDataExportRowPage = {
	rows: { rowid: number; row: TenantDataRow }[];
};

/** One page of a stored file list, read in rowid order after `afterRowid`. */
export type TenantDataExportFileRowPage = {
	files: { rowid: number; key: string; sizeBytes: number | null }[];
};

export type EvidenceVectorBatch = {
	source: "outbox" | "consultationEmbedding" | "referenceEmbedding";
	passageIds: string[];
	lastRowId: number;
};

export interface TenantDataRepository {
	listTenantIdsDueForDeletion(nowIso: string): Promise<string[]>;
	/** Reads columns other than `excludeColumns`; the excluded columns are never selected. */
	listExportRows(input: {
		tenantId: string;
		table: string;
		excludeColumns: string[];
		afterRowid: number;
		limit: number;
	}): Promise<TenantDataExportRowPage>;
	listExportFileRows(input: {
		tenantId: string;
		source: { table: string; keyColumn: string; sizeColumn: string | null };
		afterRowid: number;
		limit: number;
	}): Promise<TenantDataExportFileRowPage>;
	listObjectKeys(tenantId: string): Promise<string[]>;
	listEvidenceVectorBatch(
		tenantId: string,
		limit: number,
	): Promise<EvidenceVectorBatch | null>;
	deleteEvidenceVectorBatch(
		tenantId: string,
		batch: EvidenceVectorBatch,
	): Promise<void>;
	listUserEmails(tenantId: string): Promise<string[]>;
	listUserEmailsOfOtherTenants(
		tenantId: string,
		emails: string[],
	): Promise<string[]>;
	deleteEmailVerifications(emails: string[]): Promise<void>;
	deleteRowsBatch(
		tenantId: string,
		table: string,
		limit: number,
	): Promise<number>;
}
