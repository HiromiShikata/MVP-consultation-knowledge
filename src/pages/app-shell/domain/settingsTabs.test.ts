import { describe, expect, it } from "vitest";
import type { PermissionKey } from "../../../domain/entity/Permission";
import {
	settingsTabAllowed,
	settingsTabItems,
	type SettingsTabKey,
} from "./settingsTabs";

describe("settingsTabItems", () => {
	it.each([
		{
			name: "tenant manager",
			permissions: ["manageTenantSettings"] as PermissionKey[],
			keys: ["general", "roles", "auditLog", "account"],
		},
		{
			name: "organization and user manager",
			permissions: ["manageUsersAndOrganizations"] as PermissionKey[],
			keys: ["organizations", "users", "account"],
		},
		{
			name: "no settings permission",
			permissions: ["askQuestion"] as PermissionKey[],
			keys: ["account"],
		},
	])("shows the tabs for $name", ({ permissions, keys }) => {
		const items = settingsTabItems({
			tenantSlug: "sample-kintai",
			permissions,
			current: null,
		});
		expect(items.map((item) => item.key)).toEqual(keys);
	});

	it("marks only the current tab and builds the tenant URL", () => {
		const current: SettingsTabKey = "users";
		const items = settingsTabItems({
			tenantSlug: "sample-kintai",
			permissions: ["manageUsersAndOrganizations"],
			current,
		});
		expect(items.map((item) => [item.key, item.current, item.href])).toEqual([
			["organizations", false, "/t/sample-kintai/settings/organizations"],
			["users", true, "/t/sample-kintai/settings/users"],
			["account", false, "/account"],
		]);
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
