export const TENANT_DATA_EXPORT_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
/** Rows read per query. Passage text is at most 1000 characters, so one read is bounded by this count. */
export const TENANT_DATA_EXPORT_PAGE_ROWS = 200;
/** Steps a scheduled run may take across all preparing exports. Each step makes about ten subrequests, so 60 steps stay under the Worker's limit of 1,000. */
export const TENANT_DATA_EXPORT_STEPS_PER_RUN = 60;
/** Stored parts a scheduled run may delete. Each part costs two subrequests (one R2 delete, one D1 delete). */
export const TENANT_DATA_EXPORT_CLEANUP_PARTS_PER_RUN = 100;
/** A step that fails this many times in a row marks the export failed. */
export const TENANT_DATA_EXPORT_FAILURE_LIMIT = 3;
export const TENANT_DATA_EXPORT_LEASE_MS = 5 * 60 * 1000;

export type TenantDataExportStatus = "preparing" | "ready" | "failed";

/**
 * Where the next step starts. `section` counts the exported tables first,
 * then the file sources; `afterRowid` is the last row read in that section.
 */
export type TenantDataExportProgress = {
	section: number;
	afterRowid: number;
	bodySequence: number;
	manifestSequence: number;
	fileIndex: number;
	filesOpened: boolean;
};

export const initialTenantDataExportProgress: TenantDataExportProgress = {
	section: 0,
	afterRowid: 0,
	bodySequence: 0,
	manifestSequence: 0,
	fileIndex: 0,
	filesOpened: false,
};

export type TenantDataExport = {
	id: string;
	tenantId: string;
	requestedByUserId: string;
	status: TenantDataExportStatus;
	requestedAtIso: string;
	expiresAtIso: string | null;
	progress: TenantDataExportProgress;
	failureCount: number;
	leaseUntilIso: string | null;
};

export const tenantDataExportExpiresAtIso = (requestedAtIso: string) =>
	new Date(
		Date.parse(requestedAtIso) + TENANT_DATA_EXPORT_LIFETIME_MS,
	).toISOString();

export const isTenantDataExportDownloadable = (
	dataExport: TenantDataExport,
	nowIso: string,
) =>
	dataExport.status === "ready" &&
	dataExport.expiresAtIso !== null &&
	Date.parse(nowIso) < Date.parse(dataExport.expiresAtIso);

/** One stored object of an export. `body` parts are JSON fragments in order; `manifest` parts list the files of `firstItem` onward. */
export type TenantDataExportPart = {
	kind: "body" | "manifest";
	sequence: number;
	objectKey: string;
	firstItem: number;
	itemCount: number;
};
