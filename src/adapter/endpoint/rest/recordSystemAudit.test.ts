import { describe, expect, it } from "vitest";
import {
	FixedClock,
	InMemoryTenantAuditLogRepository,
} from "../../../domain/usecase/testDoubles";
import type { KnowledgeDeps } from "./restTypes";
import { recordSystemAudit } from "./recordRequestAudit";

describe("recordSystemAudit", () => {
	it("records a payment notice without an acting user", async () => {
		const auditLogs = new InMemoryTenantAuditLogRepository();
		const deps = {
			auditLogs,
			clock: new FixedClock("2027-02-01T00:00:00.000Z"),
			newSessionToken: () => "log-1",
		} as unknown as KnowledgeDeps;
		await recordSystemAudit(deps, {
			tenantId: "tenant-a",
			action: "paymentFailed",
			targetType: "payment",
			targetId: "in_1",
		});
		expect(auditLogs.logs).toEqual([
			{
				id: "log-1",
				tenantId: "tenant-a",
				userId: null,
				action: "paymentFailed",
				targetType: "payment",
				targetId: "in_1",
				occurredAtIso: "2027-02-01T00:00:00.000Z",
				clientIp: null,
			},
		]);
	});
});
