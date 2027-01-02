export const TENANT_DATA_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export const deletionScheduledAtIsoOf = (endedAtIso: string): string =>
	new Date(
		Date.parse(endedAtIso) + TENANT_DATA_RETENTION_DAYS * DAY_MS,
	).toISOString();

export type TenantOwnedTable = {
	table: string;
	ownerColumn: "tenant_id" | "id";
};

export type TenantLinkedTable = {
	table: string;
	link: { column: string; parentTable: string; parentColumn: string };
};

export type TenantStoredObjectColumns = {
	table: string;
	columns: string[];
};

export const TENANT_OWNED_TABLES: TenantOwnedTable[] = [
	{ table: "tenants", ownerColumn: "id" },
	{ table: "organizations", ownerColumn: "tenant_id" },
	{ table: "roles", ownerColumn: "tenant_id" },
	{ table: "users", ownerColumn: "tenant_id" },
	{ table: "sessions", ownerColumn: "tenant_id" },
	{ table: "invitations", ownerColumn: "tenant_id" },
	{ table: "user_login_challenges", ownerColumn: "tenant_id" },
	{ table: "user_role_grants", ownerColumn: "tenant_id" },
	{ table: "consultations", ownerColumn: "tenant_id" },
	{ table: "questions", ownerColumn: "tenant_id" },
	{ table: "reference_documents", ownerColumn: "tenant_id" },
	{ table: "privacy_notice_versions", ownerColumn: "tenant_id" },
	{ table: "ai_usage_records", ownerColumn: "tenant_id" },
	{ table: "tenant_audit_logs", ownerColumn: "tenant_id" },
	{ table: "tenant_data_exports", ownerColumn: "tenant_id" },
	{ table: "tenant_identity_providers", ownerColumn: "tenant_id" },
	{ table: "tenant_sign_on_requests", ownerColumn: "tenant_id" },
	{ table: "used_saml_assertions", ownerColumn: "tenant_id" },
	{ table: "tenant_checkout_sessions", ownerColumn: "tenant_id" },
	{ table: "tenant_stripe_events", ownerColumn: "tenant_id" },
	{ table: "tenant_payments", ownerColumn: "tenant_id" },
	{ table: "tenant_monthly_usages", ownerColumn: "tenant_id" },
	{ table: "tenant_contracts", ownerColumn: "tenant_id" },
	{ table: "evidence_vector_outbox", ownerColumn: "tenant_id" },
];

const userLink = (table: string): TenantLinkedTable => ({
	table,
	link: { column: "user_id", parentTable: "users", parentColumn: "id" },
});
const consultationLink = (table: string): TenantLinkedTable => ({
	table,
	link: {
		column: "consultation_id",
		parentTable: "consultations",
		parentColumn: "id",
	},
});
const recordingLink = (table: string): TenantLinkedTable => ({
	table,
	link: {
		column: "recording_id",
		parentTable: "consultation_recordings",
		parentColumn: "id",
	},
});
const questionAnswerLink = (table: string): TenantLinkedTable => ({
	table,
	link: {
		column: "question_id",
		parentTable: "question_answers",
		parentColumn: "question_id",
	},
});

/**
 * Child rows are listed before the rows they reference, so that deleting in
 * this order never violates a foreign key.
 */
export const TENANT_LINKED_TABLES: TenantLinkedTable[] = [
	{
		table: "tenant_export_parts",
		link: {
			column: "export_id",
			parentTable: "tenant_data_exports",
			parentColumn: "id",
		},
	},
	{
		table: "consultation_passage_masks",
		link: {
			column: "passage_id",
			parentTable: "consultation_passages",
			parentColumn: "id",
		},
	},
	{
		table: "question_answer_consultation_passages",
		link: {
			column: "question_id",
			parentTable: "question_answers",
			parentColumn: "question_id",
		},
	},
	questionAnswerLink("question_answer_evidence_conflicts"),
	questionAnswerLink("question_answer_reference_passages"),
	{
		table: "question_answers",
		link: {
			column: "question_id",
			parentTable: "questions",
			parentColumn: "id",
		},
	},
	{
		table: "reference_document_passage_embeddings",
		link: {
			column: "passage_id",
			parentTable: "reference_document_passages",
			parentColumn: "id",
		},
	},
	{
		table: "reference_document_passages",
		link: {
			column: "reference_document_id",
			parentTable: "reference_documents",
			parentColumn: "id",
		},
	},
	consultationLink("consultation_passage_embeddings"),
	consultationLink("consultation_passages"),
	recordingLink("consultation_recording_chunks"),
	recordingLink("consultation_screen_captures"),
	consultationLink("consultation_recordings"),
	{
		table: "consultation_consents",
		link: {
			column: "participant_id",
			parentTable: "consultation_participants",
			parentColumn: "id",
		},
	},
	consultationLink("consultation_summaries"),
	consultationLink("consultation_reference_documents"),
	consultationLink("consultation_participants"),
	userLink("user_terms_document_versions"),
	userLink("user_organizations"),
	userLink("user_password_resets"),
	userLink("user_two_factor_authentications"),
	userLink("user_two_factor_disable_attempts"),
];

