import type { Organization } from "../../../domain/entity/Organization";
import type { Role } from "../../../domain/entity/Role";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import type { Invitation } from "../../../domain/entity/Invitation";
import {
	InMemoryInvitationRepository,
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemorySessionRepository,
	InMemoryTenantRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { InMemoryTenantAuditLogRepository } from "../../../domain/usecase/testDoubles";
import { InMemoryReferenceDocumentRepository } from "../../../domain/usecase/referenceDocumentTestDoubles";
import { FixtureConsultationAi } from "../../ai/FixtureConsultationAi";
import type { LoginRateLimits } from "./loginRateLimit";
import { createKnowledgeApp } from "./createKnowledgeApp";
import type { AppDeps } from "./createKnowledgeApp";

export const password = "example-password";

export const tenant: Tenant = {
	id: "tenant-sample-kintai",
	slug: "sample-kintai",
	companyName: "勤怠サービス",
	industry: "事務",
	retentionDays: 1095,
	status: "active",
};

export const otherTenant: Tenant = {
	id: "tenant-other",
	slug: "other",
	companyName: "別会社",
	industry: null,
	retentionDays: 1095,
	status: "active",
};

export const root: Organization = {
	id: "organization-root",
	tenantId: tenant.id,
	name: "勤怠サービス",
	parentId: null,
};

export const care: Organization = {
	id: "organization-care",
	tenantId: tenant.id,
	name: "業務支援部",
	parentId: root.id,
};

export const ownerRole: Role = {
	id: "role-owner",
	tenantId: tenant.id,
	name: "Owner",
	fixed: "owner",
	permissions: [
		"recordConsultation",
		"reviewConsultation",
		"askQuestion",
		"manageReferenceDocuments",
		"manageUsersAndOrganizations",
		"manageTenantSettings",
	],
	viewScope: { kind: "wholeTenant" },
};

export const superAdminRole: Role = {
	id: "role-super-admin",
	tenantId: tenant.id,
	name: "SuperAdmin",
	fixed: "superAdmin",
	permissions: [],
	viewScope: { kind: "wholeTenant" },
};

export const ownerUser: User = {
	id: "user-owner",
	tenantId: tenant.id,
	name: "例 太郎",
	email: "owner@example.com",
	organizationId: root.id,
	status: "active",
	passwordHash: `password:${password}`,
	lastLoginAtIso: null,
};

export const staffUser: User = {
	id: "user-staff",
	tenantId: tenant.id,
	name: "例 花子",
	email: "staff@example.com",
	organizationId: care.id,
	status: "active",
	passwordHash: `password:${password}`,
	lastLoginAtIso: null,
};

export type TestAppOverrides = {
	users?: User[];
	tenants?: Tenant[];
	roles?: Role[];
	grants?: UserRoleGrant[];
	organizations?: Organization[];
	invitations?: Invitation[];
	auditLogs?: AppDeps["auditLogs"];
	loginRateLimits?: LoginRateLimits;
};

export function makeApp(overrides: TestAppOverrides = {}) {
	const dependencies = {
		users: new InMemoryUserRepository(
			overrides.users ?? [ownerUser, staffUser],
		),
		sessions: new InMemorySessionRepository(),
		invitations: new InMemoryInvitationRepository(overrides.invitations ?? []),
		organizations: new InMemoryOrganizationRepository(
			overrides.organizations ?? [root, care],
		),
		roles: new InMemoryRoleRepository(
			overrides.roles ?? [ownerRole, superAdminRole],
		),
		grants: new InMemoryUserRoleGrantRepository(
			overrides.grants ?? [{ userId: ownerUser.id, roleId: ownerRole.id }],
		),
		tenants: new InMemoryTenantRepository(
			overrides.tenants ?? [tenant, otherTenant],
		),
		auditLogs: overrides.auditLogs ?? new InMemoryTenantAuditLogRepository(),
		referenceDocuments: new InMemoryReferenceDocumentRepository(),
		consultation: {},
		consultationRepositories: {},
		ai: new FixtureConsultationAi(),
		loginRateLimits: overrides.loginRateLimits ?? {
			disabledForLocalDevelopment: true,
		},
		clock: { nowIso: () => "2026-12-28T00:00:00.000Z" },
		newSessionToken: () => "session-token",
		newInvitationToken: () => "invitation-token",
		hashToken: async (value: string) => `hash:${value}`,
		hashPassword: async (value: string) => `password:${value}`,
		verifyPassword: async (value: string, hashed: string) =>
			hashed === `password:${value}`,
	} as unknown as AppDeps;
	return createKnowledgeApp(dependencies);
}
