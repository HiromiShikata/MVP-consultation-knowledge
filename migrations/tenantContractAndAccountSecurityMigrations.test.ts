import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const migrationNames = (): string[] =>
	readdirSync(new URL(".", import.meta.url))
		.filter((name) => name.endsWith(".sql"))
		.sort();

const applyMigrations = (database: DatabaseSync, names: string[]) => {
	for (const name of names) {
		database.exec(
			readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8"),
		);
	}
};

const ownerPermissions = (database: DatabaseSync): string[] => {
	const row = database
		.prepare("SELECT permissions_json FROM roles WHERE fixed = 'owner'")
		.get() as { permissions_json: string };
	return JSON.parse(row.permissions_json) as string[];
};

const seedMainState = (database: DatabaseSync) => {
	database.exec(`
		INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2026-01-01');
		INSERT INTO roles (id, tenant_id, name, fixed, permissions_json, view_scope_kind)
		VALUES ('owner-role', 'tenant', 'Owner', 'owner', '["recordConsultation","manageTenantSettings"]', 'wholeTenant');
	`);
};

describe("tenant contract and account security migrations", () => {
	test("apply to a fresh database and create the new tables", () => {
		const database = new DatabaseSync(":memory:");
		try {
			database.exec("PRAGMA foreign_keys = ON");
			applyMigrations(database, migrationNames());
			const tables = database
				.prepare(
					"SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('tenant_contracts', 'tenant_payments', 'tenant_checkout_sessions', 'tenant_data_exports', 'tenant_identity_providers', 'tenant_monthly_usages', 'user_login_challenges') ORDER BY name",
				)
				.all()
				.map((row) => (row as { name: string }).name);
			expect(tables).toEqual([
				"tenant_checkout_sessions",
				"tenant_contracts",
				"tenant_data_exports",
				"tenant_identity_providers",
				"tenant_monthly_usages",
				"tenant_payments",
				"user_login_challenges",
			]);
		} finally {
			database.close();
		}
	});

	test("apply on top of main's 0009 state, keep existing rows, and add the owner permissions", () => {
		const database = new DatabaseSync(":memory:");
		try {
			applyMigrations(
				database,
				migrationNames().filter((name) => name <= "0009_neuron_reservations.sql"),
			);
			seedMainState(database);
			applyMigrations(
				database,
				migrationNames().filter((name) => name > "0009_neuron_reservations.sql"),
			);
			const tenant = database
				.prepare("SELECT company_name, stopped_at_iso FROM tenants WHERE id = 'tenant'")
				.get();
			expect(tenant).toEqual({ company_name: "Example", stopped_at_iso: null });
			expect(ownerPermissions(database).sort()).toEqual(
				[
					"recordConsultation",
					"manageTenantSettings",
					"manageContract",
					"exportTenantData",
					"manageIdentityProvider",
				].sort(),
			);
		} finally {
			database.close();
		}
	});

	test.each([
		{
			name: "monthly usage rejects a malformed UTC month",
			sql: "INSERT INTO tenant_monthly_usages (tenant_id, utc_month) VALUES ('tenant', '2026-1')",
		},
		{
			name: "monthly usage rejects negative recording seconds",
			sql: "INSERT INTO tenant_monthly_usages (tenant_id, utc_month, recording_seconds) VALUES ('tenant', '2026-01', -1)",
		},
		{
			name: "identity provider rejects a SAML row that also has OIDC fields",
			sql: "INSERT INTO tenant_identity_providers (tenant_id, protocol, issuer, client_id, encrypted_client_secret, saml_entity_id, saml_sso_url, saml_certificate_pem, updated_at_iso) VALUES ('tenant', 'saml', 'issuer', 'client', 'secret', 'entity', 'https://sso.example.test', 'pem', '2026-01-01T00:00:00.000Z')",
		},
	])("$name", ({ sql }) => {
		const database = new DatabaseSync(":memory:");
		try {
			database.exec("PRAGMA foreign_keys = ON");
			applyMigrations(database, migrationNames());
			database.exec(
				"INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant', 'Example', 'example', '2026-01-01')",
			);
			expect(() => database.exec(sql)).toThrow();
		} finally {
			database.close();
		}
	});
});
