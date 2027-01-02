import type {
	TenantMonthlyUsage,
	TenantMonthlyUsageIncrement,
	UtcMonth,
} from "../../../domain/entity/TenantMonthlyUsage";
import type {
	TenantMonthlyUsageAddResult,
	TenantMonthlyUsageRepository,
	TenantMonthlyUsageSubtraction,
	TenantRecordingSecondsOnceIncrement,
} from "../../../domain/usecase/adapter-interface/repository/TenantMonthlyUsageRepository";
import type { D1BatchDatabase } from "./D1ConsultationReviewRepository";

type Row = {
	tenant_id: string;
	utc_month: UtcMonth;
	recording_seconds: number;
	question_count: number;
};

const toUsage = (row: Row): TenantMonthlyUsage => ({
	tenantId: row.tenant_id,
	utcMonth: row.utc_month,
	recordingSeconds: row.recording_seconds,
	questionCount: row.question_count,
});

const ADD_WITHIN_LIMIT_SQL = `INSERT INTO tenant_monthly_usages (tenant_id, utc_month, recording_seconds, question_count)
SELECT ?, ?, ?, ? WHERE ? >= 0 AND ? >= 0 AND ? <= ? AND ? <= ?
ON CONFLICT (tenant_id, utc_month) DO UPDATE SET
	recording_seconds = tenant_monthly_usages.recording_seconds + excluded.recording_seconds,
	question_count = tenant_monthly_usages.question_count + excluded.question_count
WHERE tenant_monthly_usages.recording_seconds + excluded.recording_seconds <= ?
	AND tenant_monthly_usages.question_count + excluded.question_count <= ?
RETURNING tenant_id, utc_month, recording_seconds, question_count`;

const SUBTRACT_WITH_FLOOR_SQL = `UPDATE tenant_monthly_usages SET
	recording_seconds = MAX(0, recording_seconds - ?),
	question_count = MAX(0, question_count - ?)
WHERE tenant_id = ? AND utc_month = ?`;

const ADD_RECORDING_SECONDS_ONCE_SQL = `INSERT INTO tenant_monthly_usages (tenant_id, utc_month, recording_seconds, question_count)
SELECT ?, ?, ?, 0 WHERE EXISTS (SELECT 1 FROM consultation_recordings WHERE id = ? AND usage_counted_at IS NULL)
ON CONFLICT (tenant_id, utc_month) DO UPDATE SET
	recording_seconds = tenant_monthly_usages.recording_seconds + excluded.recording_seconds`;

const MARK_RECORDING_COUNTED_SQL = `UPDATE consultation_recordings SET usage_counted_at = ? WHERE id = ? AND usage_counted_at IS NULL`;

export class D1TenantMonthlyUsageRepository
	implements TenantMonthlyUsageRepository
{
	constructor(private readonly db: D1BatchDatabase) {}

	async findByTenantAndMonth(
		tenantId: string,
		utcMonth: UtcMonth,
	): Promise<TenantMonthlyUsage | null> {
		const row = await this.db
			.prepare(
				"SELECT tenant_id, utc_month, recording_seconds, question_count FROM tenant_monthly_usages WHERE tenant_id = ? AND utc_month = ?",
			)
			.bind(tenantId, utcMonth)
			.first<Row>();
		return row ? toUsage(row) : null;
	}

	async addWithinLimit(
		increment: TenantMonthlyUsageIncrement,
	): Promise<TenantMonthlyUsageAddResult> {
		const { recordingSecondsDelta: r, questionCountDelta: q } = increment;
		const { recordingSeconds: rLimit, questionCount: qLimit } = increment.limit;
		const row = await this.db
			.prepare(ADD_WITHIN_LIMIT_SQL)
			.bind(
				increment.tenantId,
				increment.utcMonth,
				r,
				q,
				r,
				q,
				r,
				rLimit,
				q,
				qLimit,
				rLimit,
				qLimit,
			)
			.first<Row>();
		return row
			? { outcome: "added", usage: toUsage(row) }
			: { outcome: "limitExceeded" };
	}

	async subtractWithFloor(
		subtraction: TenantMonthlyUsageSubtraction,
	): Promise<void> {
		await this.db
			.prepare(SUBTRACT_WITH_FLOOR_SQL)
			.bind(
				subtraction.recordingSecondsDelta,
				subtraction.questionCountDelta,
				subtraction.tenantId,
				subtraction.utcMonth,
			)
			.run();
	}

	async addRecordingSecondsOnce(
		increment: TenantRecordingSecondsOnceIncrement,
	): Promise<void> {
		await this.db.batch([
			this.db
				.prepare(ADD_RECORDING_SECONDS_ONCE_SQL)
				.bind(
					increment.tenantId,
					increment.utcMonth,
					increment.recordingSeconds,
					increment.recordingId,
				),
			this.db
				.prepare(MARK_RECORDING_COUNTED_SQL)
				.bind(increment.countedAtIso, increment.recordingId),
		]);
	}
}
