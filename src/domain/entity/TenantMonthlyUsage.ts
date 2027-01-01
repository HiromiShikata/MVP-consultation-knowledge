export type UtcMonth = string & { readonly brand: "UtcMonth" };

export const toUtcMonth = (instant: Date): UtcMonth => {
	const year = String(instant.getUTCFullYear()).padStart(4, "0");
	const month = String(instant.getUTCMonth() + 1).padStart(2, "0");
	return `${year}-${month}` as UtcMonth;
};

export type TenantMonthlyUsage = {
	tenantId: string;
	utcMonth: UtcMonth;
	recordingSeconds: number;
	questionCount: number;
};

export type TenantMonthlyUsageLimit = {
	recordingSeconds: number;
	questionCount: number;
};

export type TenantMonthlyUsageIncrement = {
	tenantId: string;
	utcMonth: UtcMonth;
	recordingSecondsDelta: number;
	questionCountDelta: number;
	limit: TenantMonthlyUsageLimit;
};
