import type {
	InvitationRepository,
	Clock,
} from "./adapter-interface/repository";

export async function UserInvitationRevoke(
	deps: { invitations: InvitationRepository; clock: Clock },
	input: { tenantId: string; email: string },
) {
	const invitations = await deps.invitations.listByTenantAndEmail(
		input.tenantId,
		input.email,
	);
	const revokedAtIso = deps.clock.nowIso();
	let revokedCount = 0;
	for (const invitation of invitations) {
		if (invitation.acceptedAtIso || invitation.revokedAtIso) continue;
		invitation.revokedAtIso = revokedAtIso;
		await deps.invitations.save(invitation);
		revokedCount += 1;
	}
	return { ok: true as const, revokedCount };
}
