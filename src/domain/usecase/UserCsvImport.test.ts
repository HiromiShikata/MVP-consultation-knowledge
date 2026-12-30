import { describe, expect, it } from "vitest";
import type { Organization } from "../entity/Organization";
import type { Role } from "../entity/Role";
import type { User } from "../entity/User";
import type { UserRoleGrant } from "../entity/UserRoleGrant";
import { UserCsvImport } from "./UserCsvImport";
import {
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "./testing/inMemoryRepositories";

const tenantId = "tenant-sample-kintai";

const root: Organization = {
	id: "organization-root",
	tenantId,
	name: "本社",
	parentId: null,
};
const care: Organization = {
	id: "organization-care",
	tenantId,
	name: "業務支援部",
	parentId: root.id,
};
const ownerRole: Role = {
	id: "role-owner",
	tenantId,
	name: "Owner",
	fixed: "owner",
	permissions: [],
	viewScope: { kind: "wholeTenant" },
};
const superAdminRole: Role = {
	id: "role-super-admin",
	tenantId,
	name: "SuperAdmin",
	fixed: "superAdmin",
	permissions: [],
	viewScope: { kind: "wholeTenant" },
};
const viewerRole: Role = {
	id: "role-viewer",
	tenantId,
	name: "閲覧のみ",
	fixed: null,
	permissions: ["reviewConsultation"],
	viewScope: { kind: "wholeTenant" },
};
const staff: User = {
	id: "user-staff",
	tenantId,
	name: "例 花子",
	email: "staff@example.com",
	organizationId: care.id,
	status: "active",
	passwordHash: null,
	lastLoginAtIso: null,
};
const initialGrants: UserRoleGrant[] = [
	{ userId: staff.id, roleId: viewerRole.id },
];

const header = "氏名,メール,所属の組織名,ロール名\n";

const setup = () => {
	const users = new InMemoryUserRepository([staff]);
	const grants = new InMemoryUserRoleGrantRepository([...initialGrants]);
	const organizations = new InMemoryOrganizationRepository([root, care]);
	const roles = new InMemoryRoleRepository([
		ownerRole,
		superAdminRole,
		viewerRole,
	]);
	const invitations = new InMemoryInvitationRepository([]);
	return { users, grants, organizations, roles, invitations };
};

const allowAll = {
	isUserChangeAllowed: async () => true,
	isRoleGrantAllowed: async () => true,
};

const runImport = (
	state: ReturnType<typeof setup>,
	csvText: string,
	permits: Pick<
		typeof allowAll,
		"isUserChangeAllowed" | "isRoleGrantAllowed"
	> = allowAll,
) =>
	UserCsvImport(
		{
			users: state.users,
			organizations: state.organizations,
			roles: state.roles,
			grants: state.grants,
			invitations: state.invitations,
			clock: { nowIso: () => "2026-12-28T00:00:00.000Z" },
			newInvitationToken: () => "invitation-token",
			hashToken: async (value: string) => `hash:${value}`,
			...permits,
		},
		{ tenantId, csvText },
	);

describe("UserCsvImport authorization", () => {
	it("refuses to grant the SuperAdmin role and creates no user", async () => {
		const state = setup();
		const result = await runImport(
			state,
			`${header}例 次郎,new@example.com,業務支援部,SuperAdmin\n`,
			{
				isUserChangeAllowed: allowAll.isUserChangeAllowed,
				isRoleGrantAllowed: async (role) => role.fixed !== "superAdmin",
			},
		);
		expect(result.ok).toBe(false);
		expect(
			await state.users.findByTenantAndEmail(tenantId, "new@example.com"),
		).toBeNull();
	});

	it("refuses a row that would change the granted roles of an existing user to SuperAdmin", async () => {
		const state = setup();
		const result = await runImport(
			state,
			`${header}例 花子,staff@example.com,業務支援部,SuperAdmin\n`,
			{
				isUserChangeAllowed: allowAll.isUserChangeAllowed,
				isRoleGrantAllowed: async (role) => role.fixed !== "superAdmin",
			},
		);
		expect(result.ok).toBe(false);
		expect(await state.grants.listByUser(staff.id)).toEqual(initialGrants);
	});

	it.each([
		{
			name: "an existing user the actor cannot change",
			csvLine: "例 花子,staff@example.com,業務支援部,閲覧のみ",
			isUserChangeAllowed: async (change: { existingUser: User | null }) =>
				change.existingUser === null,
		},
		{
			name: "a new user placed in an organization the actor cannot manage",
			csvLine: "例 新人,new@example.com,本社,閲覧のみ",
			isUserChangeAllowed: async (change: { organizationId: string | null }) =>
				change.organizationId !== root.id,
		},
	])(
		"refuses a row for $name and changes nothing",
		async ({ csvLine, isUserChangeAllowed }) => {
			const state = setup();
			const result = await runImport(state, `${header}${csvLine}\n`, {
				isUserChangeAllowed,
				isRoleGrantAllowed: allowAll.isRoleGrantAllowed,
			});
			expect(result.ok).toBe(false);
			expect(await state.grants.listByUser(staff.id)).toEqual(initialGrants);
			expect(
				await state.users.findByTenantAndEmail(tenantId, "new@example.com"),
			).toBeNull();
		},
	);

	it("imports rows the actor is allowed to change", async () => {
		const state = setup();
		const result = await runImport(
			state,
			`${header}例 花子,staff@example.com,業務支援部,閲覧のみ\n例 新人,new@example.com,業務支援部,閲覧のみ\n`,
		);
		expect(result).toMatchObject({
			ok: true,
			createdCount: 1,
			updatedCount: 1,
		});
	});
});

describe("UserCsvImport owner role name", () => {
	it.each([
		{ name: "the screen name", roleName: "オーナー" },
		{ name: "the internal name", roleName: "Owner" },
	])("grants the Owner role for the role name $name", async ({ roleName }) => {
		const state = setup();
		const result = await runImport(
			state,
			`${header}例 新人,new@example.com,業務支援部,${roleName}\n`,
		);
		expect(result).toMatchObject({ ok: true, createdCount: 1 });
		const created = await state.users.findByTenantAndEmail(
			tenantId,
			"new@example.com",
		);
		expect(created).not.toBeNull();
		expect(await state.grants.listByUser(created?.id ?? "")).toEqual([
			{ userId: created?.id, roleId: ownerRole.id },
		]);
	});
});
