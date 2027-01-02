export type TenantDataRow = Record<string, unknown>;

export type EvidenceVectorBatch = {
	source: "outbox" | "consultationEmbedding" | "referenceEmbedding";
	passageIds: string[];
	lastRowId: number;
};

export interface TenantDataRepository {
	listTenantIdsDueForDeletion(nowIso: string): Promise<string[]>;
	listRows(tenantId: string, table: string): Promise<TenantDataRow[]>;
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
