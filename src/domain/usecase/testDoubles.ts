import type { Clock } from "./adapter-interface/repository";
import type { TenantAuditLog } from "../entity/TenantAuditLog";
import type {
	TenantAuditLogQuery,
	TenantAuditLogRepository,
} from "./adapter-interface/repository/TenantAuditLogRepository";

export class FixedClock implements Clock {
	constructor(private current: string) {}
	nowIso() {
		return this.current;
	}
	set(nowIso: string) {
		this.current = nowIso;
	}
}

export class InMemoryTenantAuditLogRepository
	implements TenantAuditLogRepository
{
	readonly logs: TenantAuditLog[] = [];
	async append(log: TenantAuditLog) {
		this.logs.push(log);
	}
	async list(query: TenantAuditLogQuery) {
		const ordered = this.logs
			.filter((log) => log.tenantId === query.tenantId)
			.filter((log) => query.userId === null || log.userId === query.userId)
			.filter(
				(log) => query.fromIso === null || log.occurredAtIso >= query.fromIso,
			)
			.filter((log) => query.toIso === null || log.occurredAtIso <= query.toIso)
			.sort((a, b) =>
				a.occurredAtIso === b.occurredAtIso
					? b.id.localeCompare(a.id)
					: b.occurredAtIso.localeCompare(a.occurredAtIso),
			);
		const cursor = query.afterId
			? ordered.findIndex((log) => log.id === query.afterId)
			: -1;
		const remaining =
			cursor === -1 && query.afterId ? [] : ordered.slice(cursor + 1);
		return remaining.slice(0, query.limit);
	}
}
