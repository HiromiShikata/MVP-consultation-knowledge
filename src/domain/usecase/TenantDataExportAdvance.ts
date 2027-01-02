import {
	TENANT_DATA_EXPORT_FAILURE_LIMIT,
	TENANT_DATA_EXPORT_LEASE_MS,
	TENANT_DATA_EXPORT_PAGE_ROWS,
	type TenantDataExport,
	type TenantDataExportPart,
	type TenantDataExportProgress,
} from "../entity/TenantDataExport";
import {
	exportedTenantTables,
	TENANT_EXPORT_FILE_SOURCES,
} from "../entity/TenantDataTable";
import type { Clock, ObjectStorage } from "./adapter-interface/repository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";
import type { TenantDataRepository } from "./adapter-interface/repository/TenantDataRepository";

export type TenantDataExportAdvanceDeps = {
	tenantData: TenantDataRepository;
	dataExports: TenantDataExportRepository;
	objectStorage: ObjectStorage;
	clock: Clock;
	pageRows?: number;
	/** Called once when an export is marked failed. */
	notifyFailure?: (error: Error, dataExport: TenantDataExport) => Promise<void>;
};

export type TenantDataExportStepOutcome =
	"advanced" | "finished" | "retry" | "failed" | "busy" | "skipped";

const encoder = new TextEncoder();
const json = (value: unknown) => JSON.stringify(value);
const fileNameOf = (key: string): string => key.split("/").pop() ?? key;
const sequenceSuffix = (sequence: number) => String(sequence).padStart(6, "0");

export const tenantDataExportBodyKeyOf = (
	tenantId: string,
	exportId: string,
	sequence: number,
) =>
	`tenant-exports/${tenantId}/${exportId}/body-${sequenceSuffix(sequence)}.json`;

export const tenantDataExportManifestKeyOf = (
	tenantId: string,
	exportId: string,
	sequence: number,
) =>
	`tenant-exports/${tenantId}/${exportId}/files-${sequenceSuffix(sequence)}.json`;

/**
 * Writes one bounded piece of the export: one page of one table, or one page of
 * the file list. The body parts are JSON fragments that concatenate, in sequence
 * order, into one JSON object. Each piece reads at most `pageRows` rows.
 */
const writeNextPiece = async (
	deps: TenantDataExportAdvanceDeps,
	dataExport: TenantDataExport,
): Promise<{ progress: TenantDataExportProgress; finished: boolean }> => {
	const tables = exportedTenantTables();
	const sources = TENANT_EXPORT_FILE_SOURCES;
	const pageRows = deps.pageRows ?? TENANT_DATA_EXPORT_PAGE_ROWS;
	const { tenantId, id } = dataExport;
	const before = dataExport.progress;
	const progress: TenantDataExportProgress = { ...before };
	const writeBody = async (text: string) => {
		if (text.length === 0) return;
		const sequence = progress.bodySequence + 1;
		const objectKey = tenantDataExportBodyKeyOf(tenantId, id, sequence);
		await deps.objectStorage.put(
			objectKey,
			encoder.encode(text).buffer as ArrayBuffer,
			"application/json",
		);
		await deps.dataExports.savePart(id, {
			kind: "body",
			sequence,
			objectKey,
			firstItem: 0,
			itemCount: 0,
		});
		progress.bodySequence = sequence;
	};
	const head =
		before.bodySequence === 0
			? `{"tenantId":${json(tenantId)},"requestedAtIso":${json(dataExport.requestedAtIso)},"tables":{`
			: "";

	if (before.section < tables.length) {
		const entry = tables[before.section];
		if (entry === undefined) throw new Error("export section out of range");
		const page = await deps.tenantData.listExportRows({
			tenantId,
			table: entry.table,
			excludeColumns: entry.exportExcludedColumns,
			afterRowid: before.afterRowid,
			limit: pageRows,
		});
		const done = page.rows.length < pageRows;
		const first = before.afterRowid === 0;
		const key = `${json(entry.table)}:`;
		let text =
			page.rows.length === 0
				? first
					? `${key}[]`
					: "]"
				: (first ? `${key}[` : ",") +
					page.rows.map((row) => json(row.row)).join(",") +
					(done ? "]" : "");
		if (done) text += before.section === tables.length - 1 ? "}" : ",";
		await writeBody(head + text);
		const last = page.rows[page.rows.length - 1];
		progress.afterRowid = done || last === undefined ? 0 : last.rowid;
		if (done) progress.section = before.section + 1;
	} else {
		const sourceIndex = before.section - tables.length;
		const source = sources[sourceIndex];
		if (source === undefined) throw new Error("export section out of range");
		const page = await deps.tenantData.listExportFileRows({
			tenantId,
			source,
			afterRowid: before.afterRowid,
			limit: pageRows,
		});
		const done = page.files.length < pageRows;
		const items = page.files.map((file, offset) => ({
			index: before.fileIndex + offset,
			key: file.key,
		}));
		const isLastSource = sourceIndex === sources.length - 1;
		let text = before.filesOpened ? "" : ',"files":[';
		if (items.length > 0)
			text +=
				(before.fileIndex > 0 ? "," : "") +
				items.map((item) => json(item)).join(",");
		if (done && isLastSource) text += "]}";
		await writeBody(head + text);
		progress.filesOpened = true;
		if (items.length > 0) {
			const sequence = before.manifestSequence + 1;
			const objectKey = tenantDataExportManifestKeyOf(tenantId, id, sequence);
			const manifest = page.files.map((file) => ({
				key: file.key,
				name: fileNameOf(file.key),
				sizeBytes: file.sizeBytes,
			}));
			await deps.objectStorage.put(
				objectKey,
				encoder.encode(json(manifest)).buffer as ArrayBuffer,
				"application/json",
			);
			const part: TenantDataExportPart = {
				kind: "manifest",
				sequence,
				objectKey,
				firstItem: before.fileIndex,
				itemCount: items.length,
			};
			await deps.dataExports.savePart(id, part);
			progress.manifestSequence = sequence;
			progress.fileIndex = before.fileIndex + items.length;
		}
		const last = page.files[page.files.length - 1];
		progress.afterRowid = done || last === undefined ? 0 : last.rowid;
		if (done) progress.section = before.section + 1;
	}
	return {
		progress,
		finished: progress.section >= tables.length + sources.length,
	};
};

