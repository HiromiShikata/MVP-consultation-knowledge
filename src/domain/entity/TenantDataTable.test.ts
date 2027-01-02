import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
	deletionScheduledAtIsoOf,
	TENANT_DATA_RETENTION_DAYS,
	TENANT_EMAIL_KEYED_TABLES,
	TENANT_GLOBAL_TABLES,
	TENANT_LINKED_TABLES,
	TENANT_OWNED_DELETION_ORDER,
	TENANT_OWNED_TABLES,
	TENANT_STORED_OBJECT_COLUMNS,
} from "./TenantDataTable";

const migratedDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const file of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", file), "utf8"),
		);
	return database;
};

const schemaTables = (database: DatabaseSync): string[] =>
	(
		database
			.prepare(
				"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
			)
			.all() as { name: string }[]
	).map((row) => row.name);

const columnsOf = (database: DatabaseSync, table: string): string[] =>
	(
		database.prepare(`PRAGMA table_info(${table})`).all() as {
			name: string;
		}[]
	).map((row) => row.name);

const foreignKeysOf = (database: DatabaseSync, table: string) =>
	database.prepare(`PRAGMA foreign_key_list(${table})`).all() as {
		from: string;
		table: string;
		to: string;
	}[];

describe("TenantDataTable", () => {
	const database = migratedDatabase();
	const tables = schemaTables(database);

	it("classifies every table of the migrations exactly once", () => {
		const classified = [
			...TENANT_OWNED_TABLES.map((entry) => entry.table),
			...TENANT_LINKED_TABLES.map((entry) => entry.table),
			...TENANT_EMAIL_KEYED_TABLES.map((entry) => entry.table),
			...TENANT_GLOBAL_TABLES,
		];
		expect([...classified].sort()).toEqual([...new Set(classified)].sort());
		expect([...classified].sort()).toEqual(tables);
	});

	it("has owner columns that exist in the migrated schema", () => {
		for (const { table, ownerColumn } of TENANT_OWNED_TABLES)
			expect(columnsOf(database, table)).toContain(ownerColumn);
	});

	it("links every linked table through a column that exists in the schema", () => {
		const classified = new Set([
			...TENANT_OWNED_TABLES.map((entry) => entry.table),
			...TENANT_LINKED_TABLES.map((entry) => entry.table),
		]);
		for (const { table, link } of TENANT_LINKED_TABLES) {
			expect(columnsOf(database, table)).toContain(link.column);
			expect(classified).toContain(link.parentTable);
		}
	});

	it("deletes every owned table in an order that respects foreign keys", () => {
		expect([...TENANT_OWNED_DELETION_ORDER].sort()).toEqual(
			TENANT_OWNED_TABLES.map((entry) => entry.table).sort(),
		);
		const linkedOrder = TENANT_LINKED_TABLES.map((entry) => entry.table);
		const position = (table: string) => {
			const linkedIndex = linkedOrder.indexOf(table);
			if (linkedIndex >= 0) return linkedIndex;
			return (
				linkedOrder.length +
				(TENANT_OWNED_DELETION_ORDER as readonly string[]).indexOf(table)
			);
		};
		const tenantTables = new Set([
			...linkedOrder,
			...TENANT_OWNED_DELETION_ORDER,
		]);
		for (const table of tables) {
			if (!tenantTables.has(table)) continue;
			for (const foreignKey of foreignKeysOf(database, table)) {
				if (foreignKey.table === table || !tenantTables.has(foreignKey.table))
					continue;
				expect(
					position(table),
					`${table} must be deleted before ${foreignKey.table}`,
				).toBeLessThan(position(foreignKey.table));
			}
		}
	});

	it("lists the R2 object key columns that exist in the schema", () => {
		for (const { table, columns } of TENANT_STORED_OBJECT_COLUMNS)
			for (const column of columns)
				expect(columnsOf(database, table)).toContain(column);
	});

	it("schedules the deletion 90 days after the end of the contract", () => {
		expect(TENANT_DATA_RETENTION_DAYS).toBe(90);
		expect(deletionScheduledAtIsoOf("2027-01-01T00:00:00.000Z")).toBe(
			"2027-04-01T00:00:00.000Z",
		);
	});
});
