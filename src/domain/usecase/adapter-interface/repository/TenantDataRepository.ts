export interface TenantDataRepository {
	listTenantIdsDueForDeletion(nowIso: string): Promise<string[]>;
	listObjectKeys(tenantId: string): Promise<string[]>;
	listUserEmails(tenantId: string): Promise<string[]>;
	listUserEmailsOfOtherTenants(
		tenantId: string,
		emails: string[],
	): Promise<string[]>;
	deleteEmailVerifications(emails: string[]): Promise<void>;
	deleteAllRows(tenantId: string): Promise<void>;
}
