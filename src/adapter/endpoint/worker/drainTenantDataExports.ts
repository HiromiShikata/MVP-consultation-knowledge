import { TenantDataExportStep } from "../../../domain/usecase/TenantDataExportAdvance";
import { TenantDataExportCleanup } from "../../../domain/usecase/TenantDataExportCleanup";
import {
	TENANT_DATA_EXPORT_CLEANUP_PARTS_PER_RUN,
	TENANT_DATA_EXPORT_STEPS_PER_RUN,
} from "../../../domain/entity/TenantDataExport";
import { paidDepsOf, type KnowledgeExtraDeps } from "../rest/featureDeps";
import { tenantDataExportFailureNotifier } from "../rest/featureRoutes";

/**
 * Advances preparing data exports by a fixed number of steps per run, oldest
 * first, and removes the parts of failed or expired exports. Each step takes a
 * lease, so a run that overlaps another one never advances the same export twice.
 */
export async function drainTenantDataExports(
	extra: KnowledgeExtraDeps | undefined,
): Promise<void> {
	if (extra === undefined) return;
	const paid = paidDepsOf(extra);
	if (paid === null) return;
	const clock = { nowIso: () => new Date().toISOString() };
	const { dataExports, tenantData, objectStorage } = paid.audit;
	await TenantDataExportCleanup(
		{ dataExports, objectStorage, clock },
		{ limit: 20, partLimit: TENANT_DATA_EXPORT_CLEANUP_PARTS_PER_RUN },
	);
	const deps = {
		tenantData,
		dataExports,
		objectStorage,
		clock,
		notifyFailure: tenantDataExportFailureNotifier(paid.operatorErrors, clock),
	};
	let budget = TENANT_DATA_EXPORT_STEPS_PER_RUN;
	for (const preparing of await dataExports.listPreparing(clock.nowIso(), 10)) {
		let current = preparing;
		while (budget > 0 && current.status === "preparing") {
			budget -= 1;
			const result = await TenantDataExportStep(deps, current);
			current = result.dataExport;
			if (result.outcome === "failed")
				console.error("tenant data export failed", current.id);
			if (result.outcome !== "advanced") break;
		}
		if (budget <= 0) return;
	}
}
