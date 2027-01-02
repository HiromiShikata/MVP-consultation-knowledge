import { describe, expect, it } from "vitest";
import type { PermissionKey } from "../../../domain/entity/Permission";
import {
	shellNavigationItems,
	type ShellNavigationKey,
} from "./shellNavigation";

const cases: Array<{
	name: string;
	permissions: PermissionKey[];
	isSuperAdmin: boolean;
	keys: ShellNavigationKey[];
}> = [
	{ name: "no permission", permissions: [], isSuperAdmin: false, keys: [] },
	{
		name: "record only",
		permissions: ["recordConsultation"],
		isSuperAdmin: false,
		keys: ["home", "consultations", "referenceDocuments"],
	},
	{
		name: "ask only",
		permissions: ["askQuestion"],
		isSuperAdmin: false,
		keys: ["home", "consultations", "questions", "referenceDocuments"],
	},
	{
		name: "documents only",
		permissions: ["manageReferenceDocuments"],
		isSuperAdmin: false,
		keys: ["referenceDocuments"],
	},
	{
		name: "users only",
		permissions: ["manageUsersAndOrganizations"],
		isSuperAdmin: false,
		keys: ["settings"],
	},
	{
		name: "superadmin without tenant permissions",
		permissions: [],
		isSuperAdmin: true,
		keys: ["tenants"],
	},
];

describe("shellNavigationItems", () => {
	it.each(cases)(
		"shows the allowed items for $name",
		({ permissions, isSuperAdmin, keys }) => {
			const items = shellNavigationItems({
				tenantSlug: "sample-kintai",
				permissions,
				isSuperAdmin,
			});
			expect(items.map((item) => item.key)).toEqual(keys);
		},
	);

	it("opens general settings for tenant managers and organizations otherwise", () => {
		const tenant = shellNavigationItems({
			tenantSlug: "sample-kintai",
			permissions: ["manageTenantSettings"],
			isSuperAdmin: false,
		}).find((item) => item.key === "settings");
		const users = shellNavigationItems({
			tenantSlug: "sample-kintai",
			permissions: ["manageUsersAndOrganizations"],
			isSuperAdmin: false,
		}).find((item) => item.key === "settings");
		expect(tenant?.href).toBe("/t/sample-kintai/settings/general");
		expect(users?.href).toBe("/t/sample-kintai/settings/organizations");
	});

	it.each([
		{
			name: "signed-in user with the paid flags on",
			flags: { paidSignUpEnabled: true, passwordResetEnabled: false },
			href: "/t/sample-kintai/settings/security",
		},
		{
			name: "signed-in user with only the password reset flag on",
			flags: { paidSignUpEnabled: false, passwordResetEnabled: true },
			href: "/t/sample-kintai/settings/security",
		},
	])(
		"opens the settings menu for a user with no settings permission: $name",
		({ flags, href }) => {
			const settings = shellNavigationItems({
				tenantSlug: "sample-kintai",
				permissions: [],
				isSuperAdmin: false,
				flags,
			}).find((item) => item.key === "settings");
			expect(settings?.href).toBe(href);
		},
	);

	it("keeps the settings menu hidden for a user with no permission when the flags are off", () => {
		const keys = shellNavigationItems({
			tenantSlug: "sample-kintai",
			permissions: [],
			isSuperAdmin: false,
			flags: { paidSignUpEnabled: false, passwordResetEnabled: false },
		}).map((item) => item.key);
		expect(keys).not.toContain("settings");
	});

	it("opens the billing tab for a contract manager with the paid flag on", () => {
		const settings = shellNavigationItems({
			tenantSlug: "sample-kintai",
			permissions: ["manageContract"],
			isSuperAdmin: false,
			flags: { paidSignUpEnabled: true, passwordResetEnabled: false },
		}).find((item) => item.key === "settings");
		expect(settings?.href).toBe("/t/sample-kintai/settings/billing");
	});
});
