import type { PermissionKey } from "../../../domain/entity/Permission";
import type { SettingsTabItem } from "../../../components/ui/SettingsTabs";
import type { FeatureFlags } from "./appRoute";

export type SettingsTabKey =
	| "general"
	| "organizations"
	| "users"
	| "roles"
	| "auditLog"
	| "sso"
	| "billing"
	| "dataExport"
	| "security"
	| "usage"
	| "account";

type TabFlag = "paidSignUp" | "passwordResetOrPaid";

const TABS: ReadonlyArray<{
	key: SettingsTabKey;
	label: string;
	href: (tenantSlug: string) => string;
	required: PermissionKey[] | null;
	flag: TabFlag | null;
}> = [
	{
		key: "general",
		label: "テナント設定",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/general`,
		required: ["manageTenantSettings"],
		flag: null,
	},
	{
		key: "organizations",
		label: "組織",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/organizations`,
		required: ["manageUsersAndOrganizations"],
		flag: null,
	},
	{
		key: "users",
		label: "利用者",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/users`,
		required: ["manageUsersAndOrganizations"],
		flag: null,
	},
	{
		key: "roles",
		label: "ロール",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/roles`,
		required: ["manageTenantSettings"],
		flag: null,
	},
	{
		key: "auditLog",
		label: "監査ログ",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/audit-log`,
		required: ["manageTenantSettings"],
		flag: null,
	},
	{
		key: "sso",
		label: "SSO",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/sso`,
		required: ["manageIdentityProvider"],
		flag: "paidSignUp",
	},
	{
		key: "billing",
		label: "契約と支払い",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/billing`,
		required: ["manageContract"],
		flag: "paidSignUp",
	},
	{
		key: "dataExport",
		label: "データの書き出し",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/data-export`,
		required: ["exportTenantData"],
		flag: "paidSignUp",
	},
	{
		key: "security",
		label: "セキュリティ",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/security`,
		required: null,
		flag: "passwordResetOrPaid",
	},
	{
		key: "usage",
		label: "利用状況",
		href: (tenantSlug) => `/t/${tenantSlug}/settings/usage`,
		required: null,
		flag: "paidSignUp",
	},
	{
		key: "account",
		label: "アカウント",
		href: () => "/account",
		required: null,
		flag: null,
	},
];

export function settingsTabItems({
	tenantSlug,
	permissions,
	flags,
	current,
}: {
	tenantSlug: string;
	permissions: readonly PermissionKey[];
	flags: FeatureFlags;
	current: SettingsTabKey | null;
}): SettingsTabItem[] {
	return TABS.filter(
		(tab) =>
			settingsTabAllowed(tab.key, permissions) &&
			settingsTabFlagOn(tab.key, flags),
	).map((tab) => ({
		key: tab.key,
		label: tab.label,
		href: tab.href(tenantSlug),
		current: tab.key === current,
	}));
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

export function settingsTabFlagOn(
	key: SettingsTabKey,
	flags: FeatureFlags,
): boolean {
	const tab = TABS.find((candidate) => candidate.key === key);
	if (tab === undefined) return false;
	switch (tab.flag) {
		case null:
			return true;
		case "paidSignUp":
			return flags.paidSignUpEnabled;
		case "passwordResetOrPaid":
			return flags.paidSignUpEnabled || flags.passwordResetEnabled;
	}
}
