import type { NeuronLimitNoticeStates } from "../../../domain/usecase/NeuronLimitRefusalNotify";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

export class D1NeuronLimitNoticeRepository implements NeuronLimitNoticeStates {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async claimUtcDay(utcDate: string, notifiedAtIso: string): Promise<boolean> {
		const claimed = await this.db
			.prepare(
				"INSERT INTO ai_neuron_limit_notices (utc_day, notified_at) VALUES (?, ?) ON CONFLICT (utc_day) DO NOTHING RETURNING utc_day",
			)
			.bind(utcDate, notifiedAtIso)
			.first<{ utc_day: string }>();
		return claimed !== null;
	}
}
