import type { UserEmailVerificationRepository } from "../../../domain/usecase/adapter-interface/repository/UserEmailVerificationRepository";
import type { EvidenceVectorIndex } from "../../../domain/usecase/evidenceVectorIndex";
import {
	OperatorErrorDailySummaryFlush,
	OperatorScheduledPartFailureNotify,
} from "../../../domain/usecase/OperatorErrorNotify";
import {
	ScheduledDailyWork,
	type ScheduledPart,
} from "../../../domain/usecase/ScheduledDailyWork";
import { AttemptLimitPurge } from "../../../domain/usecase/AttemptLimitReserve";
import { TenantDataPurge } from "../../../domain/usecase/TenantDataPurge";
import { UserEmailVerificationPurge } from "../../../domain/usecase/UserEmailVerificationPurge";
import { paidDepsOf, type KnowledgeExtraDeps } from "../rest/featureDeps";

export type ScheduledWorkInput = {
	nowIso: string;
	extra: KnowledgeExtraDeps | undefined;
	verifications: UserEmailVerificationRepository;
	runConsultationPurge: () => Promise<unknown>;
	evidenceVectors?: EvidenceVectorIndex;
};

export async function runScheduledWork(
	input: ScheduledWorkInput,
): Promise<void> {
	const paid = input.extra === undefined ? null : paidDepsOf(input.extra);
	const parts: ScheduledPart[] = [
		{ name: "ConsultationPurge", run: input.runConsultationPurge },
	];
	if (paid !== null)
		parts.push(
			{
				name: "TenantDataPurge",
				run: () =>
					TenantDataPurge({
						tenantData: paid.audit.tenantData,
						objects: paid.audit.objectStorage,
						clock: { nowIso: () => input.nowIso },
						evidenceVectors: input.evidenceVectors,
					}),
			},
			{
				name: "AttemptLimitPurge",
				run: () =>
					AttemptLimitPurge({
						repository: paid.attemptLimits,
						clock: { nowIso: () => input.nowIso },
					}),
			},
			{
				name: "UserEmailVerificationPurge",
				run: () =>
					UserEmailVerificationPurge({
						verifications: input.verifications,
						clock: { nowIso: () => input.nowIso },
					}),
			},
		);
	await ScheduledDailyWork({
		parts,
		reportPartFailure: async (partName, error) => {
			if (paid !== null)
				await OperatorScheduledPartFailureNotify(paid.operatorErrors, {
					partName,
					error,
				});
		},
		summary: async () => {
			if (paid !== null)
				await OperatorErrorDailySummaryFlush(paid.operatorErrors, {
					nowIso: input.nowIso,
				});
		},
	});
}
