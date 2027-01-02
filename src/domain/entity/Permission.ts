export type Permission = { key: PermissionKey; label: string };

export const PERMISSION_KEYS = [
	"recordConsultation",
	"reviewConsultation",
	"askQuestion",
	"manageReferenceDocuments",
	"manageUsersAndOrganizations",
	"manageTenantSettings",
	"manageContract",
	"exportTenantData",
	"manageIdentityProvider",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
	recordConsultation: "相談の記録",
	reviewConsultation: "記録の確認",
	askQuestion: "記録への質問",
	manageReferenceDocuments: "資料の管理",
	manageUsersAndOrganizations: "利用者と組織の管理",
	manageTenantSettings: "テナントの設定",
	manageContract: "契約と支払いを管理する",
	exportTenantData: "テナントのデータをエクスポートする",
	manageIdentityProvider: "SSO を設定する",
};

export const PAID_SIGN_UP_PERMISSION_KEYS: ReadonlyArray<PermissionKey> = [
	"manageContract",
	"exportTenantData",
	"manageIdentityProvider",
];

export const availablePermissionKeys = (
	paidSignUpEnabled: boolean,
): ReadonlyArray<PermissionKey> =>
	paidSignUpEnabled
		? PERMISSION_KEYS
		: PERMISSION_KEYS.filter(
				(key) => !PAID_SIGN_UP_PERMISSION_KEYS.includes(key),
			);
