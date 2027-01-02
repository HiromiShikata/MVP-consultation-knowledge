import { hashPassword } from "../entity/UserPassword";
import type {
	Clock,
	InvitationRepository,
	UserRepository,
} from "./adapter-interface/repository";
import { hashToken as defaultHashToken } from "./tokenHash";
export async function UserInvitationAccept(
	deps: {
		invitations: InvitationRepository;
		users: UserRepository;
		hashToken?: (value: string) => Promise<string>;
		clock: Clock;
		hashPassword?: (value: string) => Promise<string>;
	},
	input: { invitationToken: string; password: string },
) {
	const invitation = await deps.invitations.findByTokenHash(
		await (deps.hashToken ?? defaultHashToken)(input.invitationToken),
	);
	if (!invitation)
		return { ok: false as const, reason: "invitationNotFound" as const };
	if (invitation.revokedAtIso)
		return { ok: false as const, reason: "invitationRevoked" as const };
	if (invitation.expiresAtIso < deps.clock.nowIso())
		return { ok: false as const, reason: "invitationExpired" as const };
	if (invitation.acceptedAtIso)
		return { ok: false as const, reason: "invitationAlreadyAccepted" as const };
	if (input.password.length < 8)
		return { ok: false as const, reason: "passwordTooShort" as const };
	const user = await deps.users.findByTenantAndEmail(
		invitation.tenantId,
		invitation.email,
	);
	if (!user) return { ok: false as const, reason: "userNotFound" as const };
	if (user.passwordHash !== null)
		return { ok: false as const, reason: "userAlreadyHasPassword" as const };
	const claimed = await deps.invitations.claimAcceptance(
		invitation.tokenHash,
		deps.clock.nowIso(),
	);
	if (!claimed)
		return { ok: false as const, reason: "invitationAlreadyAccepted" as const };
	try {
		const passwordHash = await (deps.hashPassword ?? hashPassword)(
			input.password,
		);
		await deps.users.save({ ...user, passwordHash });
	} catch (error) {
		await deps.invitations.releaseAcceptance(invitation.tokenHash);
		throw error;
	}
	return { ok: true as const, userId: user.id };
}