/**
 * Advances one export by one piece. The lease keeps two runs from advancing the
 * same export at once, and the row is read again after the lease is taken, so a
 * step never works from progress that another step has already moved past.
 */
export async function TenantDataExportStep(
	deps: TenantDataExportAdvanceDeps,
	dataExport: TenantDataExport,
): Promise<{
	outcome: TenantDataExportStepOutcome;
	dataExport: TenantDataExport;
}> {
	if (dataExport.status !== "preparing")
		return { outcome: "skipped", dataExport };
	const nowIso = deps.clock.nowIso();
	if (
		dataExport.expiresAtIso !== null &&
		Date.parse(nowIso) >= Date.parse(dataExport.expiresAtIso)
	) {
		const expired = {
			...dataExport,
			status: "failed" as const,
			leaseUntilIso: null,
		};
		await deps.dataExports.save(expired);
		return { outcome: "failed", dataExport: expired };
	}
	const leaseUntilIso = new Date(
		Date.parse(nowIso) + TENANT_DATA_EXPORT_LEASE_MS,
	).toISOString();
	if (
		!(await deps.dataExports.claimLease(dataExport.id, nowIso, leaseUntilIso))
	)
		return { outcome: "busy", dataExport };
	const fresh = await deps.dataExports.findById(
		dataExport.tenantId,
		dataExport.id,
	);
	if (fresh === null || fresh.status !== "preparing")
		return { outcome: "skipped", dataExport: fresh ?? dataExport };
	try {
		const { progress, finished } = await writeNextPiece(deps, {
			...fresh,
			leaseUntilIso,
		});
		const saved: TenantDataExport = {
			...fresh,
			progress,
			status: finished ? "ready" : "preparing",
			failureCount: 0,
			leaseUntilIso: null,
		};
		await deps.dataExports.save(saved);
		return { outcome: finished ? "finished" : "advanced", dataExport: saved };
	} catch (error) {
		const failureCount = fresh.failureCount + 1;
		const failed = failureCount >= TENANT_DATA_EXPORT_FAILURE_LIMIT;
		const saved: TenantDataExport = {
			...fresh,
			failureCount,
			status: failed ? "failed" : "preparing",
			leaseUntilIso: null,
		};
		await deps.dataExports.save(saved);
		if (failed && deps.notifyFailure)
			await deps.notifyFailure(
				error instanceof Error ? error : new Error(String(error)),
				saved,
			);
		return { outcome: failed ? "failed" : "retry", dataExport: saved };
	}
}

/**
 * Runs steps on one export while the budget lasts and each step reports
 * "advanced". Any other outcome ends the run, so it stops at a finished, failed
 * or busy export. Returns the budget left and the outcome of the last step, or
 * null when no step ran.
 */
export async function TenantDataExportAdvanceSteps(
	deps: TenantDataExportAdvanceDeps,
	dataExport: TenantDataExport,
	budget: number,
): Promise<{
	budget: number;
	dataExport: TenantDataExport;
	outcome: TenantDataExportStepOutcome | null;
}> {
	let current = dataExport;
	let left = budget;
	let outcome: TenantDataExportStepOutcome | null = null;
	while (left > 0 && current.status === "preparing") {
		left -= 1;
		const result = await TenantDataExportStep(deps, current);
		current = result.dataExport;
		outcome = result.outcome;
		if (outcome !== "advanced") break;
	}
	return { budget: left, dataExport: current, outcome };
}
