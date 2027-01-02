import type { Clock, ObjectStorage } from "./adapter-interface/repository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";

/**
 * Deletes stored parts of failed exports and of exports past their expiry, at
 * most `partLimit` parts per call. The export rows stay. An export that still
 * has parts is listed again by the next call.
 */
export async function TenantDataExportCleanup(
	deps: {
		dataExports: TenantDataExportRepository;
		objectStorage: ObjectStorage;
		clock: Clock;
	},
	input: { limit: number; partLimit: number },
): Promise<number> {
	const ids = await deps.dataExports.listCleanupTargetIds(
		deps.clock.nowIso(),
		input.limit,
	);
	let remaining = input.partLimit;
	for (const id of ids) {
		for (const kind of ["body", "manifest"] as const)
			for (const part of await deps.dataExports.listParts(id, kind)) {
				if (remaining <= 0) return ids.length;
				remaining -= 1;
				await deps.objectStorage.delete(part.objectKey);
				await deps.dataExports.deletePart(id, kind, part.sequence);
			}
	}
	return ids.length;
}
