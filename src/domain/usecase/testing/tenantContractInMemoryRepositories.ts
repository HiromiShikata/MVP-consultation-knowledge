import type { TenantCheckoutSession } from "../../entity/TenantCheckoutSession";
import type { TenantContract } from "../../entity/TenantContract";
import type { TenantPayment } from "../../entity/TenantPayment";
import type { TenantStripeEventRecord } from "../../entity/TenantStripeEvent";
import type {
	TenantMonthlyUsage,
	TenantMonthlyUsageIncrement,
	UtcMonth,
} from "../../entity/TenantMonthlyUsage";
import type { TenantCheckoutSessionRepository } from "../adapter-interface/repository/TenantCheckoutSessionRepository";
import type { TenantContractRepository } from "../adapter-interface/repository/TenantContractRepository";
import type { TenantPaymentRepository } from "../adapter-interface/repository/TenantPaymentRepository";
import type { TenantStripeEventRepository } from "../adapter-interface/repository/TenantStripeEventRepository";
import type {
	TenantMonthlyUsageAddResult,
	TenantMonthlyUsageRepository,
	TenantMonthlyUsageSubtraction,
	TenantRecordingSecondsOnceIncrement,
} from "../adapter-interface/repository/TenantMonthlyUsageRepository";

export class InMemoryTenantContractRepository
	implements TenantContractRepository
{
	readonly rows = new Map<string, TenantContract>();
	constructor(contracts: TenantContract[] = []) {
		for (const contract of contracts)
			this.rows.set(contract.tenantId, contract);
	}
	async findByTenantId(tenantId: string) {
		return this.rows.get(tenantId) ?? null;
	}
	async listTenantIdsDueForDeletion(nowIso: string) {
		return [...this.rows.values()]
			.filter(
				(contract) =>
					contract.status === "ended" &&
					contract.deletionScheduledAtIso !== null &&
					contract.deletionScheduledAtIso <= nowIso,
			)
			.map((contract) => contract.tenantId)
			.sort();
	}
	async save(contract: TenantContract) {
		this.rows.set(contract.tenantId, contract);
	}
	async saveIfLastStripeEventIs(
		contract: TenantContract,
		expectedLastStripeEventAtIso: string | null,
	) {
		const current = this.rows.get(contract.tenantId);
		if (
			current === undefined ||
			current.lastStripeEventAtIso !== expectedLastStripeEventAtIso ||
			(current.revision ?? 0) !== (contract.revision ?? 0)
		)
			return false;
		this.rows.set(contract.tenantId, {
			...contract,
			revision: (current.revision ?? 0) + 1,
		});
		return true;
	}
}

export class InMemoryTenantCheckoutSessionRepository
	implements TenantCheckoutSessionRepository
{
	readonly rows = new Map<string, TenantCheckoutSession>();
	async findByTenantId(tenantId: string) {
		return this.rows.get(tenantId) ?? null;
	}
	async reserve(input: {
		tenantId: string;
		expected: { attemptId: string; stripeSessionId: string | null } | null;
		next: { planId: string; attemptId: string; startedAtIso: string };
	}) {
		const current = this.rows.get(input.tenantId);
		if (input.expected === null) {
			if (current !== undefined) return false;
		} else if (
			current?.attemptId !== input.expected.attemptId ||
			current.stripeSessionId !== input.expected.stripeSessionId
		)
			return false;
		this.rows.set(input.tenantId, {
			tenantId: input.tenantId,
			planId: input.next.planId,
			attemptId: input.next.attemptId,
			stripeSessionId: null,
			startedAtIso: input.next.startedAtIso,
		});
		return true;
	}
	async settleStripeSession(input: {
		tenantId: string;
		stripeSessionId: string;
	}) {
		const current = this.rows.get(input.tenantId);
		if (current?.stripeSessionId !== input.stripeSessionId) return false;
		this.rows.delete(input.tenantId);
		return true;
	}
	async attachStripeSession(input: {
		tenantId: string;
		attemptId: string;
		stripeSessionId: string;
	}) {
		const current = this.rows.get(input.tenantId);
		if (current === undefined || current.attemptId !== input.attemptId)
			return false;
		this.rows.set(input.tenantId, {
			...current,
			stripeSessionId: input.stripeSessionId,
		});
		return true;
	}
}

