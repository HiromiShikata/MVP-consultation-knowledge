export type Tenant = {
	id: string;
	slug: string;
	companyName: string;
	industry: string | null;
	retentionDays: number;
	minimumExperienceYears?: number;
	status: "active" | "stopped";
	stoppedAtIso?: string | null;
};

export const DEFAULT_RETENTION_DAYS = 1095;
export const MAX_RETENTION_DAYS = 3650;
