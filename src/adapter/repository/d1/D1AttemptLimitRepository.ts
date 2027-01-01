import type {
	AttemptLimitRepository,
	AttemptLimitReservation,
} from "../../../domain/usecase/adapter-interface/repository/AttemptLimitRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

export class D1AttemptLimitRepository implements AttemptLimitRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async reserve(input: {
		scope: string;
		keyHash: string;
		nowIso: string;
		windowMs: number;
		limit: number;
	}): Promise<AttemptLimitReservation> {
		const cutoffIso = new Date(
			Date.parse(input.nowIso) - input.windowMs,
		).toISOString();
		const reserved = await this.db
			.prepare(`
			INSERT INTO attempt_limit_windows (scope, key_hash, window_start_iso, attempt_count)
			VALUES (?, ?, ?, 1)
			ON CONFLICT (scope, key_hash) DO UPDATE SET
				window_start_iso = CASE
					WHEN attempt_limit_windows.window_start_iso <= ? THEN excluded.window_start_iso
					ELSE attempt_limit_windows.window_start_iso END,
				attempt_count = CASE
					WHEN attempt_limit_windows.window_start_iso <= ? THEN 1
					ELSE attempt_limit_windows.attempt_count + 1 END
			WHERE attempt_limit_windows.window_start_iso <= ?
				OR attempt_limit_windows.attempt_count < ?
			RETURNING attempt_count
		`)
			.bind(
				input.scope,
				input.keyHash,
				input.nowIso,
				cutoffIso,
				cutoffIso,
				cutoffIso,
				input.limit,
			)
			.first<{ attempt_count: number }>();
		if (reserved !== null) return { allowed: true };
		const current = await this.db
			.prepare(
				"SELECT window_start_iso FROM attempt_limit_windows WHERE scope = ? AND key_hash = ?",
			)
			.bind(input.scope, input.keyHash)
			.first<{ window_start_iso: string }>();
		return {
			allowed: false,
			windowStartIso: current?.window_start_iso ?? input.nowIso,
		};
	}

	async clear(input: { scope: string; keyHash: string }): Promise<void> {
		await this.db
			.prepare(
				"DELETE FROM attempt_limit_windows WHERE scope = ? AND key_hash = ?",
			)
			.bind(input.scope, input.keyHash)
			.run();
	}

	async deleteWindowsStartedBefore(cutoffIso: string): Promise<void> {
		await this.db
			.prepare("DELETE FROM attempt_limit_windows WHERE window_start_iso < ?")
			.bind(cutoffIso)
			.run();
	}
}
