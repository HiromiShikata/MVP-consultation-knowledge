import type { Invitation } from "../../../domain/entity/Invitation";
import type { InvitationRepository } from "../../../domain/usecase/adapter-interface/repository";

type Database = {
	prepare(query: string): {
		bind(...values: (string | null)[]): {
			run(): Promise<unknown>;
			first<T>(): Promise<T | null>;
			all<T>(): Promise<{ results: T[] }>;
		};
	};
};

type InvitationRow = {
	token_hash: string;
	tenant_id: string;
	email: string;
	role_ids_json: string;
	expires_at_iso: string;
	accepted_at_iso: string | null;
	revoked_at_iso: string | null;
};

const mapInvitation = (row: InvitationRow): Invitation => ({
	tokenHash: row.token_hash,
	tenantId: row.tenant_id,
	email: row.email,
	roleIds: JSON.parse(row.role_ids_json) as string[],
	expiresAtIso: row.expires_at_iso,
	acceptedAtIso: row.accepted_at_iso ?? null,
	revokedAtIso: row.revoked_at_iso ?? null,
});

const invitationSelect =
	"SELECT token_hash,tenant_id,email,role_ids_json,expires_at_iso,accepted_at_iso,revoked_at_iso FROM invitations";

export class D1InvitationRepository implements InvitationRepository {
	constructor(private readonly database: Database) {}

	async save(invitation: Invitation) {
		const nowIso = new Date().toISOString();
		await this.database
			.prepare(
				"INSERT INTO invitations (id,tenant_id,email,token_hash,role_ids_json,expires_at_iso,accepted_at_iso,revoked_at_iso,created_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET accepted_at_iso=excluded.accepted_at_iso, revoked_at_iso=excluded.revoked_at_iso",
			)
			.bind(
				crypto.randomUUID(),
				invitation.tenantId,
				invitation.email,
				invitation.tokenHash,
				JSON.stringify(invitation.roleIds),
				invitation.expiresAtIso,
				invitation.acceptedAtIso,
				invitation.revokedAtIso ?? null,
				nowIso,
			)
			.run();
	}

	async claimAcceptance(hash: string, acceptedAtIso: string) {
		const claimed = await this.database
			.prepare(
				"UPDATE invitations SET accepted_at_iso = ? WHERE token_hash = ? AND accepted_at_iso IS NULL RETURNING token_hash",
			)
			.bind(acceptedAtIso, hash)
			.first<{ token_hash: string }>();
		return claimed !== null;
	}

	async releaseAcceptance(hash: string) {
		await this.database
			.prepare(
				"UPDATE invitations SET accepted_at_iso = NULL WHERE token_hash = ?",
			)
			.bind(hash)
			.run();
	}

	async findByTokenHash(hash: string) {
		const first = await this.database
			.prepare(`${invitationSelect} WHERE token_hash = ?`)
			.bind(hash)
			.first<InvitationRow>();
		if (!first) return null;

		const row = await this.database
			.prepare(`${invitationSelect} WHERE token_hash = ? AND tenant_id = ?`)
			.bind(hash, first.tenant_id)
			.first<InvitationRow>();
		return row ? mapInvitation(row) : null;
	}

	async listByTenantAndEmail(tenantId: string, email: string) {
		const result = await this.database
			.prepare(`${invitationSelect} WHERE tenant_id = ? AND email = ?`)
			.bind(tenantId, email)
			.all<InvitationRow>();
		return result.results.map(mapInvitation);
	}
}
