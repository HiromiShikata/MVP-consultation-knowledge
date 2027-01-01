import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const password = process.env.KNOWLEDGE_SEED_PASSWORD;
if (!password)
	throw new Error(
		"KNOWLEDGE_SEED_PASSWORD is required. It is the sample password for every seeded user of this local-only database.",
	);

const databaseName = "knowledge-foundation";
const encoder = new TextEncoder();
const base64 = (bytes) => Buffer.from(bytes).toString("base64");

async function hashPassword(value) {
	const salt = webcrypto.getRandomValues(new Uint8Array(16));
	const key = await webcrypto.subtle.importKey(
		"raw",
		encoder.encode(value),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await webcrypto.subtle.deriveBits(
		{ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
		key,
		256,
	);
	return `pbkdf2_sha256$100000$${base64(salt)}$${base64(bits)}`;
}

const quote = (value) =>
	value === null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`;
const now = "2026-12-01T00:00:00.000Z";
const tenantId = "tenant-sample-kintai";
const passwordHash = await hashPassword(password);

const organizations = [
	{ id: "organization-head", name: "管理部", parentId: null },
	{
		id: "organization-head-consult",
		name: "営業部",
		parentId: "organization-head",
	},
	{ id: "organization-west", name: "経理部", parentId: null },
	{
		id: "organization-west-consult",
		name: "カスタマー支援部",
		parentId: "organization-west",
	},
];

const allPermissions = [
	"recordConsultation",
	"reviewConsultation",
	"askQuestion",
	"manageReferenceDocuments",
	"manageUsersAndOrganizations",
	"manageTenantSettings",
];

const otherTenantId = "tenant-isolated";
const otherTenantOrganizations = [
	{ id: "organization-isolated", name: "別組織", parentId: null },
];
const otherTenantRoles = [
	{
		id: "role-isolated-consult",
		name: "相談担当",
		fixed: null,
		permissions: ["recordConsultation", "askQuestion"],
		scope: { kind: "ownConsultations" },
	},
];
const otherTenantUsers = [
	{
		id: "user-isolated-reviewer",
		name: "例 利用者",
		email: "other@example.com",
		organizationId: "organization-isolated",
		roleIds: ["role-isolated-consult"],
	},
];

const roles = [
	{
		id: "role-owner",
		name: "Owner",
		fixed: "owner",
		permissions: allPermissions,
		scope: { kind: "wholeTenant" },
	},
	{
		id: "role-super-admin",
		name: "SuperAdmin",
		fixed: "superAdmin",
		permissions: [],
		scope: { kind: "wholeTenant" },
	},
	{
		id: "role-consult",
		name: "相談担当",
		fixed: null,
		permissions: ["recordConsultation", "askQuestion"],
		scope: { kind: "ownConsultations" },
	},
	{
		id: "role-review",
		name: "確認担当",
		fixed: null,
		permissions: ["recordConsultation", "reviewConsultation", "askQuestion"],
		scope: { kind: "wholeTenant" },
	},
	{
		id: "role-view",
		name: "閲覧のみ",
		fixed: null,
		permissions: ["askQuestion"],
		scope: { kind: "wholeTenant" },
	},
];

const samplePeople = JSON.parse(
	readFileSync(new URL("./sample.json", import.meta.url), "utf8"),
).people;
const users = [
	{
		id: "user-owner",
		name: "例 太郎",
		email: "owner@example.com",
		organizationId: "organization-head",
		roleIds: ["role-owner"],
	},
	{
		id: "user-super-admin",
		name: "例 次郎",
		email: "superadmin@example.com",
		organizationId: "organization-head",
		roleIds: ["role-super-admin"],
	},
	{
		id: "user-aoki",
		name: "相沢 直人",
		email: "aoki@example.com",
		organizationId: "organization-head-consult",
		roleIds: ["role-consult"],
	},
	{
		id: "user-nishimura",
		name: "水野 里奈",
		email: "nishimura@example.com",
		organizationId: "organization-west",
		roleIds: ["role-review"],
	},
	{
		id: "user-osawa",
		name: "小野寺 透",
		email: "osawa@example.com",
		organizationId: "organization-head-consult",
		roleIds: ["role-consult"],
	},
	{
		id: "user-mita",
		name: "村瀬 彩",
		email: "mita@example.com",
		organizationId: "organization-head-consult",
		roleIds: ["role-consult"],
	},
	{
		id: "user-miyamoto",
		name: "宮本 亮",
		email: "miyamoto@example.com",
		organizationId: "organization-west-consult",
		roleIds: ["role-review"],
	},
	{
		id: "user-ishii",
		name: "石井 由佳",
		email: "ishii@example.com",
		organizationId: "organization-head",
		roleIds: ["role-view"],
	},
];

const consultationTablesInDeleteOrder = [
	"ai_usage_records",
	"question_answer_evidence_conflicts",
	"question_answer_consultation_passages",
	"question_answer_reference_passages",
	"question_answers",
	"questions",
	"consultation_passage_embeddings",
	"reference_document_passage_embeddings",
	"reference_document_passages",
	"consultation_reference_documents",
	"reference_documents",
	"consultation_passage_masks",
	"consultation_passages",
	"consultation_summaries",
	"consultation_screen_captures",
	"consultation_recording_chunks",
	"consultation_recordings",
	"consultation_consents",
	"consultation_participants",
	"consultations",
	"privacy_notice_versions",
];

const privacyNoticeItems = [
	{ label: "記録するもの", value: "画面・室内の音声" },
	{ label: "使い道", value: "文字起こし・要点" },
	{ label: "見る人", value: "担当・確認者・社員" },
	{ label: "保存期間", value: "相談記録 3年間" },
	{ label: "取り消し", value: "担当者へお申し出" },
];

const otherTenantStatements = [
	...otherTenantOrganizations.map(
		(organization) =>
			`INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES (${quote(organization.id)}, ${quote(otherTenantId)}, ${quote(organization.name)}, NULL)`,
	),
	...otherTenantRoles.map(
		(role) =>
			`INSERT INTO roles (id, tenant_id, name, fixed, permissions_json, view_scope_kind, view_organization_ids_json, view_include_children) VALUES (${quote(role.id)}, ${quote(otherTenantId)}, ${quote(role.name)}, NULL, ${quote(JSON.stringify(role.permissions))}, ${quote(role.scope.kind)}, '[]', 0)`,
	),
	...otherTenantUsers.flatMap((user) => [
		`INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) VALUES (${quote(user.id)}, ${quote(otherTenantId)}, ${quote(user.name)}, ${quote(user.email)}, ${quote(passwordHash)}, 'active', ${quote(user.organizationId)}, ${quote(now)})`,
		...user.roleIds.map(
			(roleId) =>
				`INSERT INTO user_role_grants (user_id, tenant_id, role_id) VALUES (${quote(user.id)}, ${quote(otherTenantId)}, ${quote(roleId)})`,
		),
		`INSERT INTO user_organizations (user_id, organization_id) VALUES (${quote(user.id)}, ${quote(user.organizationId)})`,
	]),
	`INSERT INTO privacy_notice_versions (id, tenant_id, version, items_json, created_by_user_id, created_at) VALUES ('privacy-notice-isolated-1', ${quote(otherTenantId)}, 1, ${quote(JSON.stringify(privacyNoticeItems))}, 'user-isolated-reviewer', ${quote(now)})`,
];

const statements = [
	...consultationTablesInDeleteOrder.map((table) => `DELETE FROM ${table}`),
	"DELETE FROM tenant_audit_logs",
	"DELETE FROM sessions",
	"DELETE FROM invitations",
	"DELETE FROM user_role_grants",
	"DELETE FROM user_organizations",
	"DELETE FROM users",
	"DELETE FROM roles",
	"DELETE FROM organizations",
	"DELETE FROM tenants",
	`INSERT INTO tenants (id, company_name, slug, industry, status, consultation_retention_days, created_at) VALUES (${quote(tenantId)}, '勤怠サービス（見本）', 'sample-kintai', '組織データ分離検証', 'active', 1095, ${quote(now)})`,
	`INSERT INTO tenants (id, company_name, slug, industry, status, consultation_retention_days, created_at) VALUES (${quote(otherTenantId)}, '別組織', 'isolated', '組織データ分離検証', 'active', 1095, ${quote(now)})`,
	...organizations.map(
		(organization) =>
			`INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES (${quote(organization.id)}, ${quote(tenantId)}, ${quote(organization.name)}, ${quote(organization.parentId)})`,
	),
	...roles.map(
		(role) =>
			`INSERT INTO roles (id, tenant_id, name, fixed, permissions_json, view_scope_kind, view_organization_ids_json, view_include_children) VALUES (${quote(role.id)}, ${quote(tenantId)}, ${quote(role.name)}, ${quote(role.fixed)}, ${quote(JSON.stringify(role.permissions))}, ${quote(role.scope.kind)}, '[]', 0)`,
	),
	...users.flatMap((user) => [
		`INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at, position, experience_start_year) VALUES (${quote(user.id)}, ${quote(tenantId)}, ${quote(user.name)}, ${quote(user.email)}, ${quote(passwordHash)}, 'active', ${quote(user.organizationId)}, ${quote(now)}, ${quote(samplePeople.find((person) => person.name === user.name)?.role.split("・")[1] ?? null)}, ${quote(samplePeople.find((person) => person.name === user.name)?.hire_year ?? null)})`,
		...user.roleIds.map(
			(roleId) =>
				`INSERT INTO user_role_grants (user_id, tenant_id, role_id) VALUES (${quote(user.id)}, ${quote(tenantId)}, ${quote(roleId)})`,
		),
		`INSERT INTO user_organizations (user_id, organization_id) VALUES (${quote(user.id)}, ${quote(user.organizationId)})`,
	]),
	`INSERT INTO privacy_notice_versions (id, tenant_id, version, items_json, created_by_user_id, created_at) VALUES ('privacy-notice-sample-kintai-1', ${quote(tenantId)}, 1, ${quote(JSON.stringify(privacyNoticeItems))}, 'user-owner', ${quote(now)})`,
	...(process.env.E2E_PAID_SIGN_UP_ENABLED === "true"
		? [
				`INSERT INTO tenant_contracts (tenant_id, plan_id, status, current_period_start_iso, current_period_end_iso, revision) VALUES (${quote(tenantId)}, 'standard', 'active', ${quote(now)}, '2027-02-01T00:00:00.000Z', 0)`,
			]
		: []),
	...otherTenantStatements,
];

const directory = mkdtempSync(join(tmpdir(), "knowledge-seed-"));
try {
	const file = join(directory, "seed.sql");
	writeFileSync(
		file,
		`${statements.map((statement) => `${statement};`).join("\n")}\n`,
	);
	execFileSync(
		"npx",
		[
			"wrangler",
			"d1",
			"execute",
			databaseName,
			"--local",
			...(process.env.KNOWLEDGE_PERSIST_TO
				? ["--persist-to", process.env.KNOWLEDGE_PERSIST_TO]
				: []),
			"--file",
			file,
		],
		{ stdio: "inherit" },
	);
} finally {
	rmSync(directory, { recursive: true, force: true });
}
