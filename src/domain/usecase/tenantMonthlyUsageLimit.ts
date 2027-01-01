import {
	toUtcMonth,
	type TenantMonthlyUsageLimit,
	type TenantMonthlyUsageIncrement,
} from "../entity/TenantMonthlyUsage";
import type { TenantMonthlyUsageRepository } from "./adapter-interface/repository/TenantMonthlyUsageRepository";

export type TenantMonthlyUsageLimitKind = "recordingSeconds" | "questionCount";

export type TenantMonthlyUsageGate = {
	monthlyUsages: TenantMonthlyUsageRepository;
	hasContract: (tenantId: string) => Promise<boolean>;
	limit: TenantMonthlyUsageLimit | null;
};

export type TenantMonthlyUsageCheck =
	| { counted: false }
	| { counted: true; status: "allowed" }
	| {
			counted: true;
			status: "limitReached";
			limitKind: TenantMonthlyUsageLimitKind;
			resetAtIso: string;
	  };

export type TenantMonthlyUsageAddOutcome =
	| { counted: false }
	| { counted: true; status: "added" }
	| {
			counted: true;
			status: "limitReached";
			limitKind: TenantMonthlyUsageLimitKind;
			resetAtIso: string;
	  };

const NO_LIMIT_CEILING = Number.MAX_SAFE_INTEGER;

export const nextUtcMonthResetIso = (nowIso: string): string => {
	const now = new Date(nowIso);
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
	).toISOString();
};

const countedLimitOf = async (
	gate: TenantMonthlyUsageGate,
	tenantId: string,
): Promise<TenantMonthlyUsageLimit | null> => {
	if (gate.limit === null) return null;
	if (!(await gate.hasContract(tenantId))) return null;
	return gate.limit;
};

export async function checkTenantRecordingAdmission(
	gate: TenantMonthlyUsageGate,
	input: { tenantId: string; nowIso: string },
): Promise<TenantMonthlyUsageCheck> {
	const limit = await countedLimitOf(gate, input.tenantId);
	if (limit === null) return { counted: false };
	const usage = await gate.monthlyUsages.findByTenantAndMonth(
		input.tenantId,
		toUtcMonth(new Date(input.nowIso)),
	);
	if ((usage?.recordingSeconds ?? 0) >= limit.recordingSeconds)
		return {
			counted: true,
			status: "limitReached",
			limitKind: "recordingSeconds",
			resetAtIso: nextUtcMonthResetIso(input.nowIso),
		};
	return { counted: true, status: "allowed" };
}

export async function checkTenantAudioChunkAdmission(
	gate: TenantMonthlyUsageGate,
	input: { tenantId: string; nowIso: string; recordingHasAudio: boolean },
): Promise<TenantMonthlyUsageCheck> {
	if (input.recordingHasAudio) return { counted: false };
	return checkTenantRecordingAdmission(gate, input);
}

export async function addTenantRecordingSeconds(
	gate: TenantMonthlyUsageGate,
	input: { tenantId: string; nowIso: string; recordingSeconds: number },
): Promise<TenantMonthlyUsageAddOutcome> {
	const limit = await countedLimitOf(gate, input.tenantId);
	if (limit === null) return { counted: false };
	const increment: TenantMonthlyUsageIncrement = {
		tenantId: input.tenantId,
		utcMonth: toUtcMonth(new Date(input.nowIso)),
		recordingSecondsDelta: input.recordingSeconds,
		questionCountDelta: 0,
		limit: {
			recordingSeconds: NO_LIMIT_CEILING,
			questionCount: NO_LIMIT_CEILING,
		},
	};
	const result = await gate.monthlyUsages.addWithinLimit(increment);
	if (result.outcome === "limitExceeded")
		throw new Error("tenantMonthlyUsageCeilingExceeded");
	return { counted: true, status: "added" };
}

export async function addTenantQuestionCount(
	gate: TenantMonthlyUsageGate,
	input: { tenantId: string; nowIso: string },
): Promise<TenantMonthlyUsageAddOutcome> {
	const limit = await countedLimitOf(gate, input.tenantId);
	if (limit === null) return { counted: false };
	const result = await gate.monthlyUsages.addWithinLimit({
		tenantId: input.tenantId,
		utcMonth: toUtcMonth(new Date(input.nowIso)),
		recordingSecondsDelta: 0,
		questionCountDelta: 1,
		limit: {
			recordingSeconds: NO_LIMIT_CEILING,
			questionCount: limit.questionCount,
		},
	});
	if (result.outcome === "added") return { counted: true, status: "added" };
	return {
		counted: true,
		status: "limitReached",
		limitKind: "questionCount",
		resetAtIso: nextUtcMonthResetIso(input.nowIso),
	};
}

export async function addTenantRecordingSecondsOnce(
	gate: TenantMonthlyUsageGate,
	input: {
		tenantId: string;
		nowIso: string;
		recordingId: string;
		recordingSeconds: number;
	},
): Promise<{ counted: boolean }> {
	const limit = await countedLimitOf(gate, input.tenantId);
	if (limit === null) return { counted: false };
	await gate.monthlyUsages.addRecordingSecondsOnce({
		tenantId: input.tenantId,
		utcMonth: toUtcMonth(new Date(input.nowIso)),
		recordingId: input.recordingId,
		recordingSeconds: input.recordingSeconds,
		countedAtIso: input.nowIso,
	});
	return { counted: true };
}

export async function refundTenantQuestionCount(
	gate: TenantMonthlyUsageGate,
	input: { tenantId: string; nowIso: string },
): Promise<void> {
	await gate.monthlyUsages.subtractWithFloor({
		tenantId: input.tenantId,
		utcMonth: toUtcMonth(new Date(input.nowIso)),
		recordingSecondsDelta: 0,
		questionCountDelta: 1,
	});
}
