export const TENANT_AUDIT_TARGET_TYPES = [
	"user",
	"role",
	"organization",
	"invitation",
	"tenant",
	"session",
	"contract",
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
	"contractStart",
	"contractCancel",
	"contractWithdraw",
	"contractEnd",
	"contractPaymentFailed",
] as const;
export type TenantAuditAction = (typeof TENANT_AUDIT_ACTIONS)[number];
export type TenantAuditLog = {
	id: string;
	tenantId: string;
	userId: string;
	action: TenantAuditAction;
	targetType: TenantAuditTargetType;
	targetId: string | null;
	occurredAtIso: string;
	clientIp: string | null;
};
