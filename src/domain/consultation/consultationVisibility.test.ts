import { describe, expect, it } from "vitest";
import type { Organization } from "../entity/Organization";
import type { Role } from "../entity/Role";
import {
	canRecordInOrganization,
	canViewConsultation,
	canViewReferenceDocument,
	mergeOrganizationViewScopes,
	roleGrantsPermission,
	viewScopeForPermission,
} from "./consultationVisibility";

const organizations: Organization[] = [
	{ id: "head", tenantId: "t", name: "本社", parentId: null },
	{ id: "head-desk", tenantId: "t", name: "本社 相談部", parentId: "head" },
	{ id: "west", tenantId: "t", name: "西支店", parentId: null },
];

const role = (overrides: Partial<Role>): Role => ({
	id: "role",
	tenantId: "t",
	name: "相談担当",
	fixed: null,
	permissions: ["recordConsultation"],
	viewScope: { kind: "belongingOrganization" },
	...overrides,
});

describe("roleGrantsPermission", () => {
	it.each([
		{
			name: "owner grants every permission",
			role: role({ fixed: "owner", permissions: [] }),
			permission: "reviewConsultation",
			expected: true,
		},
		{
			name: "superAdmin grants nothing",
			role: role({ fixed: "superAdmin", permissions: ["recordConsultation"] }),
			permission: "recordConsultation",
			expected: false,
		},
		{
			name: "custom role grants a listed permission",
			role: role({ permissions: ["askQuestion"] }),
			permission: "askQuestion",
			expected: true,
		},
		{
			name: "custom role denies an unlisted permission",
			role: role({ permissions: ["askQuestion"] }),
			permission: "recordConsultation",
			expected: false,
		},
	])("$name", ({ role, permission, expected }) => {
		expect(roleGrantsPermission(role, permission as never)).toBe(expected);
	});
});

describe("viewScopeForPermission", () => {
	it.each([
		{
			name: "whole tenant role sees all organizations",
			roles: [role({ viewScope: { kind: "wholeTenant" } })],
			expected: { kind: "all" },
		},
		{
			name: "belonging organization includes descendants",
			roles: [role({ viewScope: { kind: "belongingOrganization" } })],
			expected: {
				kind: "organizations",
				organizationIds: ["head", "head-desk"],
			},
		},
		{
			name: "own consultations gives no organizations",
			roles: [role({ viewScope: { kind: "ownConsultations" } })],
			expected: { kind: "organizations", organizationIds: [] },
		},
		{
			name: "ungranted role contributes nothing",
			roles: [role({ id: "other", viewScope: { kind: "wholeTenant" } })],
			expected: { kind: "organizations", organizationIds: [] },
		},
	])("$name", ({ roles, expected }) => {
		expect(
			viewScopeForPermission({
				permission: "recordConsultation",
				roles,
				grantedRoleIds: ["role"],
				organizations,
				ownOrganizationId: "head",
			}),
		).toEqual(expected);
	});
});

describe("canRecordInOrganization", () => {
	const cases: {
		name: string;
		scope: Parameters<typeof canRecordInOrganization>[0]["scope"];
		organizationId: string;
		ownOrganizationId: string | null;
		expected: boolean;
	}[] = [
		{
			name: "any organization under an all scope",
			scope: { kind: "all" },
			organizationId: "org-west",
			ownOrganizationId: "org-head-desk",
			expected: true,
		},
		{
			name: "an organization in the scope",
			scope: { kind: "organizations", organizationIds: ["org-west"] },
			organizationId: "org-west",
			ownOrganizationId: "org-head-desk",
			expected: true,
		},
		{
			name: "the own organization of a self-scoped recorder",
			scope: { kind: "organizations", organizationIds: [] },
			organizationId: "org-head-desk",
			ownOrganizationId: "org-head-desk",
			expected: true,
		},
		{
			name: "an organization the self-scoped recorder does not belong to",
			scope: { kind: "organizations", organizationIds: [] },
			organizationId: "org-west",
			ownOrganizationId: "org-head-desk",
			expected: false,
		},
		{
			name: "an organization outside the scope when the user has no organization",
			scope: { kind: "organizations", organizationIds: ["org-head"] },
			organizationId: "org-west",
			ownOrganizationId: null,
			expected: false,
		},
	];
	it.each(cases)(
		"$name",
		({ scope, organizationId, ownOrganizationId, expected }) => {
			expect(
				canRecordInOrganization({ scope, organizationId, ownOrganizationId }),
			).toBe(expected);
		},
	);
});

describe("canViewConsultation", () => {
	const consultation = { assigneeUserId: "user-a", organizationId: "west" };
	it.each([
		{
			name: "the assignee sees it without an organization scope",
			userId: "user-a",
			scope: { kind: "organizations", organizationIds: [] } as const,
			expected: true,
		},
		{
			name: "a whole tenant scope sees it",
			userId: "user-b",
			scope: { kind: "all" } as const,
			expected: true,
		},
		{
			name: "an organization in scope sees it",
			userId: "user-b",
			scope: { kind: "organizations", organizationIds: ["west"] } as const,
			expected: true,
		},
		{
			name: "an organization out of scope does not see it",
			userId: "user-b",
			scope: { kind: "organizations", organizationIds: ["head"] } as const,
			expected: false,
		},
	])("$name", ({ userId, scope, expected }) => {
		expect(canViewConsultation(consultation, { userId }, scope)).toBe(expected);
	});
});

describe("canViewReferenceDocument", () => {
	it.each([
		{
			name: "a document of an organization in scope",
			document: { organizationId: "head", sharedToChildOrganizations: false },
			scope: { kind: "organizations", organizationIds: ["head"] } as const,
			expected: true,
		},
		{
			name: "a shared document is visible to a descendant organization",
			document: { organizationId: "head", sharedToChildOrganizations: true },
			scope: { kind: "organizations", organizationIds: ["head-desk"] } as const,
			expected: true,
		},
		{
			name: "an unshared document is hidden from a descendant organization",
			document: { organizationId: "head", sharedToChildOrganizations: false },
			scope: { kind: "organizations", organizationIds: ["head-desk"] } as const,
			expected: false,
		},
		{
			name: "a shared document is hidden from an unrelated organization",
			document: { organizationId: "head", sharedToChildOrganizations: true },
			scope: { kind: "organizations", organizationIds: ["west"] } as const,
			expected: false,
		},
	])("$name", ({ document, scope, expected }) => {
		expect(canViewReferenceDocument(document, scope, organizations)).toBe(
			expected,
		);
	});
});

describe("mergeOrganizationViewScopes", () => {
	it("returns all when any scope is all, else the union", () => {
		expect(
			mergeOrganizationViewScopes([
				{ kind: "organizations", organizationIds: ["a"] },
				{ kind: "all" },
			]),
		).toEqual({ kind: "all" });
		expect(
			mergeOrganizationViewScopes([
				{ kind: "organizations", organizationIds: ["a"] },
				{ kind: "organizations", organizationIds: ["a", "b"] },
			]),
		).toEqual({ kind: "organizations", organizationIds: ["a", "b"] });
	});
});
