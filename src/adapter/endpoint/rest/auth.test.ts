import { describe, expect, it } from "vitest";
import type { Role } from "../../../domain/entity/Role";
import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import {
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { createAuth } from "./auth";
import type { KnowledgeDeps } from "./restTypes";
import {
	care,
	ownerRole,
	ownerUser,
	root,
	staffUser,
	superAdminRole,
	tenant,
} from "./testApp";

const documentManagerRole: Role = {
	id: "role-document-manager",
	tenantId: tenant.id,
	name: "資料の管理",
	fixed: null,
	permissions: ["manageReferenceDocuments"],
	viewScope: { kind: "wholeTenant" },
};

function makeAuth(grants: UserRoleGrant[]) {
	const deps = {
		users: new InMemoryUserRepository([ownerUser, staffUser]),
		roles: new InMemoryRoleRepository([
			ownerRole,
			superAdminRole,
			documentManagerRole,
		]),
		grants: new InMemoryUserRoleGrantRepository(grants),
		organizations: new InMemoryOrganizationRepository([root, care]),
		tenants: new InMemoryTenantRepository([tenant]),
	} as unknown as KnowledgeDeps;
	return createAuth(deps);
}

function currentFor(userId: string) {
	return {
		user: { ...staffUser, id: userId },
		session: {},
		tenant,
	} as unknown as Parameters<ReturnType<typeof makeAuth>["permitted"]>[0];
}

describe("createAuth permission gates", () => {
	const cases: {
		name: string;
		grants: UserRoleGrant[];
		permission: "manageReferenceDocuments";
		expected: boolean;
	}[] = [
		{
			name: "owner fixed role holds every tenant permission",
			grants: [{ userId: staffUser.id, roleId: ownerRole.id }],
			permission: "manageReferenceDocuments",
			expected: true,
		},
		{
			name: "superAdmin fixed role alone grants no tenant permission",
			grants: [{ userId: staffUser.id, roleId: superAdminRole.id }],
			permission: "manageReferenceDocuments",
			expected: false,
		},
		{
			name: "custom role grants its own listed permission",
			grants: [{ userId: staffUser.id, roleId: documentManagerRole.id }],
			permission: "manageReferenceDocuments",
			expected: true,
		},
		{
			name: "user with no grant has no permission",
			grants: [],
			permission: "manageReferenceDocuments",
			expected: false,
		},
	];

	it.each(cases)(
		"permitted: $name",
		async ({ grants, permission, expected }) => {
			const auth = makeAuth(grants);
			expect(await auth.permitted(currentFor(staffUser.id), permission)).toBe(
				expected,
			);
		},
	);

	it.each(cases)(
		"permittedWholeTenant: $name",
		async ({ grants, permission, expected }) => {
			const auth = makeAuth(grants);
			expect(
				await auth.permittedWholeTenant(currentFor(staffUser.id), permission),
			).toBe(expected);
		},
	);

	it.each(cases)(
		"permittedForOrganization: $name",
		async ({ grants, permission, expected }) => {
			const auth = makeAuth(grants);
			expect(
				await auth.permittedForOrganization(
					currentFor(staffUser.id),
					permission,
					care.id,
				),
			).toBe(expected);
		},
	);
});
