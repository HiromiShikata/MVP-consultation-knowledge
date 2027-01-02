import type { Clock } from "./adapter-interface/repository";
import type { TenantDataRepository } from "./adapter-interface/repository/TenantDataRepository";
import type { EvidenceVectorIndex } from "./evidenceVectorIndex";

export type TenantObjectDeleter = {
	delete(key: string): Promise<void>;
};

export async function TenantDataPurge(deps: {
	tenantData: TenantDataRepository;
	objects: TenantObjectDeleter;
	clock: Clock;
	evidenceVectors?: EvidenceVectorIndex;
}): Promise<{ purgedTenantIds: string[] }> {
	const tenantIds = await deps.tenantData.listTenantIdsDueForDeletion(
		deps.clock.nowIso(),
	);
	const purgedTenantIds: string[] = [];
	const failures: unknown[] = [];
	for (const tenantId of tenantIds) {
		try {
			const objectFailures: unknown[] = [];
			for (const key of await deps.tenantData.listObjectKeys(tenantId)) {
				try {
					await deps.objects.delete(key);
				} catch (error) {
					objectFailures.push(error);
				}
			}
			if (objectFailures.length > 0) {
				failures.push(...objectFailures);
				continue;
			}
			if (deps.evidenceVectors !== undefined) {
				await deps.tenantData.enqueueEvidenceVectorDeletes?.(tenantId);
				const passageIds =
					await deps.tenantData.listEvidenceVectorPassageIds(tenantId);
				if (passageIds.length > 0)
					await deps.evidenceVectors.deleteByIds(tenantId, passageIds);
			}
			const emails = await deps.tenantData.listUserEmails(tenantId);
			const heldByOtherTenants = new Set(
				await deps.tenantData.listUserEmailsOfOtherTenants(tenantId, emails),
			);
			await deps.tenantData.deleteEmailVerifications(
				emails.filter((email) => !heldByOtherTenants.has(email)),
			);
			await deps.tenantData.deleteAllRows(tenantId);
			purgedTenantIds.push(tenantId);
		} catch (error) {
			failures.push(error);
		}
	}
	if (failures.length > 0)
		throw new AggregateError(
			failures,
			`tenant data purge failed: ${failures.length} error(s)`,
		);
	return { purgedTenantIds };
}
