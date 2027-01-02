import type {
	TenantDataExport,
	TenantDataExportPart,
} from "../../../entity/TenantDataExport";
export interface TenantDataExportRepository {
	save(dataExport: TenantDataExport): Promise<void>;
	findById(tenantId: string, id: string): Promise<TenantDataExport | null>;
	listByTenant(tenantId: string): Promise<TenantDataExport[]>;
	/** Takes the lease only when no other step holds an unexpired one. Returns false when another step holds it. */
	claimLease(
		id: string,
		nowIso: string,
		leaseUntilIso: string,
	): Promise<boolean>;
	listPreparing(nowIso: string, limit: number): Promise<TenantDataExport[]>;
	/** Exports whose parts should be removed: failed ones, and any whose expiry has passed. */
	listCleanupTargetIds(nowIso: string, limit: number): Promise<string[]>;
	savePart(exportId: string, part: TenantDataExportPart): Promise<void>;
	listParts(
		exportId: string,
		kind: TenantDataExportPart["kind"],
	): Promise<TenantDataExportPart[]>;
	deletePart(
		exportId: string,
		kind: TenantDataExportPart["kind"],
		sequence: number,
	): Promise<void>;
}
