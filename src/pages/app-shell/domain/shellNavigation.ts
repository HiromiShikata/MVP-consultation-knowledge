import type { PermissionKey } from "../../../domain/entity/Permission";
import type { FeatureFlags } from "./appRoute";
import { settingsTabItems } from "./settingsTabs";

const FLAGS_OFF: FeatureFlags = {
	paidSignUpEnabled: false,
	passwordResetEnabled: false,
};

export type ShellNavigationKey =
	| "home"
	| "consultations"
	| "questions"
	| "referenceDocuments"
	| "settings"
	| "tenants";

export type ShellNavigationItem = {
	key: ShellNavigationKey;
	label: string;
	href: string;
};

const CONSULTATION_PERMISSIONS: readonly PermissionKey[] = [
	"recordConsultation",
	"reviewConsultation",
];

const CONSULTATION_MENU_PERMISSIONS: readonly PermissionKey[] = [
	...CONSULTATION_PERMISSIONS,
	"askQuestion",
];

const HOME_PERMISSIONS: readonly PermissionKey[] = [
	...CONSULTATION_PERMISSIONS,
	"askQuestion",
];

const REFERENCE_DOCUMENT_READ_PERMISSIONS: readonly PermissionKey[] = [
	...CONSULTATION_PERMISSIONS,
	"askQuestion",
	"manageReferenceDocuments",
];

const SETTINGS_PERMISSIONS: readonly PermissionKey[] = [
	"manageUsersAndOrganizations",
	"manageTenantSettings",
];

export function shellNavigationItems({
	tenantSlug,
	permissions,
	isSuperAdmin,
	flags = FLAGS_OFF,
}: {
	tenantSlug: string;
	permissions: readonly PermissionKey[];
	isSuperAdmin: boolean;
	flags?: FeatureFlags;
}): ShellNavigationItem[] {
	const anyOf = (required: readonly PermissionKey[]) =>
		required.some((permission) => permissions.includes(permission));
	// The settings menu also opens for a user who can see at least one settings tab (for example the login-only usage and security tabs).
	const settingsTabs = settingsTabItems({
		tenantSlug,
		permissions,
		flags,
		current: null,
	}).filter((tab) => tab.key !== "account");
	const settingsHref = permissions.includes("manageTenantSettings")
		? `/t/${tenantSlug}/settings/general`
		: permissions.includes("manageUsersAndOrganizations")
			? `/t/${tenantSlug}/settings/organizations`
			: (settingsTabs[0]?.href ?? `/t/${tenantSlug}/settings/organizations`);
	const items: Array<{ visible: boolean; item: ShellNavigationItem }> = [
		{
			visible: anyOf(HOME_PERMISSIONS),
			item: { key: "home", label: "ホーム", href: `/t/${tenantSlug}/home` },
		},
		{
			visible: anyOf(CONSULTATION_MENU_PERMISSIONS),
			item: {
				key: "consultations",
				label: "相談",
				href: `/t/${tenantSlug}/consultations`,
			},
		},
		{
			visible: permissions.includes("askQuestion"),
			item: {
				key: "questions",
				label: "質問",
				href: `/t/${tenantSlug}/questions`,
			},
		},
		{
			visible: anyOf(REFERENCE_DOCUMENT_READ_PERMISSIONS),
			item: {
				key: "referenceDocuments",
				label: "資料",
				href: `/t/${tenantSlug}/reference-documents`,
			},
		},
		{
			visible: anyOf(SETTINGS_PERMISSIONS) || settingsTabs.length > 0,
			item: { key: "settings", label: "設定", href: settingsHref },
		},
		{
			visible: isSuperAdmin,
			item: { key: "tenants", label: "テナント管理", href: "/admin/tenants" },
		},
	];
	return items.filter(({ visible }) => visible).map(({ item }) => item);
}
