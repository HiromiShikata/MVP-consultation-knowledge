import type { DatabaseSync, StatementSync } from "node:sqlite";
import type { D1BatchDatabase } from "./D1ConsultationReviewRepository";
import type { D1RepositoryStatement } from "./D1RepositoryDatabase";

type SqlValue = string | number | bigint | null | Uint8Array;

const statementOf = (
	prepared: StatementSync,
	values: SqlValue[],
): D1RepositoryStatement => ({
	bind: (...next) => statementOf(prepared, next as SqlValue[]),
	all: async <T = Record<string, unknown>>() => ({
		results: prepared.all(...values) as T[],
	}),
	first: async <T = Record<string, unknown>>() =>
		(prepared.get(...values) as T | undefined) ?? null,
	run: async () => prepared.run(...values),
});

export function createNodeSqliteDatabase(
	database: DatabaseSync,
): D1BatchDatabase {
	return {
		prepare: (query) => statementOf(database.prepare(query), []),
		batch: async (statements) => {
			database.exec("BEGIN");
			try {
				const results = [];
				for (const statement of statements) results.push(await statement.run());
				database.exec("COMMIT");
				return results;
			} catch (error) {
				database.exec("ROLLBACK");
				throw error;
			}
		},
	};
}
