import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function migration(name: string): string {
	return readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");
}

function databaseBeforeReservationTime(): DatabaseSync {
	const database = new DatabaseSync(":memory:");
	database.exec(migration("0009_neuron_reservations.sql"));
	database.prepare("INSERT INTO ai_neuron_reservations (utc_day, neurons) VALUES (?, ?)").run("2026-12-29", 2.5);
	return database;
}

describe("0010_neuron_reservation_time migration", () => {
	it("leaves reserved_at NULL on rows that existed before the migration", () => {
		const database = databaseBeforeReservationTime();
		try {
			database.exec(migration("0010_neuron_reservation_time.sql"));
			expect(database.prepare("SELECT reserved_at FROM ai_neuron_reservations").get()).toMatchObject({ reserved_at: null });
		} finally {
			database.close();
		}
	});

	it("stores the reserved_at value passed on insert for rows created after the migration", () => {
		const database = databaseBeforeReservationTime();
		try {
			database.exec(migration("0010_neuron_reservation_time.sql"));
			const reservedAt = "2026-12-30T12:00:00.000Z";
			const inserted = database.prepare("INSERT INTO ai_neuron_reservations (utc_day, neurons, reserved_at) VALUES (?, ?, ?)").run("2026-12-30", 1.5, reservedAt);
			expect(database.prepare("SELECT reserved_at FROM ai_neuron_reservations WHERE id = ?").get(inserted.lastInsertRowid)).toMatchObject({ reserved_at: reservedAt });
		} finally {
			database.close();
		}
	});
});
