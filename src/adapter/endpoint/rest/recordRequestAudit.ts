import type {
	TenantAuditAction,
	TenantAuditTargetType,
} from "../../../domain/entity/TenantAuditLog";
import { TenantAuditLogRecord } from "../../../domain/usecase/TenantAuditLogRecord";
import type { KnowledgeDeps } from "./restTypes";

type AuditMutation = {
	action: TenantAuditAction;
	targetType: TenantAuditTargetType;
	targetId: string | null;
};

type AuditActor = {
	user: { id: string };
	tenant: { id: string };
};

export async function recordRequestAudit(
	deps: KnowledgeDeps,
	input: {
		mutation: AuditMutation | null;
		actor: AuditActor | null;
		path: string;
		targetId: string | null;
		clientIp: string | null;
	},
) {
	const auditDeps = {
		auditLogs: deps.auditLogs,
		clock: deps.clock,
		newId: deps.newSessionToken,
	};
	if (input.path === "/api/invitations/accept" && input.targetId !== null) {
		const invitedUser = await deps.users.findById(input.targetId);
		if (invitedUser)
			await TenantAuditLogRecord(auditDeps, {
				tenantId: invitedUser.tenantId,
				userId: invitedUser.id,
				action: "invitationAccept",
				targetType: "user",
				targetId: invitedUser.id,
				clientIp: input.clientIp,
			});
	} else if (input.mutation && input.actor) {
		await TenantAuditLogRecord(auditDeps, {
			tenantId: input.actor.tenant.id,
			userId: input.actor.user.id,
			action: input.mutation.action,
			targetType: input.mutation.targetType,
			targetId: input.targetId,
			clientIp: input.clientIp,
		});
		if (input.path === "/api/users" && input.targetId !== null)
			await TenantAuditLogRecord(auditDeps, {
				tenantId: input.actor.tenant.id,
				userId: input.actor.user.id,
				action: "invitationCreate",
				targetType: "user",
				targetId: input.targetId,
				clientIp: input.clientIp,
			});
	}
}
