import type {
	TenantMonthlyUsage,
	TenantMonthlyUsageIncrement,
	UtcMonth,
} from "../../../entity/TenantMonthlyUsage";

export type TenantMonthlyUsageAddResult =
	| { outcome: "added"; usage: TenantMonthlyUsage }
	| { outcome: "limitExceeded" };

export interface TenantMonthlyUsageRepository {
	findByTenantAndMonth(
		tenantId: string,
		utcMonth: UtcMonth,
	): Promise<TenantMonthlyUsage | null>;
	addWithinLimit(
		increment: TenantMonthlyUsageIncrement,
	): Promise<TenantMonthlyUsageAddResult>;
}
