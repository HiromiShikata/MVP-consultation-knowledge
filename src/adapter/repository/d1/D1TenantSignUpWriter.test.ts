import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, test } from "vitest";
import { PERMISSION_KEYS } from "../../../domain/entity/Permission";
import { DEFAULT_RETENTION_DAYS } from "../../../domain/entity/Tenant";
import type { TenantSignUpRecords } from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { D1TenantSignUpWriter } from "./D1TenantSignUpWriter";

const MIGRATIONS_DIRECTORY = fileURLToPath(
	new URL("../../../../migrations/", import.meta.url),
);
const AGREED_AT_ISO = "2027-01-01T00:00:00.000Z";

const signUpRecords = (
	tenantId: string,
	userId: string,
	email: string,
): TenantSignUpRecords => ({
	tenant: {
		id: tenantId,
		slug: `slug-${tenantId}`,
		companyName: "Acme",
		industry: null,
		retentionDays: DEFAULT_RETENTION_DAYS,
		status: "active",
	},
	organization: {
		id: `organization-root-${tenantId}`,
		tenantId,
		name: "Acme",
		parentId: null,
	},
	ownerRole: {
		id: `role-owner-${tenantId}`,
		tenantId,
		name: "Owner",
		fixed: "owner",
		permissions: [...PERMISSION_KEYS],
		viewScope: { kind: "wholeTenant" },
	},
	user: {
		id: userId,
		tenantId,
		name: "Hanako",
		email,
		organizationId: null,
		status: "active",
		passwordHash: "hashed-password",
		lastLoginAtIso: null,
	},
	userRoleGrant: {
		userId,
		roleId: `role-owner-${tenantId}`,
	},
	agreements: [
		{
			userId,
			termsDocumentVersionId: "terms-of-service-v1",
			agreedAtIso: AGREED_AT_ISO,
		},
		{
			userId,
			termsDocumentVersionId: "privacy-policy-v1",
			agreedAtIso: AGREED_AT_ISO,
		},
	],
});

const createState = () => {
	const database = new DatabaseSync(":memory:");
	for (const name of readdirSync(MIGRATIONS_DIRECTORY)
		.filter((file) => file.endsWith(".sql"))
		.sort()) {
		database.exec(readFileSync(`${MIGRATIONS_DIRECTORY}${name}`, "utf8"));
	}
	return {
		database,
		writer: new D1TenantSignUpWriter(createNodeSqliteDatabase(database)),
	};
};

const countRows = (
	database: DatabaseSync,
	sql: string,
	...values: string[]
): number => (database.prepare(sql).get(...values) as { n: number }).n;

const TENANT_ROW_COUNTS = [
	{ table: "tenants", sql: "SELECT COUNT(*) AS n FROM tenants WHERE id = ?" },
	{
		table: "organizations",
		sql: "SELECT COUNT(*) AS n FROM organizations WHERE tenant_id = ?",
	},
	{
		table: "roles",
		sql: "SELECT COUNT(*) AS n FROM roles WHERE tenant_id = ?",
	},
	{
		table: "user_role_grants",
		sql: "SELECT COUNT(*) AS n FROM user_role_grants WHERE tenant_id = ?",
	},
	{
		table: "users",
		sql: "SELECT COUNT(*) AS n FROM users WHERE tenant_id = ?",
	},
] as const;

describe("D1TenantSignUpWriter", () => {
	let state: ReturnType<typeof createState>;

	beforeEach(() => {
		state = createState();
	});

	test("a complete sign-up writes the tenant, root organization, Owner, assignment and agreements", async () => {
		await state.writer.write(
			signUpRecords("tenant-1", "user-1", "owner@example.com"),
		);

		for (const { table, sql } of TENANT_ROW_COUNTS)
			expect(countRows(state.database, sql, "tenant-1"), table).toBe(1);
		expect(
			countRows(
				state.database,
				"SELECT COUNT(*) AS n FROM user_terms_document_versions WHERE user_id = ?",
				"user-1",
			),
		).toBe(2);
		expect(
			state.database
				.prepare("SELECT email, status FROM users WHERE id = ?")
				.get("user-1"),
		).toEqual({ email: "owner@example.com", status: "active" });
	});

	test("a failing row in the batch leaves no tenant row behind", async () => {
		state.database
			.prepare(
				"INSERT INTO users (id, tenant_id, name, email, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)",
			)
			.run(
				"existing-user",
				"tenant-1",
				"Taro",
				"owner@example.com",
				AGREED_AT_ISO,
			);

		await expect(
			state.writer.write(
				signUpRecords("tenant-1", "user-1", "owner@example.com"),
			),
		).rejects.toThrow();

		for (const { table, sql } of TENANT_ROW_COUNTS.filter(
			({ table }) => table !== "users",
		))
			expect(countRows(state.database, sql, "tenant-1"), table).toBe(0);
		expect(
			countRows(
				state.database,
				"SELECT COUNT(*) AS n FROM user_terms_document_versions WHERE user_id = ?",
				"user-1",
			),
		).toBe(0);
	});

	test("the same sign-up sent twice at the same time creates one tenant", async () => {
		const records = signUpRecords("tenant-1", "user-1", "owner@example.com");

		const results = await Promise.allSettled([
			state.writer.write(records),
			state.writer.write(records),
		]);

		expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
			1,
		);
		expect(countRows(state.database, "SELECT COUNT(*) AS n FROM tenants")).toBe(
			1,
		);
		expect(countRows(state.database, "SELECT COUNT(*) AS n FROM users")).toBe(
			1,
		);
	});
});
