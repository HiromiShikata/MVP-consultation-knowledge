import type {
	ReferenceDocument,
	ReferenceDocumentPassage,
} from "../../domain/consultation/types";
import type {
	ReferenceDocumentInsert,
	ReferenceDocumentRepository,
} from "../../domain/usecase/referenceDocumentPorts";
import type { D1BatchDatabase } from "./d1/D1ConsultationReviewRepository";

const D1_BATCH_STATEMENT_LIMIT = 100;

type DocumentRow = {
	document_kind: ReferenceDocument["kind"] | null;
	previous_reference_document_id: string | null;
	version: string | null;
	issuing_department: string | null;
	last_updated_at: string | null;
	url: string | null;
	id: string;
	tenant_id: string;
	organization_id: string;
	name: string;
	kind: ReferenceDocument["kind"];
	shared_to_child_organizations: number;
	status: ReferenceDocument["status"];
	content_type: ReferenceDocument["contentType"];
	created_by_user_id: string;
	created_at: string;
	updated_at: string;
};

type PassageRow = {
	heading: string | null;
	id: string;
	reference_document_id: string;
	sequence: number;
	text: string;
};

const documentOf = (row: DocumentRow): ReferenceDocument => ({
	previousReferenceDocumentId: row.previous_reference_document_id ?? null,
	version: row.version ?? null,
	issuingDepartment: row.issuing_department ?? null,
	lastUpdatedAt: row.last_updated_at ?? null,
	url: row.url ?? null,
	id: row.id,
	tenantId: row.tenant_id,
	organizationId: row.organization_id,
	name: row.name,
	kind: row.document_kind ?? row.kind,
	sharedToChildOrganizations: row.shared_to_child_organizations === 1,
	status: row.status,
	contentType: row.content_type,
	createdByUserId: row.created_by_user_id,
	createdAt: row.created_at,
	updatedAt: row.updated_at,
});

const passageOf = (row: PassageRow): ReferenceDocumentPassage => ({
	heading: row.heading ?? null,
	id: row.id,
	referenceDocumentId: row.reference_document_id,
	sequence: row.sequence,
	text: row.text,
});

const DOCUMENT_COLUMNS =
	"id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at, version, issuing_department, last_updated_at, url, previous_reference_document_id, document_kind";

export class D1ReferenceDocumentRepository
	implements ReferenceDocumentRepository
{
	constructor(private readonly db: D1BatchDatabase) {}

	async listByTenant(tenantId: string): Promise<ReferenceDocument[]> {
		const result = await this.db
			.prepare(
				`SELECT ${DOCUMENT_COLUMNS} FROM reference_documents WHERE tenant_id = ? ORDER BY id`,
			)
			.bind(tenantId)
			.all<DocumentRow>();
		return result.results.map(documentOf);
	}

	async findById(
		tenantId: string,
		id: string,
	): Promise<ReferenceDocument | null> {
		const row = await this.db
			.prepare(
				`SELECT ${DOCUMENT_COLUMNS} FROM reference_documents WHERE tenant_id = ? AND id = ?`,
			)
			.bind(tenantId, id)
			.first<DocumentRow>();
		return row === null ? null : documentOf(row);
	}

	async listPassages(
		referenceDocumentId: string,
	): Promise<ReferenceDocumentPassage[]> {
		const result = await this.db
			.prepare(
				"SELECT id, reference_document_id, sequence, text, heading FROM reference_document_passages WHERE reference_document_id = ? ORDER BY sequence",
			)
			.bind(referenceDocumentId)
			.all<PassageRow>();
		return result.results.map(passageOf);
	}

	async insert(row: ReferenceDocumentInsert): Promise<void> {
		const { document } = row;
		const statements = [
			this.db
				.prepare(
					"INSERT INTO reference_documents (id, tenant_id, organization_id, name, kind, shared_to_child_organizations, status, content_type, created_by_user_id, created_at, updated_at, version, issuing_department, last_updated_at, url, previous_reference_document_id, document_kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				)
				.bind(
					document.id,
					document.tenantId,
					document.organizationId,
					document.name,
					["internalPolicy", "officialPage", "other"].includes(document.kind)
						? "guide"
						: document.kind,
					document.sharedToChildOrganizations ? 1 : 0,
					document.status,
					document.contentType,
					document.createdByUserId,
					document.createdAt,
					document.updatedAt,
					document.version ?? null,
					document.issuingDepartment ?? null,
					document.lastUpdatedAt ?? null,
					document.url ?? null,
					document.previousReferenceDocumentId ?? null,
					["internalPolicy", "officialPage", "other"].includes(document.kind)
						? document.kind
						: null,
				),
			...row.passages.map((passage) =>
				this.db
					.prepare(
						"INSERT INTO reference_document_passages (id, reference_document_id, sequence, text, heading) VALUES (?, ?, ?, ?, ?)",
					)
					.bind(
						passage.id,
						passage.referenceDocumentId,
						passage.sequence,
						passage.text,
						passage.heading ?? null,
					),
			),
			...row.embeddings.map((embedding) =>
				this.db
					.prepare(
						"INSERT INTO reference_document_passage_embeddings (passage_id, model_id, vector_json) VALUES (?, ?, ?)",
					)
					.bind(
						embedding.passageId,
						embedding.modelId,
						JSON.stringify(embedding.vector),
					),
			),
		];
		try {
			for (
				let start = 0;
				start < statements.length;
				start += D1_BATCH_STATEMENT_LIMIT
			)
				await this.db.batch(
					statements.slice(start, start + D1_BATCH_STATEMENT_LIMIT),
				);
		} catch (error) {
			await this.db
				.prepare(
					"DELETE FROM reference_document_passage_embeddings WHERE passage_id IN (SELECT id FROM reference_document_passages WHERE reference_document_id = ?)",
				)
				.bind(document.id)
				.run();
			await this.db
				.prepare(
					"DELETE FROM reference_document_passages WHERE reference_document_id = ?",
				)
				.bind(document.id)
				.run();
			await this.db
				.prepare("DELETE FROM reference_documents WHERE id = ?")
				.bind(document.id)
				.run();
			throw error;
		}
	}
}
