import { describe, expect, it } from "vitest";
import { RoleDefinitionCheck } from "./RoleDefinitionCheck";

describe("RoleDefinitionCheck", () => {
	it.each([
		{
			name: "accepts a named role with known permissions",
			input: {
				name: "相談担当",
				permissions: ["recordConsultation"],
				viewScope: { kind: "ownConsultations" } as const,
			},
			reason: null,
		},
		{
			name: "rejects an empty name",
			input: {
				name: "",
				permissions: [],
				viewScope: { kind: "wholeTenant" } as const,
			},
			reason: "nameEmpty",
		},
		{
			name: "rejects an unknown permission",
			input: {
				name: "x",
				permissions: ["unknownPermissionKey"],
				viewScope: { kind: "wholeTenant" } as const,
			},
			reason: "unknownPermission",
		},
		{
			name: "rejects a selection with no organization",
			input: {
				name: "x",
				permissions: [],
				viewScope: {
					kind: "selectedOrganizations",
					organizationIds: [],
					includeChildren: false,
				} as const,
			},
			reason: "viewScopeInvalid",
		},
	])("$name", ({ input, reason }) => {
		const result = RoleDefinitionCheck(input);
		if (reason === null)
			expect(result).toEqual({ ok: true, permissions: input.permissions });
		else expect(result).toEqual({ ok: false, reason });
	});
});