/** Tables keyed by e-mail address instead of a tenant. Rows are removed only when no other tenant holds the address. */
export const TENANT_EMAIL_KEYED_TABLES = [
	{ table: "user_email_verifications", column: "email" },
] as const;

/** Tables with no tenant data. They are never purged. */
export const TENANT_GLOBAL_TABLES = [
	"ai_neuron_budget_migration",
	"ai_neuron_reservations",
	"terms_document_versions",
	"operator_error_kinds",
	"operator_error_daily_counts",
	"evidence_vector_backfill",
	"ai_neuron_limit_notices",
	"attempt_limit_windows",
] as const;

/** Stored R2 object keys per table. Every key of a purged tenant is deleted from R2. */
export const TENANT_STORED_OBJECT_COLUMNS: TenantStoredObjectColumns[] = [
	{ table: "consultation_recording_chunks", columns: ["object_key"] },
	{ table: "consultation_screen_captures", columns: ["object_key"] },
	{ table: "tenant_data_exports", columns: ["object_key"] },
	{ table: "tenant_export_parts", columns: ["object_key"] },
];
/**
 * Stored files that a data export lists, with the table column holding the key
 * and the column holding the stored size (null when the table keeps none).
 * Rows are read in rowid order, so a long list is read in pages.
 */
export const TENANT_EXPORT_FILE_SOURCES: {
	table: string;
	keyColumn: string;
	sizeColumn: string | null;
}[] = [
	{
		table: "consultation_recording_chunks",
		keyColumn: "object_key",
		sizeColumn: "byte_size",
	},
	{
		table: "consultation_screen_captures",
		keyColumn: "object_key",
		sizeColumn: "byte_size",
	},
];

/**
 * Deletion order of the owned tables, after the linked tables. A row is
 * deleted before any row it references.
 */
export const TENANT_OWNED_DELETION_ORDER = [
	"ai_usage_records",
	"evidence_vector_outbox",
	"questions",
	"consultations",
	"privacy_notice_versions",
	"reference_documents",
	"user_role_grants",
	"user_login_challenges",
	"sessions",
	"invitations",
	"tenant_audit_logs",
	"tenant_data_exports",
	"tenant_identity_providers",
	"tenant_sign_on_requests",
	"used_saml_assertions",
	"tenant_checkout_sessions",
	"tenant_stripe_events",
	"tenant_payments",
	"tenant_monthly_usages",
	"roles",
	"users",
	"organizations",
	"tenant_contracts",
	"tenants",
] as const;

export type TenantExportedTable = {
	table: string;
	/** Columns that are secrets or derived values and never leave the tenant in an export. */
	exportExcludedColumns: string[];
};

/** Tables whose rows a tenant can export as JSON. Files are listed by key through TENANT_STORED_OBJECT_COLUMNS. */
export const TENANT_EXPORTED_TABLES: TenantExportedTable[] = [
	{ table: "organizations", exportExcludedColumns: [] },
	{ table: "users", exportExcludedColumns: ["password_hash"] },
	{ table: "user_organizations", exportExcludedColumns: [] },
	{ table: "roles", exportExcludedColumns: [] },
	{ table: "user_role_grants", exportExcludedColumns: [] },
	{ table: "tenant_audit_logs", exportExcludedColumns: [] },
	{ table: "consultations", exportExcludedColumns: [] },
	{ table: "consultation_participants", exportExcludedColumns: [] },
	{ table: "consultation_recordings", exportExcludedColumns: [] },
	{ table: "consultation_recording_chunks", exportExcludedColumns: [] },
	{ table: "consultation_screen_captures", exportExcludedColumns: [] },
	{ table: "consultation_passages", exportExcludedColumns: [] },
	{ table: "consultation_summaries", exportExcludedColumns: [] },
	{ table: "consultation_consents", exportExcludedColumns: [] },
	{ table: "consultation_reference_documents", exportExcludedColumns: [] },
	{ table: "questions", exportExcludedColumns: [] },
	{ table: "question_answers", exportExcludedColumns: [] },
	{ table: "question_answer_consultation_passages", exportExcludedColumns: [] },
	{ table: "question_answer_reference_passages", exportExcludedColumns: [] },
	{ table: "reference_documents", exportExcludedColumns: [] },
	{ table: "reference_document_passages", exportExcludedColumns: [] },
];

export const exportedTenantTables = (): TenantExportedTable[] =>
	TENANT_EXPORTED_TABLES;
