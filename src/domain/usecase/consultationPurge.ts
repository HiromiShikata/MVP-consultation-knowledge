import type { ConsultationManagementRepositories } from "./consultationManagementPorts";

export const RECORDING_TIMEOUT_MS = 10 * 60 * 1000;

export type PurgeFailure = { consultationId: string; message: string };

export type ConsultationPurgeResult = {
	timedOutConsultationIds: string[];
	purgedConsultationIds: string[];
	failures: PurgeFailure[];
};

export async function ConsultationPurge(
	repositories: Pick<
		ConsultationManagementRepositories,
		"consultations" | "recordings"
	>,
	input: {
		tenantIds: string[];
		nowIso: string;
		objects: { delete(key: string): Promise<void> };
	},
): Promise<ConsultationPurgeResult> {
	const cutoffIso = new Date(
		Date.parse(input.nowIso) - RECORDING_TIMEOUT_MS,
	).toISOString();
	const timedOutConsultationIds: string[] = [];
	for (const stale of await repositories.recordings.listStaleRecording(
		cutoffIso,
	)) {
		await repositories.recordings.update({
			...stale.recording,
			status: "failed",
		});
		await repositories.consultations.updateStatus(
			stale.tenantId,
			stale.consultationId,
			{ status: "failed", failureCode: "recordingTimedOut" },
		);
		timedOutConsultationIds.push(stale.consultationId);
	}

	const purgedConsultationIds: string[] = [];
	const failures: PurgeFailure[] = [];
	for (const tenantId of input.tenantIds) {
		const expired = await repositories.consultations.listExpiredObjectKeys(
			tenantId,
			input.nowIso,
		);
		const deletableIds: string[] = [];
		for (const consultation of expired) {
			const objectFailures: string[] = [];
			for (const key of consultation.objectKeys) {
				try {
					await input.objects.delete(key);
				} catch (error) {
					objectFailures.push(
						`${key}: ${error instanceof Error ? error.message : String(error)}`,
					);
				}
			}
			if (objectFailures.length > 0)
				failures.push({
					consultationId: consultation.consultationId,
					message: objectFailures.join("; "),
				});
			else deletableIds.push(consultation.consultationId);
		}
		if (deletableIds.length > 0) {
			await repositories.consultations.purgeByIds(
				tenantId,
				deletableIds,
				input.nowIso,
			);
			purgedConsultationIds.push(...deletableIds);
		}
	}
	return { timedOutConsultationIds, purgedConsultationIds, failures };
}
