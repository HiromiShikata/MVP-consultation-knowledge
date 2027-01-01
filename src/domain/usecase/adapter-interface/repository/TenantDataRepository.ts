export type TenantDataRow = Record<string, unknown>;
export interface TenantDataRepository {
	listTenantIdsDueForDeletion(nowIso: string): Promise<string[]>;
	listRows(tenantId: string, table: string): Promise<TenantDataRow[]>;
	listObjectKeys(tenantId: string): Promise<string[]>;
	listUnfinishedRecordingUploads(
		tenantId: string,
	): Promise<Array<{ objectKey: string; uploadId: string }>>;
	listUserEmails(tenantId: string): Promise<string[]>;
	listUserEmailsOfOtherTenants(
		tenantId: string,
		emails: string[],
	): Promise<string[]>;
	deleteEmailVerifications(emails: string[]): Promise<void>;
	deleteAllRows(tenantId: string): Promise<void>;
}
