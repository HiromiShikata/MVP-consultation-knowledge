export const TENANT_AUDIT_TARGET_TYPES = [
	"user",
	"role",
	"organization",
	"invitation",
	"tenant",
	"session",
	"contract",
	"payment",
	"export",
	"identityProvider",
	"twoFactor",
] as const;
export type TenantAuditTargetType = (typeof TENANT_AUDIT_TARGET_TYPES)[number];
export const TENANT_AUDIT_ACTIONS = [
	"login",
	"logout",
	"profileUpdate",
	"userCreate",
	"userImport",
	"userUpdate",
	"userStatusUpdate",
	"userGrantsUpdate",
	"organizationCreate",
	"organizationUpdate",
	"organizationImport",
	"roleCreate",
	"roleUpdate",
	"roleDelete",
	"invitationCreate",
	"invitationAccept",
	"tenantSettingsUpdate",
	"tenantStatusUpdate",
	"signUp",
	"termsAgree",
	"contractSubscribe",
	"contractCancelRequest",
	"contractCancelResume",
	"contractEnd",
	"paymentSucceeded",
	"paymentFailed",
	"dataExportRequest",
	"dataExportDownload",
	"identityProviderUpdate",
	"signIn",
	"twoFactorEnable",
	"twoFactorDisable",
	"passwordReset",
	"backupCodeUse",
	"tenantDataPurge",
] as const;
export type TenantAuditAction = (typeof TENANT_AUDIT_ACTIONS)[number];
export type TenantAuditLog = {
	id: string;
	tenantId: string;
	/** null when no person operated the change, such as a payment notice or a scheduled job */
	userId: string | null;
	action: TenantAuditAction;
	targetType: TenantAuditTargetType;
	targetId: string | null;
	occurredAtIso: string;
	clientIp: string | null;
};
