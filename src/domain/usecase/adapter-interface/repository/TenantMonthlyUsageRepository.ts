import type {
	TenantMonthlyUsage,
	TenantMonthlyUsageIncrement,
	UtcMonth,
} from "../../../entity/TenantMonthlyUsage";

export type TenantMonthlyUsageAddResult =
	| { outcome: "added"; usage: TenantMonthlyUsage }
	| { outcome: "limitExceeded" };

export type TenantMonthlyUsageSubtraction = {
	tenantId: string;
	utcMonth: UtcMonth;
	recordingSecondsDelta: number;
	questionCountDelta: number;
};

export type TenantRecordingSecondsOnceIncrement = {
	tenantId: string;
	utcMonth: UtcMonth;
	recordingId: string;
	recordingSeconds: number;
	countedAtIso: string;
};

export interface TenantMonthlyUsageRepository {
	findByTenantAndMonth(
		tenantId: string,
		utcMonth: UtcMonth,
	): Promise<TenantMonthlyUsage | null>;
	addWithinLimit(
		increment: TenantMonthlyUsageIncrement,
	): Promise<TenantMonthlyUsageAddResult>;
	subtractWithFloor(subtraction: TenantMonthlyUsageSubtraction): Promise<void>;
	addRecordingSecondsOnce(
		increment: TenantRecordingSecondsOnceIncrement,
	): Promise<void>;
}
