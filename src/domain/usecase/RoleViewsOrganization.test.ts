import { describe, expect, it } from "vitest";
import type { RoleViewScope } from "../entity/Role";
import { RoleViewsOrganization } from "./RoleViewsOrganization";

const organizations = [
	{ id: "root", parentId: null },
	{ id: "care", parentId: "root" },
	{ id: "care-east", parentId: "care" },
	{ id: "general", parentId: "root" },
];

describe("RoleViewsOrganization", () => {
	it.each<{
		name: string;
		scope: RoleViewScope;
		organizationId: string;
		ownOrganizationId: string | null;
		expected: boolean;
	}>([
		{
			name: "whole tenant sees any organization",
			scope: { kind: "wholeTenant" },
			organizationId: "general",
			ownOrganizationId: null,
			expected: true,
		},
		{
			name: "own consultations never grant an organization",
			scope: { kind: "ownConsultations" },
			organizationId: "care",
			ownOrganizationId: "care",
			expected: false,
		},
		{
			name: "belonging organization includes its descendants",
			scope: { kind: "belongingOrganization" },
			organizationId: "care-east",
			ownOrganizationId: "care",
			expected: true,
		},
		{
			name: "belonging organization excludes its ancestors",
			scope: { kind: "belongingOrganization" },
			organizationId: "root",
			ownOrganizationId: "care",
			expected: false,
		},
		{
			name: "no belonging organization sees nothing",
			scope: { kind: "belongingOrganization" },
			organizationId: "care",
			ownOrganizationId: null,
			expected: false,
		},
		{
			name: "selected organization without children is exact",
			scope: {
				kind: "selectedOrganizations",
				organizationIds: ["care"],
				includeChildren: false,
			},
			organizationId: "care-east",
			ownOrganizationId: null,
			expected: false,
		},
		{
			name: "selected organization with children includes descendants",
			scope: {
				kind: "selectedOrganizations",
				organizationIds: ["care"],
				includeChildren: true,
			},
			organizationId: "care-east",
			ownOrganizationId: null,
			expected: true,
		},
		{
			name: "selected organizations outside the selection are hidden",
			scope: {
				kind: "selectedOrganizations",
				organizationIds: ["care"],
				includeChildren: true,
			},
			organizationId: "general",
			ownOrganizationId: null,
			expected: false,
		},
	])("$name", ({ scope, organizationId, ownOrganizationId, expected }) => {
		expect(
			RoleViewsOrganization({
				scope,
				organizationId,
				ownOrganizationId,
				organizations,
			}),
		).toBe(expected);
	});
});