export class InMemoryTenantPaymentRepository
	implements TenantPaymentRepository
{
	readonly rows: TenantPayment[] = [];
	async save(payment: TenantPayment) {
		const exists = this.rows.some(
			(row) =>
				row.stripeInvoiceId === payment.stripeInvoiceId &&
				row.result === payment.result,
		);
		if (!exists) this.rows.push(payment);
	}
	async listByTenant(tenantId: string) {
		return this.rows.filter((row) => row.tenantId === tenantId);
	}
}

export class InMemoryTenantMonthlyUsageRepository
	implements TenantMonthlyUsageRepository
{
	readonly rows: TenantMonthlyUsage[] = [];
	async findByTenantAndMonth(tenantId: string, utcMonth: UtcMonth) {
		return (
			this.rows.find(
				(row) => row.tenantId === tenantId && row.utcMonth === utcMonth,
			) ?? null
		);
	}
	async addWithinLimit(
		increment: TenantMonthlyUsageIncrement,
	): Promise<TenantMonthlyUsageAddResult> {
		const current = (await this.findByTenantAndMonth(
			increment.tenantId,
			increment.utcMonth,
		)) ?? {
			tenantId: increment.tenantId,
			utcMonth: increment.utcMonth,
			recordingSeconds: 0,
			questionCount: 0,
		};
		const next = {
			...current,
			recordingSeconds:
				current.recordingSeconds + increment.recordingSecondsDelta,
			questionCount: current.questionCount + increment.questionCountDelta,
		};
		if (
			next.recordingSeconds > increment.limit.recordingSeconds ||
			next.questionCount > increment.limit.questionCount
		)
			return { outcome: "limitExceeded" };
		const index = this.rows.findIndex(
			(row) =>
				row.tenantId === increment.tenantId &&
				row.utcMonth === increment.utcMonth,
		);
		if (index === -1) this.rows.push(next);
		else this.rows[index] = next;
		return { outcome: "added", usage: next };
	}
	readonly countedRecordingIds = new Set<string>();
	async subtractWithFloor(subtraction: TenantMonthlyUsageSubtraction) {
		const index = this.rows.findIndex(
			(row) =>
				row.tenantId === subtraction.tenantId &&
				row.utcMonth === subtraction.utcMonth,
		);
		if (index === -1) return;
		const current = this.rows[index];
		this.rows[index] = {
			...current,
			recordingSeconds: Math.max(
				0,
				current.recordingSeconds - subtraction.recordingSecondsDelta,
			),
			questionCount: Math.max(
				0,
				current.questionCount - subtraction.questionCountDelta,
			),
		};
	}
	async addRecordingSecondsOnce(
		increment: TenantRecordingSecondsOnceIncrement,
	) {
		if (this.countedRecordingIds.has(increment.recordingId)) return;
		this.countedRecordingIds.add(increment.recordingId);
		const current = (this.rows.find(
			(row) =>
				row.tenantId === increment.tenantId &&
				row.utcMonth === increment.utcMonth,
		) ?? {
			tenantId: increment.tenantId,
			utcMonth: increment.utcMonth,
			recordingSeconds: 0,
			questionCount: 0,
		}) as TenantMonthlyUsage;
		const next = {
			...current,
			recordingSeconds: current.recordingSeconds + increment.recordingSeconds,
		};
		const index = this.rows.findIndex(
			(row) =>
				row.tenantId === increment.tenantId &&
				row.utcMonth === increment.utcMonth,
		);
		if (index === -1) this.rows.push(next);
		else this.rows[index] = next;
	}
}

export class InMemoryTenantStripeEventRepository
	implements TenantStripeEventRepository
{
	readonly rows = new Map<string, TenantStripeEventRecord>();
	async hasProcessed(eventId: string) {
		return this.rows.has(eventId);
	}
	async markProcessed(record: TenantStripeEventRecord) {
		if (this.rows.has(record.eventId)) return false;
		this.rows.set(record.eventId, record);
		return true;
	}
}
