import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { LoginRateLimits } from "./loginRateLimit";
import type {
	Clock,
	InvitationRepository,
	OrganizationRepository,
	RoleRepository,
	SessionRepository,
	TenantRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { TenantAuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import type { User } from "../../../domain/entity/User";
import type { ConsultationAi } from "../../../domain/usecase/consultationPorts";
import type { ReferenceDocumentRepository } from "../../../domain/usecase/referenceDocumentPorts";

export type KnowledgeDeps = {
	users: UserRepository;
	sessions: SessionRepository;
	invitations: InvitationRepository;
	organizations: OrganizationRepository;
	roles: RoleRepository;
	grants: UserRoleGrantRepository;
	tenants: TenantRepository;
	auditLogs: TenantAuditLogRepository;
	referenceDocuments: ReferenceDocumentRepository;
	ai: ConsultationAi;
	clock: Clock;
	newSessionToken: () => string;
	newInvitationToken: () => string;
	hashToken: (value: string) => Promise<string>;
	hashPassword: (value: string) => Promise<string>;
	verifyPassword: (value: string, hashed: string) => Promise<boolean>;
	loginRateLimits: LoginRateLimits;
};

export type ErrorCode = string;

export const ERROR_STATUS: Record<string, ContentfulStatusCode> = {
	permissionDenied: 403,
	forbidden: 403,
	invalidReference: 422,
	emailTaken: 409,
	lastOwner: 409,
	invalidStatus: 422,
	invalidUserProfile: 422,
	invalidRetentionDays: 422,
	invalidMinimumExperienceYears: 422,
	nameTaken: 409,
	fixedRole: 403,
	ownTenant: 409,
	notFound: 404,
	conflict: 409,
	invalidCredentials: 401,
	unauthenticated: 401,
	userSuspended: 403,
	tenantStopped: 403,
	originForbidden: 403,
	fixedRoleCannotDelete: 409,
	fixedRoleCannotChange: 409,
	unknownPermission: 400,
	passwordTooShort: 422,
	invitationExpired: 410,
	invitationAlreadyAccepted: 409,
	invitationNotFound: 404,
	invalidEmail: 422,
	emailAlreadyRegistered: 409,
	tooManyLoginAttempts: 429,
	loginClientAddressUnavailable: 503,
	loginRateLimitUnavailable: 503,
};

export type PublicUser = Pick<
	User,
	"id" | "tenantId" | "name" | "email" | "organizationId" | "status"
>;
