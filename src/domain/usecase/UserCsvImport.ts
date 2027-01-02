import { parseUserCsv } from "../entity/UserCsvRow";
import type { Role } from "../entity/Role";
import type { User } from "../entity/User";
import type {
	Clock,
	InvitationRepository,
	OrganizationRepository,
	RoleRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";
import { hashToken as defaultHashToken } from "./tokenHash";

const OWNER_SCREEN_NAME = "オーナー";

function csvRoleNames(role: Role): string[] {
	return role.fixed === "owner" ? [role.name, OWNER_SCREEN_NAME] : [role.name];
}

export type UserCsvChange = {
	existingUser: User | null;
	organizationId: string | null;
};

export async function UserCsvImport(
	deps: {
		users: UserRepository;
		organizations: OrganizationRepository;
		roles: RoleRepository;
		grants: UserRoleGrantRepository;
		invitations: InvitationRepository;
		clock: Clock;
		newInvitationToken: () => string;
		hashToken?: (value: string) => Promise<string>;
		isUserChangeAllowed: (change: UserCsvChange) => Promise<boolean>;
		isRoleGrantAllowed: (role: Role, change: UserCsvChange) => Promise<boolean>;
	},
	input: { tenantId: string; csvText: string },
) {
	const parsed = parseUserCsv(input.csvText);
	if (!parsed.ok) return parsed;
	const organizations = await deps.organizations.listByTenant(input.tenantId);
	const roles = await deps.roles.listByTenant(input.tenantId);
	const errors: { line: number; message: string }[] = [];
	const plannedRows: {
		row: (typeof parsed.rows)[number];
		existingUser: User | null;
		organizationId: string;
		roleId: string;
	}[] = [];
	for (const [index, row] of parsed.rows.entries()) {
		const line = index + 2;
		if (
			row.experienceStartYear != null &&
			row.experienceStartYear > new Date(deps.clock.nowIso()).getUTCFullYear()
		)
			errors.push({ line, message: "経験開始年は今年以前にしてください" });
		const organization = organizations.find(
			(candidate) => candidate.name === row.organizationName,
		);
		const role = roles.find((candidate) =>
			csvRoleNames(candidate).includes(row.roleName),
		);
		if (!organization)
			errors.push({ line, message: "所属の組織が見つかりません" });
		if (!role) errors.push({ line, message: "ロールが見つかりません" });
		if (!organization || !role) continue;
		const existingUser = await deps.users.findByTenantAndEmail(
			input.tenantId,
			row.email,
		);
		const change: UserCsvChange = {
			existingUser,
			organizationId: organization.id,
		};
		if (!(await deps.isUserChangeAllowed(change)))
			errors.push({ line, message: "この利用者または組織は変更できません" });
		if (!(await deps.isRoleGrantAllowed(role, change)))
			errors.push({ line, message: "このロールは付与できません" });
		plannedRows.push({
			row,
			existingUser,
			organizationId: organization.id,
			roleId: role.id,
		});
	}
	if (errors.length) return { ok: false as const, errors };
	let createdCount = 0;
	let updatedCount = 0;
	const invitations: { email: string; invitationToken: string }[] = [];
	for (const { row, existingUser, organizationId, roleId } of plannedRows) {
		const user: User = existingUser ?? {
			id: crypto.randomUUID(),
			tenantId: input.tenantId,
			name: row.name,
			email: row.email,
			organizationId: null,
			status: "active" as const,
			passwordHash: null,
			lastLoginAtIso: null,
		};
		user.name = row.name;
		user.organizationId = organizationId;
		if (row.position !== undefined) user.position = row.position;
		if (row.experienceStartYear !== undefined)
			user.experienceStartYear = row.experienceStartYear;
		await deps.users.save(user);
		await deps.grants.replaceByUser(user.id, [{ userId: user.id, roleId }]);
		if (existingUser) {
			updatedCount += 1;
			continue;
		}
		createdCount += 1;
		const invitationToken = deps.newInvitationToken();
		await deps.invitations.save({
			tokenHash: await (deps.hashToken ?? defaultHashToken)(invitationToken),
			tenantId: input.tenantId,
			email: row.email,
			roleIds: [roleId],
			expiresAtIso: new Date(
				Date.parse(deps.clock.nowIso()) + 72 * 3600000,
			).toISOString(),
			acceptedAtIso: null,
			revokedAtIso: null,
		});
		invitations.push({ email: row.email, invitationToken });
	}
	return { ok: true as const, createdCount, updatedCount, invitations };
}
