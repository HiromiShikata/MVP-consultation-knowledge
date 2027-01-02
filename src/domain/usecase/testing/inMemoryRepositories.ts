import type { Invitation } from "../../entity/Invitation";
import type { Organization } from "../../entity/Organization";
import type { Role } from "../../entity/Role";
import type { Session } from "../../entity/Session";
import type { Tenant } from "../../entity/Tenant";
import type { TenantUsage } from "../../entity/TenantUsage";
import type { User } from "../../entity/User";
import type { UserRoleGrant } from "../../entity/UserRoleGrant";
import type {
	InvitationRepository,
	OrganizationRepository,
	RoleRepository,
	SessionRepository,
	TenantRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "../adapter-interface/repository";

export class InMemoryUserRepository implements UserRepository {
	readonly rows = new Map<string, User>();
	constructor(users: User[] = []) {
		for (const user of users) this.rows.set(user.id, user);
	}
	async findByTenantAndEmail(tenantId: string, email: string) {
		return (
			[...this.rows.values()].find(
				(user) => user.tenantId === tenantId && user.email === email,
			) ?? null
		);
	}
	async findAllByEmail(email: string) {
		return [...this.rows.values()].filter((user) => user.email === email);
	}
	async findById(userId: string) {
		return this.rows.get(userId) ?? null;
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter((user) => user.tenantId === tenantId);
	}
	async save(user: User) {
		this.rows.set(user.id, user);
	}
	async recordLastLogin(userId: string, lastLoginAtIso: string) {
		const user = this.rows.get(userId);
		if (user) this.rows.set(userId, { ...user, lastLoginAtIso });
	}
}

export class InMemorySessionRepository implements SessionRepository {
	private static readonly sharedRows = new Map<string, Session>();
	readonly rows = InMemorySessionRepository.sharedRows;
	async save(session: Session) {
		this.rows.set(session.tokenHash, session);
	}
	async findByTokenHash(tokenHash: string) {
		return this.rows.get(tokenHash) ?? null;
	}
	async deleteByTokenHash(tokenHash: string) {
		this.rows.delete(tokenHash);
	}
	async deleteOtherByUserId(userId: string, tokenHash: string) {
		for (const [key, session] of this.rows)
			if (session.userId === userId && key !== tokenHash) this.rows.delete(key);
	}
	async deleteAllByUserId(userId: string) {
		for (const [key, session] of this.rows)
			if (session.userId === userId) this.rows.delete(key);
	}
}

export class InMemoryInvitationRepository implements InvitationRepository {
	readonly rows = new Map<string, Invitation>();
	constructor(invitations: Invitation[] = []) {
		for (const invitation of invitations)
			this.rows.set(invitation.tokenHash, invitation);
	}
	async save(invitation: Invitation) {
		this.rows.set(invitation.tokenHash, invitation);
	}
	async findByTokenHash(tokenHash: string) {
		return this.rows.get(tokenHash) ?? null;
	}
	async listByTenantAndEmail(tenantId: string, email: string) {
		return [...this.rows.values()].filter(
			(invitation) =>
				invitation.tenantId === tenantId && invitation.email === email,
		);
	}
	async claimAcceptance(tokenHash: string, acceptedAtIso: string) {
		const row = this.rows.get(tokenHash);
		if (!row || row.acceptedAtIso !== null) return false;
		row.acceptedAtIso = acceptedAtIso;
		return true;
	}
	async releaseAcceptance(tokenHash: string) {
		const row = this.rows.get(tokenHash);
		if (row) row.acceptedAtIso = null;
	}
}

export class InMemoryOrganizationRepository implements OrganizationRepository {
	readonly rows = new Map<string, Organization>();
	constructor(organizations: Organization[] = []) {
		for (const organization of organizations)
			this.rows.set(organization.id, organization);
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter(
			(organization) => organization.tenantId === tenantId,
		);
	}
	async replaceAllByTenant(tenantId: string, organizations: Organization[]) {
		for (const [id, organization] of this.rows)
			if (organization.tenantId === tenantId) this.rows.delete(id);
		for (const organization of organizations)
			this.rows.set(organization.id, organization);
	}
}

export class InMemoryRoleRepository implements RoleRepository {
	readonly rows = new Map<string, Role>();
	constructor(roles: Role[] = []) {
		for (const role of roles) this.rows.set(role.id, role);
	}
	async listByTenant(tenantId: string) {
		return [...this.rows.values()].filter((role) => role.tenantId === tenantId);
	}
	async findById(roleId: string) {
		return this.rows.get(roleId) ?? null;
	}
	async save(role: Role) {
		this.rows.set(role.id, role);
	}
	async delete(roleId: string) {
		this.rows.delete(roleId);
	}
}

export class InMemoryUserRoleGrantRepository
	implements UserRoleGrantRepository
{
	readonly rows: UserRoleGrant[];
	constructor(grants: UserRoleGrant[] = []) {
		this.rows = [...grants];
	}
	async listByUser(userId: string) {
		return this.rows.filter((grant) => grant.userId === userId);
	}
	async replaceByUser(userId: string, grants: UserRoleGrant[]) {
		for (let index = this.rows.length - 1; index >= 0; index -= 1)
			if (this.rows[index].userId === userId) this.rows.splice(index, 1);
		this.rows.push(...grants);
	}
	async deleteByRole(roleId: string) {
		for (let index = this.rows.length - 1; index >= 0; index -= 1)
			if (this.rows[index].roleId === roleId) this.rows.splice(index, 1);
	}
}

export class InMemoryTenantRepository implements TenantRepository {
	readonly rows = new Map<string, Tenant>();
	constructor(
		tenants: Tenant[] = [],
		private readonly usage: TenantUsage = {
			createdAtIso: "2027-01-04T00:00:00.000Z",
			organizationCount: 5,
			userCount: 8,
			consultationCount: 12,
		},
	) {
		for (const tenant of tenants) this.rows.set(tenant.id, tenant);
	}
	async list() {
		return [...this.rows.values()];
	}
	async findBySlug(slug: string) {
		return (
			[...this.rows.values()].find((tenant) => tenant.slug === slug) ?? null
		);
	}
	async findUsageBySlug(slug: string) {
		return (await this.findBySlug(slug)) === null ? null : this.usage;
	}
	async save(tenant: Tenant) {
		this.rows.set(tenant.id, tenant);
	}
}

export class FixedClock {
	constructor(private readonly value: string) {}
	nowIso() {
		return this.value;
	}
}

export const byToken = (token: string) => async (value: string) =>
	`hash:${value}` === token ? token : `hash:${value}`;
