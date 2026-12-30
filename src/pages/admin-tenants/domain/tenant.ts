export type TenantStatus = "active" | "stopped";

export type AdminTenant = {
	id: string;
	slug: string;
	companyName: string;
	industry: string;
	retentionDays: number;
	status: TenantStatus;
};

export type AdminTenantUsage = {
	createdAtIso: string;
	organizationCount: number;
	userCount: number;
	consultationCount: number;
};

export const TENANT_STATUS_LABELS: Record<TenantStatus, string> = {
	active: "利用中",
	stopped: "停止中",
};

export function nextTenantStatusFor(status: TenantStatus): TenantStatus {
	return status === "active" ? "stopped" : "active";
}
