export type UserStatus = "active" | "suspended" | "invited";

export type UserSummary = {
	id: string;
	name: string;
	email: string;
	organizationId: string | null;
	position: string | null;
	experienceStartYear: number | null;
	status: UserStatus;
	lastLoginAtIso: string | null;
	roleIds: string[];
};

export type UserInput = {
	name: string;
	email: string;
	organizationId: string;
	position: string | null;
	experienceStartYear: number | null;
	roleIds: string[];
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
	active: "有効",
	suspended: "停止",
	invited: "招待中",
};

export function filterUsers(
	users: readonly UserSummary[],
	{
		query,
		organizationId,
		status = "",
	}: { query: string; organizationId: string; status?: UserStatus | "" },
): UserSummary[] {
	const needle = query.trim().toLowerCase();
	return users.filter(
		(user) =>
			(organizationId === "" || user.organizationId === organizationId) &&
			(status === "" || user.status === status) &&
			(needle === "" ||
				user.name.toLowerCase().includes(needle) ||
				user.email.toLowerCase().includes(needle)),
	);
}

export function lastUsedLabelOf(
	user: Pick<UserSummary, "lastLoginAtIso">,
	formatDateTime: (iso: string) => string,
): string {
	if (user.lastLoginAtIso !== null) return formatDateTime(user.lastLoginAtIso);
	return "—";
}

export function nextStatusFor(status: UserStatus): "active" | "suspended" {
	return status === "suspended" ? "active" : "suspended";
}

export function invitationUrl(origin: string, invitationPath: string): string {
	return `${origin}${invitationPath}`;
}
