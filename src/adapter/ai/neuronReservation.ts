import type { D1RepositoryDatabase } from "../repository/d1/D1RepositoryDatabase";
import { DAILY_NEURON_LIMIT, startOfUtcDayIso } from "./workersAiNeuronBudget";

/** A single SQLite write decides and records the reservation atomically. */
export async function reserveNeuronBudget(
	database: D1RepositoryDatabase,
	neurons: number,
	nowIso: string,
	dailyLimit: number = DAILY_NEURON_LIMIT,
): Promise<boolean> {
	if (!Number.isFinite(neurons) || neurons <= 0) return false;
	const start = startOfUtcDayIso(nowIso);
	const end = new Date(Date.parse(start) + 86_400_000).toISOString();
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
		.bind(start, neurons, start, neurons, dailyLimit, start, end)
		.first<{ id: number }>();
	return result !== null;
}
