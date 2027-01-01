import type { PermissionKey } from "../../../domain/entity/Permission";
import type { SettingsTabItem } from "../../../components/ui/SettingsTabs";

export type SettingsTabKey =
	| "general"
	| "organizations"
	| "users"
	| "roles"
	| "auditLog"
	| "sso"
	| "account";

const TABS: ReadonlyArray<{
	key: SettingsTabKey;
	label: string;
	href: (tenantSlug: string) => string;
	required: PermissionKey[] | null;
}> = [
	{
		key: "general",
		label: "テナント設定",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/general`,
		required: ["manageTenantSettings"],
	},
	{
		key: "organizations",
		label: "組織",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/organizations`,
		required: ["manageUsersAndOrganizations"],
	},
	{
		key: "users",
		label: "利用者",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/users`,
		required: ["manageUsersAndOrganizations"],
	},
	{
		key: "roles",
		label: "ロール",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/roles`,
		required: ["manageTenantSettings"],
	},
	{
		key: "auditLog",
		label: "監査ログ",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/audit-log`,
		required: ["manageTenantSettings"],
	},
	{
		key: "sso",
		label: "SSO",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/sso`,
		required: ["manageIdentityProvider"],
	},
	{
		key: "account",
		label: "アカウント",
		href: () => "/account",
		required: null,
	},
];

export function settingsTabItems({
	tenantSlug,
	permissions,
	current,
}: {
	tenantSlug: string;
	permissions: readonly PermissionKey[];
	current: SettingsTabKey | null;
}): SettingsTabItem[] {
	return TABS.filter((tab) => settingsTabAllowed(tab.key, permissions)).map(
		(tab) => ({
			key: tab.key,
			label: tab.label,
			href: tab.href(tenantSlug),
			current: tab.key === current,
		}),
	);
}

export function settingsTabAllowed(
	key: SettingsTabKey,
	permissions: readonly PermissionKey[],
): boolean {
	const tab = TABS.find((candidate) => candidate.key === key);
	if (tab === undefined) return false;
	return (
		tab.required === null ||
		tab.required.some((permission) => permissions.includes(permission))
	);
}
