import { describe, expect, it } from "vitest";
import type { PermissionKey } from "../../../domain/entity/Permission";
import {
	settingsTabAllowed,
	settingsTabItems,
	type SettingsTabKey,
} from "./settingsTabs";

const allOn = { paidSignUpEnabled: true, passwordResetEnabled: true };
const allOff = { paidSignUpEnabled: false, passwordResetEnabled: false };

describe("settingsTabItems", () => {
	it.each([
		{
			name: "tenant manager",
			permissions: ["manageTenantSettings"] as PermissionKey[],
			keys: ["general", "roles", "auditLog", "security", "usage", "account"],
		},
		{
			name: "organization and user manager",
			permissions: ["manageUsersAndOrganizations"] as PermissionKey[],
			keys: ["organizations", "users", "security", "usage", "account"],
		},
		{
			name: "contract manager",
			permissions: ["manageContract"] as PermissionKey[],
			keys: ["billing", "security", "usage", "account"],
		},
		{
			name: "no settings permission",
			permissions: ["askQuestion"] as PermissionKey[],
			keys: ["security", "usage", "account"],
		},
	])("shows the tabs for $name", ({ permissions, keys }) => {
		const items = settingsTabItems({
			tenantSlug: "sample-kintai",
			permissions,
			flags: allOn,
			current: null,
		});
		expect(items.map((item) => item.key)).toEqual(keys);
	});

	it("marks only the current tab and builds the tenant URL", () => {
		const current: SettingsTabKey = "users";
		const items = settingsTabItems({
			tenantSlug: "sample-kintai",
			permissions: ["manageUsersAndOrganizations"],
			flags: allOn,
			current,
		});
		expect(items.map((item) => [item.key, item.current, item.href])).toEqual([
			["organizations", false, "/t/sample-kintai/settings/organizations"],
			["users", true, "/t/sample-kintai/settings/users"],
			["security", false, "/t/sample-kintai/settings/security"],
			["usage", false, "/t/sample-kintai/settings/usage"],
			["account", false, "/account"],
		]);
	});

	it.each([
		{
			name: "paid sign-up on shows the paid tabs to a contract manager",
			flags: allOn,
			keys: ["billing", "dataExport", "security", "usage", "account"],
			permissions: ["manageContract", "exportTenantData"] as PermissionKey[],
		},
		{
			name: "paid sign-up off hides billing, export, usage and SSO",
			flags: { paidSignUpEnabled: false, passwordResetEnabled: true },
			keys: ["security", "account"],
			permissions: [
				"manageContract",
				"exportTenantData",
				"manageIdentityProvider",
			] as PermissionKey[],
		},
		{
			name: "security is hidden when neither password reset nor paid sign-up is on",
			flags: allOff,
			keys: ["account"],
			permissions: [] as PermissionKey[],
		},
		{
			name: "security shows with only password reset on",
			flags: { paidSignUpEnabled: false, passwordResetEnabled: true },
			keys: ["security", "account"],
			permissions: [] as PermissionKey[],
		},
	])("$name", ({ flags, keys, permissions }) => {
		const items = settingsTabItems({
			tenantSlug: "sample-kintai",
			permissions,
			flags,
			current: null,
		});
		expect(items.map((item) => item.key)).toEqual(keys);
	});
});

describe("settingsTabAllowed", () => {
	it.each([
		{
			name: "user manager may open the users screen",
			key: "users" as SettingsTabKey,
			permissions: ["manageUsersAndOrganizations"] as PermissionKey[],
			allowed: true,
		},
		{
			name: "user manager may not open the roles screen",
			key: "roles" as SettingsTabKey,
			permissions: ["manageUsersAndOrganizations"] as PermissionKey[],
			allowed: false,
		},
		{
			name: "any signed-in user may open the account screen",
			key: "account" as SettingsTabKey,
			permissions: [] as PermissionKey[],
			allowed: true,
		},
		{
			name: "a user without permissions may not open the audit log",
			key: "auditLog" as SettingsTabKey,
			permissions: ["askQuestion"] as PermissionKey[],
			allowed: false,
		},
	])("$name", ({ key, permissions, allowed }) => {
		expect(settingsTabAllowed(key, permissions)).toBe(allowed);
	});
});
