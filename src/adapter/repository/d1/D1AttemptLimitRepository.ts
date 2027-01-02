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
		restartWindowAtLimit: boolean;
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
					WHEN ? = 1 AND attempt_limit_windows.attempt_count + 1 = ? THEN excluded.window_start_iso
					ELSE attempt_limit_windows.window_start_iso END,
				attempt_count = CASE
					WHEN attempt_limit_windows.window_start_iso <= ? THEN 1
					ELSE attempt_limit_windows.attempt_count + 1 END
			WHERE attempt_limit_windows.window_start_iso <= ?
				OR attempt_limit_windows.attempt_count < ?
			RETURNING window_start_iso
		`)
			.bind(
				input.scope,
				input.keyHash,
				input.nowIso,
				cutoffIso,
				input.restartWindowAtLimit ? 1 : 0,
				input.limit,
				cutoffIso,
				cutoffIso,
				input.limit,
			)
			.first<{ window_start_iso: string }>();
		if (reserved !== null)
			return { allowed: true, windowStartIso: reserved.window_start_iso };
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

	async release(input: {
		scope: string;
		keyHash: string;
		windowStartIso: string;
	}): Promise<void> {
		await this.db
			.prepare(`
			UPDATE attempt_limit_windows SET attempt_count = attempt_count - 1
			WHERE scope = ? AND key_hash = ? AND window_start_iso = ? AND attempt_count > 0
		`)
			.bind(input.scope, input.keyHash, input.windowStartIso)
			.run();
	}

	async deleteWindowsStartedBefore(cutoffIso: string): Promise<void> {
		await this.db
			.prepare("DELETE FROM attempt_limit_windows WHERE window_start_iso < ?")
			.bind(cutoffIso)
			.run();
	}
}
