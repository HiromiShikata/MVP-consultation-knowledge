import {
	TENANT_LINKED_TABLES,
	TENANT_OWNED_DELETION_ORDER,
} from "../entity/TenantDataTable";
import type { Clock } from "./adapter-interface/repository";
import type { TenantDataRepository } from "./adapter-interface/repository/TenantDataRepository";
import type { EvidenceVectorIndex } from "./evidenceVectorIndex";

export type TenantObjectDeleter = {
	delete(key: string): Promise<void>;
};

export const TENANT_PURGE_CALLS_PER_RUN = 2000;
export const TENANT_PURGE_ROWS_PER_CALL = 1000;

type Budget = { remaining: number; deleted: boolean };

export async function TenantDataPurge(deps: {
	tenantData: TenantDataRepository;
	objects: TenantObjectDeleter;
	clock: Clock;
	evidenceVectors?: EvidenceVectorIndex;
	maxStatementsPerRun?: number;
	rowsPerStatement?: number;
}): Promise<{ purgedTenantIds: string[]; pendingTenantIds: string[] }> {
	const rowsPerCall = deps.rowsPerStatement ?? TENANT_PURGE_ROWS_PER_CALL;
	const budget: Budget = {
		remaining: deps.maxStatementsPerRun ?? TENANT_PURGE_CALLS_PER_RUN,
		deleted: false,
	};
	const tenantIds = await deps.tenantData.listTenantIdsDueForDeletion(
		deps.clock.nowIso(),
	);
	budget.remaining -= 1;
	const purgedTenantIds: string[] = [];
	const pendingTenantIds: string[] = [];
	const failures: unknown[] = [];
	for (const tenantId of tenantIds) {
		if (exhausted(budget)) {
			pendingTenantIds.push(tenantId);
			continue;
		}
		try {
			const finished = await purgeTenant(tenantId, deps, rowsPerCall, budget);
			if (finished) purgedTenantIds.push(tenantId);
			else pendingTenantIds.push(tenantId);
		} catch (error) {
			failures.push(error);
		}
	}
	if (failures.length > 0)
		throw new AggregateError(
			failures,
			`tenant data purge failed: ${failures.length} error(s)`,
		);
	return { purgedTenantIds, pendingTenantIds };
}

async function purgeTenant(
	tenantId: string,
	deps: Parameters<typeof TenantDataPurge>[0],
	rowsPerCall: number,
	budget: Budget,
): Promise<boolean> {
	const objectFailures: unknown[] = [];
	for (const key of await deps.tenantData.listObjectKeys(tenantId)) {
		try {
			await deps.objects.delete(key);
		} catch (error) {
			objectFailures.push(error);
		}
	}
	budget.remaining -= 1;
	if (objectFailures.length > 0)
		throw new AggregateError(objectFailures, "stored object deletion failed");

	if (deps.evidenceVectors !== undefined) {
		for (;;) {
			if (exhausted(budget)) return false;
			const batch = await deps.tenantData.listEvidenceVectorBatch(
				tenantId,
				rowsPerCall,
			);
			budget.remaining -= 1;
			if (batch === null) break;
			await deps.evidenceVectors.deleteByIds(tenantId, batch.passageIds);
			budget.remaining -= 1;
			await deps.tenantData.deleteEvidenceVectorBatch(tenantId, batch);
			budget.remaining -= 1;
			budget.deleted = true;
		}
	}

	if (exhausted(budget)) return false;
	const emails = await deps.tenantData.listUserEmails(tenantId);
	budget.remaining -= 1;
	const heldByOtherTenants = new Set(
		await deps.tenantData.listUserEmailsOfOtherTenants(tenantId, emails),
	);
	budget.remaining -= 1;
	await deps.tenantData.deleteEmailVerifications(
		emails.filter((email) => !heldByOtherTenants.has(email)),
	);
	budget.remaining -= 1 + emails.length;

	const tables = [
		...TENANT_LINKED_TABLES.map((entry) => entry.table),
		...TENANT_OWNED_DELETION_ORDER.filter((table) => table !== "tenants"),
	];
	for (const table of tables) {
		for (;;) {
			if (exhausted(budget)) return false;
			const deleted = await deps.tenantData.deleteRowsBatch(
				tenantId,
				table,
				rowsPerCall,
			);
			budget.remaining -= 1;
			if (deleted > 0) budget.deleted = true;
			if (deleted < rowsPerCall) break;
		}
	}
	await deps.tenantData.deleteRowsBatch(tenantId, "tenants", rowsPerCall);
	budget.remaining -= 1;
	return true;
}

function exhausted(budget: Budget): boolean {
	return budget.remaining <= 0 && budget.deleted;
}
