import {
	initialTenantDataExportProgress,
	type TenantDataExport,
	tenantDataExportExpiresAtIso,
} from "../entity/TenantDataExport";
import type { Clock } from "./adapter-interface/repository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";

/** Records a new export as preparing. No row is read here; the steps that follow build it. */
export async function TenantDataExportRequest(
	deps: {
		dataExports: TenantDataExportRepository;
		clock: Clock;
		newId: () => string;
	},
	input: { tenantId: string; requestedByUserId: string },
): Promise<TenantDataExport> {
	const requestedAtIso = deps.clock.nowIso();
	const dataExport: TenantDataExport = {
		id: deps.newId(),
		tenantId: input.tenantId,
		requestedByUserId: input.requestedByUserId,
		status: "preparing",
		requestedAtIso,
		expiresAtIso: tenantDataExportExpiresAtIso(requestedAtIso),
		progress: initialTenantDataExportProgress,
		failureCount: 0,
		leaseUntilIso: null,
	};
	await deps.dataExports.save(dataExport);
	return dataExport;
}
