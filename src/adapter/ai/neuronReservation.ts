import type { D1RepositoryDatabase } from "../repository/d1/D1RepositoryDatabase";
import { DAILY_NEURON_LIMIT, startOfUtcDayIso } from "./workersAiNeuronBudget";

export function parseDailyNeuronLimit(value: string | undefined): number {
	if (value === undefined) return DAILY_NEURON_LIMIT;
	if (value.trim() === "") return 0;
	const limit = Number(value);
	return Number.isFinite(limit) && limit >= 0 && limit <= DAILY_NEURON_LIMIT
		? limit
		: 0;
}

export async function reserveNeuronBudget(
	database: D1RepositoryDatabase,
	neurons: number,
	nowIso: string,
	options?: { limit: number; accountNeurons?: number },
): Promise<boolean> {
	if (!Number.isFinite(neurons) || neurons <= 0) return false;
	const limit = options?.limit ?? DAILY_NEURON_LIMIT;
	const accountNeurons = options?.accountNeurons;
	if (
		!Number.isFinite(limit) ||
		limit < 0 ||
		limit > DAILY_NEURON_LIMIT ||
		(accountNeurons !== undefined &&
			(!Number.isFinite(accountNeurons) || accountNeurons < 0))
	)
		return false;
	const start = startOfUtcDayIso(nowIso);
	const end = new Date(Date.parse(start) + 86_400_000).toISOString();
	if (options === undefined) {
		const result = await database
			.prepare(`
			INSERT INTO ai_neuron_reservations (utc_day, neurons)
			SELECT ?, ?
			WHERE (SELECT COALESCE(SUM(neurons), 0) FROM ai_neuron_reservations WHERE utc_day = ?) + ? <= ?
			AND NOT EXISTS (
				SELECT 1 FROM ai_usage_records, ai_neuron_budget_migration
				WHERE created_at >= ? AND created_at < ? AND created_at < applied_at
				AND model_id NOT LIKE 'fixture:%'
			)
			RETURNING id
		`)
			.bind(start, neurons, start, neurons, limit, start, end)
			.first<{ id: number }>();
		return result !== null;
	}
	const recentStart = new Date(Date.parse(nowIso) - 15 * 60_000).toISOString();
	const result = await database
		.prepare(`
		INSERT INTO ai_neuron_reservations (utc_day, neurons, reserved_at)
		SELECT ?, ?, ?
		WHERE MAX(
			? + CASE WHEN ? THEN (SELECT COALESCE(SUM(neurons), 0) FROM ai_neuron_reservations WHERE reserved_at >= ? AND reserved_at <= ?) ELSE 0 END,
			(SELECT COALESCE(SUM(neurons), 0) FROM ai_neuron_reservations WHERE utc_day = ?)
		) + ? <= ?
		AND NOT EXISTS (
			SELECT 1 FROM ai_usage_records, ai_neuron_budget_migration
			WHERE created_at >= ? AND created_at < ? AND created_at < applied_at
			AND model_id NOT LIKE 'fixture:%'
		)
		RETURNING id
	`)
		.bind(
			start,
			neurons,
			nowIso,
			accountNeurons ?? 0,
			accountNeurons === undefined ? 0 : 1,
			recentStart,
			nowIso,
			start,
			neurons,
			limit,
			start,
			end,
		)
		.first<{ id: number }>();
	return result !== null;
}
