export type User = {
	id: string;
	tenantId: string;
	name: string;
	email: string;
	organizationId: string | null;
	position?: string | null;
	experienceStartYear?: number | null;
	status: "active" | "suspended";
	passwordHash: string | null;
	lastLoginAtIso: string | null;
};
