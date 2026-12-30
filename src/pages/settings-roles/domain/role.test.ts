import { describe, expect, it } from "vitest";
import type { RoleViewScope } from "../../../domain/entity/Role";
import {
	assignableRoles,
	roleDisplayName,
	sortRoles,
	splitRolesByFixed,
	viewScopeLabel,
	visibleRoles,
	type RoleSummary,
} from "./role";

const role = (
	id: string,
	name: string,
	fixed: RoleSummary["fixed"],
): RoleSummary => ({
	id,
	name,
	fixed,
	permissions: [],
	viewScope: { kind: "ownConsultations" },
});

describe("sortRoles", () => {
	it("puts Owner before SuperAdmin and then custom roles by name", () => {
		const sorted = sortRoles([
			role("c", "Gamma", null),
			role("s", "SuperAdmin", "superAdmin"),
			role("o", "Owner", "owner"),
			role("a", "Beta", null),
		]);
		expect(sorted.map((item) => item.name)).toEqual([
			"Owner",
			"SuperAdmin",
			"Beta",
			"Gamma",
		]);
	});
});

describe("viewScopeLabel", () => {
	it.each([
		{
			viewScope: { kind: "ownConsultations" } as RoleViewScope,
			label: "自分の相談",
		},
		{
			viewScope: { kind: "belongingOrganization" } as RoleViewScope,
			label: "所属の組織",
		},
		{
			viewScope: {
				kind: "selectedOrganizations",
				organizationIds: ["o1"],
				includeChildren: true,
			} as RoleViewScope,
			label: "選んだ組織",
		},
		{ viewScope: { kind: "wholeTenant" } as RoleViewScope, label: "全社" },
	])("labels $label", ({ viewScope, label }) => {
		expect(viewScopeLabel(viewScope)).toBe(label);
	});
});

describe("splitRolesByFixed", () => {
	it("separates the fixed roles from the custom roles, each in display order", () => {
		const split = splitRolesByFixed([
			role("c", "Gamma", null),
			role("s", "SuperAdmin", "superAdmin"),
			role("o", "Owner", "owner"),
			role("a", "Beta", null),
		]);
		expect(split.fixedRoles.map((item) => item.name)).toEqual([
			"Owner",
			"SuperAdmin",
		]);
		expect(split.customRoles.map((item) => item.name)).toEqual([
			"Beta",
			"Gamma",
		]);
	});
});

describe("roleDisplayName", () => {
	it.each([
		{ name: "Owner", fixed: "owner" as const, expected: "オーナー" },
		{
			name: "SuperAdmin",
			fixed: "superAdmin" as const,
			expected: "全テナント管理者",
		},
		{ name: "閲覧のみ", fixed: null, expected: "閲覧のみ" },
	])(
		"shows the $name role (fixed: $fixed) as $expected",
		({ name, fixed, expected }) => {
			expect(roleDisplayName({ name, fixed })).toBe(expected);
		},
	);
});

describe("assignableRoles", () => {
	it("leaves out SuperAdmin, which no user can be granted", () => {
		const roles = [
			role("o", "Owner", "owner"),
			role("s", "SuperAdmin", "superAdmin"),
			role("c", "Beta", null),
		];
		expect(assignableRoles(roles).map((item) => item.id)).toEqual(["o", "c"]);
	});
});

describe("visibleRoles", () => {
	it.each([
		{ viewerIsSuperAdmin: false, expected: ["o", "c"] },
		{ viewerIsSuperAdmin: true, expected: ["o", "s", "c"] },
	])(
		"lists $expected for a viewer with SuperAdmin=$viewerIsSuperAdmin",
		({ viewerIsSuperAdmin, expected }) => {
			const roles = [
				role("o", "Owner", "owner"),
				role("s", "SuperAdmin", "superAdmin"),
				role("c", "Beta", null),
			];
			expect(
				visibleRoles(roles, { viewerIsSuperAdmin }).map((item) => item.id),
			).toEqual(expected);
		},
	);
});
