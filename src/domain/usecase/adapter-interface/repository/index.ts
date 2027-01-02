import type { Invitation } from "../../../entity/Invitation";
import type { Organization } from "../../../entity/Organization";
import type { Role } from "../../../entity/Role";
import type { Session } from "../../../entity/Session";
import type { Tenant } from "../../../entity/Tenant";
import type { TenantUsage } from "../../../entity/TenantUsage";
import type { User } from "../../../entity/User";
import type { UserRoleGrant } from "../../../entity/UserRoleGrant";
export interface UserRepository {
	findByTenantAndEmail(tenantId: string, email: string): Promise<User | null>;
	findAllByEmail(email: string): Promise<User[]>;
	findById(userId: string): Promise<User | null>;
	listByTenant(tenantId: string): Promise<User[]>;
	save(user: User): Promise<void>;
	recordLastLogin(userId: string, lastLoginAtIso: string): Promise<void>;
}
export interface SessionRepository {
	save(session: Session): Promise<void>;
	findByTokenHash(tokenHash: string): Promise<Session | null>;
	deleteByTokenHash(tokenHash: string): Promise<void>;
	deleteOtherByUserId(userId: string, tokenHash: string): Promise<void>;
}
export interface InvitationRepository {
	save(invitation: Invitation): Promise<void>;
	findByTokenHash(tokenHash: string): Promise<Invitation | null>;
	listByTenantAndEmail(tenantId: string, email: string): Promise<Invitation[]>;
	/**
	 * Atomically marks the invitation accepted when it has not been accepted yet.
	 * Returns true only for the single caller whose claim succeeded.
	 */
	claimAcceptance(tokenHash: string, acceptedAtIso: string): Promise<boolean>;
	/**
	 * Clears a claim made by claimAcceptance, so the invitation can be accepted again.
	 */
	releaseAcceptance(tokenHash: string): Promise<void>;
}
export interface OrganizationRepository {
	listByTenant(tenantId: string): Promise<Organization[]>;
	replaceAllByTenant(
		tenantId: string,
		organizations: Organization[],
	): Promise<void>;
}
export interface RoleRepository {
	listByTenant(tenantId: string): Promise<Role[]>;
	findById(roleId: string): Promise<Role | null>;
	save(role: Role): Promise<void>;
	delete(roleId: string): Promise<void>;
}
export interface UserRoleGrantRepository {
	listByUser(userId: string): Promise<UserRoleGrant[]>;
	replaceByUser(userId: string, grants: UserRoleGrant[]): Promise<void>;
	deleteByRole?(roleId: string): Promise<void>;
}
export interface TenantRepository {
	list(): Promise<Tenant[]>;
	findById?(tenantId: string): Promise<Tenant | null>;
	findBySlug(slug: string): Promise<Tenant | null>;
	findUsageBySlug(slug: string): Promise<TenantUsage | null>;
	save(tenant: Tenant): Promise<void>;
}
export interface Clock {
	nowIso(): string;
}
