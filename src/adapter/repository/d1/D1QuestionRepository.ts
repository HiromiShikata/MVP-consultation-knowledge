import type { EvidenceConflict } from "../../../domain/consultation/evidenceConflict";
import { experienceYearsAt } from "../../../domain/consultation/experienceYears";
import type {
	AnswerCitation,
	AnswerStatus,
	Question,
	QuestionAnswer,
} from "../../../domain/consultation/types";
import type {
	CitationRef,
	CitationSources,
	ConsultationPassageSource,
	EvidenceCandidate,
	QuestionAiUsageRecord,
	QuestionCaller,
	QuestionListRow,
	ReferencePassageSource,
	StoredQuestionAnswer,
} from "../../../domain/usecase/questionPorts";
import type { EvidenceVectorIndex } from "../../../domain/usecase/evidenceVectorIndex";
import type { D1BatchDatabase } from "./D1ConsultationReviewRepository";
import { D1EvidenceCandidateSearch } from "./D1EvidenceCandidateSearch";
import {
	type D1RepositoryDatabase,
	type D1RepositoryStatement,
	inListPlaceholders,
} from "./D1RepositoryDatabase";

type QuestionRow = {
	id: string;
	tenant_id: string;
	asked_by_user_id: string;
	text: string;
	asked_at: string;
};

type AnswerRow = {
	status: AnswerStatus;
	answer_text: string | null;
	model_id: string | null;
	answered_at: string;
};

type CitationRow = {
	kind: AnswerCitation["kind"];
	passage_id: string;
	rank: number;
	score: number;
};

type CandidateRow = {
	is_current_version: number | null;
	document_kind: string | null;
	kind: "consultationPassage" | "referenceDocumentPassage";
	passage_id: string;
	parent_id: string;
	parent_name: string;
	organization_id: string;
	assignee_user_id: string | null;
	shared_to_child_organizations: number | null;
	recorded_at: string;
	text: string;
	vector_json: string;
	speaker_user_id: string | null;
	experience_start_year: number | null;
	confirmed_by_user_id: string | null;
};

type ConsultationPassageRow = {
	passage_id: string;
	consultation_id: string;
	consultation_title: string;
	organization_id: string;
	assignee_user_id: string;
	recording_id: string;
	start_ms: number;
	quote: string;
	speaker_kind: "participant" | "staff" | null;
	participant_name: string | null;
	staff_name: string | null;
	speaker_id: string | null;
	speaker_department: string | null;
	speaker_position: string | null;
	experience_start_year: number | null;
	addressee_name: string | null;
	recorded_at: string;
	confirmed_by_id: string | null;
	confirmed_by_name: string | null;
	confirmed_at: string | null;
};

type ReferencePassageRow = {
	is_current_version: number | null;
	document_kind: string | null;
	passage_id: string;
	reference_document_id: string;
	name: string;
	organization_id: string;
	shared_to_child_organizations: number;
	sequence: number;
	quote: string;
	version: string | null;
	issuing_department: string | null;
	last_updated_at: string | null;
	url: string | null;
	heading: string | null;
};

const parseVector = (json: string): number[] => {
	const value: unknown = JSON.parse(json);
	if (!Array.isArray(value) || !value.every((item) => typeof item === "number"))
		throw new Error("stored embedding is not a number array");
	return value;
};

const questionOf = (row: QuestionRow): Question => ({
	id: row.id,
	tenantId: row.tenant_id,
	askedByUserId: row.asked_by_user_id,
	text: row.text,
	askedAt: row.asked_at,
});

const CONSULTATION_CITATION_TABLE = "question_answer_consultation_passages";
const REFERENCE_CITATION_TABLE = "question_answer_reference_passages";

const citationTableOf = (kind: AnswerCitation["kind"]) =>
	kind === "consultationPassage"
		? CONSULTATION_CITATION_TABLE
		: REFERENCE_CITATION_TABLE;

type AnswerWithCitationRow = AnswerRow & {
	question_id: string;
	kind: AnswerCitation["kind"] | null;
	passage_id: string | null;
	rank: number | null;
	score: number | null;
};

type CaptureRow = { recording_id: string; sequence: number; offset_ms: number };

type BatchConsultationPassageRow = ConsultationPassageRow & {
	capture_recording_id: string | null;
	capture_sequence: number | null;
	capture_offset_ms: number | null;
};

const CONSULTATION_PASSAGE_SOURCE_SQL = `SELECT p.id AS passage_id, p.consultation_id, c.title AS consultation_title, c.organization_id,
	c.assignee_user_id, p.recording_id, p.start_ms, p.masked_text AS quote, p.speaker_kind,
	pa.display_name AS participant_name, su.name AS staff_name,
	su.id AS speaker_id, org.name AS speaker_department, su.position AS speaker_position,
	su.experience_start_year, CASE WHEN p.addressee_participant_id IS NOT NULL THEN 'お客様' ELSE addressee.name END AS addressee_name, c.scheduled_at AS recorded_at,
	reviewer.id AS confirmed_by_id, reviewer.name AS confirmed_by_name, c.confirmed_at,
	(SELECT sc.recording_id FROM consultation_screen_captures sc
		WHERE sc.recording_id = p.recording_id AND sc.offset_ms <= p.start_ms
		ORDER BY sc.offset_ms DESC LIMIT 1) AS capture_recording_id,
	(SELECT sc.sequence FROM consultation_screen_captures sc
		WHERE sc.recording_id = p.recording_id AND sc.offset_ms <= p.start_ms
		ORDER BY sc.offset_ms DESC LIMIT 1) AS capture_sequence,
	(SELECT sc.offset_ms FROM consultation_screen_captures sc
		WHERE sc.recording_id = p.recording_id AND sc.offset_ms <= p.start_ms
		ORDER BY sc.offset_ms DESC LIMIT 1) AS capture_offset_ms
FROM consultation_passages p
JOIN consultations c ON c.id = p.consultation_id
LEFT JOIN consultation_participants pa ON pa.id = p.speaker_participant_id
LEFT JOIN users su ON su.id = p.speaker_user_id AND su.tenant_id = c.tenant_id
LEFT JOIN organizations org ON org.id = su.organization_id AND org.tenant_id = c.tenant_id
LEFT JOIN users addressee ON addressee.id = p.addressee_user_id AND addressee.tenant_id = c.tenant_id
LEFT JOIN users reviewer ON reviewer.id = c.confirmed_by_user_id AND reviewer.tenant_id = c.tenant_id`;

const consultationSourceOf = (
	row: ConsultationPassageRow,
	capture: CaptureRow | null,
): ConsultationPassageSource => ({
	passageId: row.passage_id,
	consultationId: row.consultation_id,
	consultationTitle: row.consultation_title,
	organizationId: row.organization_id,
	assigneeUserId: row.assignee_user_id,
	startMs: row.start_ms,
	speakerName:
		row.speaker_kind === "participant"
			? row.participant_name
			: row.speaker_kind === "staff"
				? row.staff_name
				: null,
	speakerDepartment: row.speaker_department,
	speakerPosition: row.speaker_position,
	experienceYears: experienceYearsAt(
		row.experience_start_year,
		row.recorded_at,
	),
	addresseeName: row.addressee_name,
	recordedAt: row.recorded_at,
	confirmedByName: row.confirmed_by_name,
	confirmedAt: row.confirmed_at,
	trustSource: {
		kind: "statement",
		experienceYears: experienceYearsAt(
			row.experience_start_year,
			row.recorded_at,
		),
		speakerUserId: row.speaker_id,
		confirmedByUserId: row.confirmed_by_id,
	},
	quote: row.quote,
	screenCapture: capture
		? {
				recordingId: capture.recording_id,
				sequence: capture.sequence,
				offsetMs: capture.offset_ms,
			}
		: null,
});

const currentVersionOf = (value: number | null): boolean | null =>
	value === 1 ? true : value === 0 ? false : null;

const DOCUMENT_CURRENT_VERSION_SQL = `CASE WHEN EXISTS (SELECT 1 FROM reference_documents newer WHERE newer.tenant_id = d.tenant_id AND newer.previous_reference_document_id = d.id) THEN 0 WHEN d.document_kind IN ('internalPolicy', 'officialPage', 'other') AND d.version IS NOT NULL THEN 1 ELSE NULL END`;

const isOfficialDocumentKind = (kind: string | null): boolean | null =>
	kind === "internalPolicy" || kind === "officialPage"
		? true
		: kind === "other"
			? false
			: null;

const referenceSourceOf = (
	row: ReferencePassageRow,
): ReferencePassageSource => ({
	passageId: row.passage_id,
	referenceDocumentId: row.reference_document_id,
	name: row.name,
	organizationId: row.organization_id,
	sharedToChildOrganizations: row.shared_to_child_organizations === 1,
	sequence: row.sequence,
	version: row.version,
	issuingDepartment: row.issuing_department,
	lastUpdatedAt: row.last_updated_at,
	url: row.url,
	heading: row.heading,
	trustSource: {
		kind: "document",
		isCurrentVersion: currentVersionOf(row.is_current_version),
		isOfficial: isOfficialDocumentKind(row.document_kind),
	},
	quote: row.quote,
});

export class D1QuestionRepository {
	constructor(private readonly database: D1BatchDatabase) {}

	async findById(tenantId: string, id: string): Promise<Question | null> {
		const row = await this.database
			.prepare(
				"SELECT id, tenant_id, asked_by_user_id, text, asked_at FROM questions WHERE tenant_id = ? AND id = ?",
			)
			.bind(tenantId, id)
			.first<QuestionRow>();
		return row ? questionOf(row) : null;
	}

	async listByAsker(
		tenantId: string,
		askedByUserId: string,
		limit: number,
		offset: number,
	): Promise<{ items: QuestionListRow[]; total: number }> {
		const { results } = await this.database
			.prepare(
				`SELECT q.id, q.tenant_id, q.asked_by_user_id, q.text, q.asked_at,
					a.status AS answer_status, a.answer_text
				FROM questions q
				LEFT JOIN question_answers a ON a.question_id = q.id
				WHERE q.tenant_id = ? AND q.asked_by_user_id = ?
				ORDER BY q.asked_at DESC, q.id ASC
				LIMIT ? OFFSET ?`,
			)
			.bind(tenantId, askedByUserId, limit, offset)
			.all<
				QuestionRow & {
					answer_status: AnswerStatus | null;
					answer_text: string | null;
				}
			>();
		const total = await this.database
			.prepare(
				"SELECT COUNT(*) AS total FROM questions WHERE tenant_id = ? AND asked_by_user_id = ?",
			)
			.bind(tenantId, askedByUserId)
			.first<{ total: number }>();
		return {
			items: results.map((row) => ({
				question: questionOf(row),
				answerStatus: row.answer_status,
				answerText: row.answer_text,
			})),
			total: total?.total ?? 0,
		};
	}

	async findAnswer(questionId: string): Promise<StoredQuestionAnswer | null> {
		const row = await this.database
			.prepare(
				"SELECT status, answer_text, model_id, answered_at FROM question_answers WHERE question_id = ?",
			)
			.bind(questionId)
			.first<AnswerRow>();
		if (!row) return null;
		const { results } = await this.database
			.prepare(
				`SELECT 'consultationPassage' AS kind, passage_id, rank, score FROM question_answer_consultation_passages WHERE question_id = ?
				UNION ALL
				SELECT 'referenceDocumentPassage' AS kind, passage_id, rank, score FROM question_answer_reference_passages WHERE question_id = ?
				ORDER BY rank`,
			)
			.bind(questionId, questionId)
			.all<CitationRow>();
		const conflictRows = await this.database
			.prepare(
				"SELECT first_passage_id, second_passage_id FROM question_answer_evidence_conflicts WHERE question_id = ? ORDER BY first_passage_id, second_passage_id",
			)
			.bind(questionId)
			.all<{ first_passage_id: string; second_passage_id: string }>();
		const answer: QuestionAnswer = {
			questionId,
			status: row.status,
			answerText: row.answer_text,
			modelId: row.model_id,
			answeredAt: row.answered_at,
		};
		return {
			answer,
			...(conflictRows.results.length === 0
				? {}
				: {
						conflicts: conflictRows.results.map(
							(row): EvidenceConflict => [
								row.first_passage_id,
								row.second_passage_id,
							],
						),
					}),
			citations: results.map((citation) => ({
				kind: citation.kind,
				passageId: citation.passage_id,
				rank: citation.rank,
				score: citation.score,
			})),
		};
	}

	async insertWithAnswer(
		question: Question,
		answer: QuestionAnswer,
		citations: AnswerCitation[],
		usage: QuestionAiUsageRecord[],
		conflicts: EvidenceConflict[] = [],
	): Promise<void> {
		const statements: D1RepositoryStatement[] = [
			this.database
				.prepare(
					"INSERT INTO questions (id, tenant_id, asked_by_user_id, text, asked_at) VALUES (?, ?, ?, ?, ?)",
				)
				.bind(
					question.id,
					question.tenantId,
					question.askedByUserId,
					question.text,
					question.askedAt,
				),
			this.database
				.prepare(
					"INSERT INTO question_answers (question_id, status, answer_text, model_id, answered_at) VALUES (?, ?, ?, ?, ?)",
				)
				.bind(
					answer.questionId,
					answer.status,
					answer.answerText,
					answer.modelId,
					answer.answeredAt,
				),
			...citations.map((citation) =>
				this.database
					.prepare(
						`INSERT INTO ${citationTableOf(citation.kind)} (question_id, passage_id, rank, score) VALUES (?, ?, ?, ?)`,
					)
					.bind(question.id, citation.passageId, citation.rank, citation.score),
			),
			...conflicts.map(([first, second]) =>
				this.database
					.prepare(
						"INSERT INTO question_answer_evidence_conflicts (question_id, first_passage_id, second_passage_id) VALUES (?, ?, ?)",
					)
					.bind(question.id, first, second),
			),
			...usage.map((row) =>
				this.database
					.prepare(
						`INSERT INTO ai_usage_records (id, tenant_id, operation, model_id, consultation_id, question_id, input_units, output_units, created_at)
						VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
					)
					.bind(
						row.id,
						row.tenantId,
						row.operation,
						row.modelId,
						row.questionId,
						row.inputUnits,
						row.outputUnits,
						row.createdAt,
					),
			),
		];
		await this.database.batch(statements);
	}

	async listCandidates(tenantId: string): Promise<EvidenceCandidate[]> {
		return listCandidatesFrom(this.database, tenantId, null);
	}

	async findConsultationPassage(
		tenantId: string,
		passageId: string,
	): Promise<ConsultationPassageSource | null> {
		const row = await this.database
			.prepare(`${CONSULTATION_PASSAGE_SOURCE_SQL}
				WHERE p.id = ? AND c.tenant_id = ? AND c.purged_at IS NULL`)
			.bind(passageId, tenantId)
			.first<BatchConsultationPassageRow>();
		if (!row) return null;
		const capture =
			row.capture_recording_id === null ||
			row.capture_sequence === null ||
			row.capture_offset_ms === null
				? null
				: {
						recording_id: row.capture_recording_id,
						sequence: row.capture_sequence,
						offset_ms: row.capture_offset_ms,
					};
		return consultationSourceOf(row, capture);
	}

	async findReferencePassage(
		tenantId: string,
		passageId: string,
	): Promise<ReferencePassageSource | null> {
		const row = await this.database
			.prepare(
				`SELECT p.id AS passage_id, d.id AS reference_document_id, d.name, d.organization_id,
					d.shared_to_child_organizations, p.sequence, p.text AS quote, d.version, d.issuing_department, d.last_updated_at, d.url, p.heading, d.document_kind AS document_kind, ${DOCUMENT_CURRENT_VERSION_SQL} AS is_current_version
				FROM reference_document_passages p
				JOIN reference_documents d ON d.id = p.reference_document_id
				WHERE p.id = ? AND d.tenant_id = ?`,
			)
			.bind(passageId, tenantId)
			.first<ReferencePassageRow>();
		if (!row) return null;
		return referenceSourceOf(row);
	}

	async findAnswers(
		questionIds: readonly string[],
	): Promise<Map<string, StoredQuestionAnswer>> {
		const answers = new Map<string, StoredQuestionAnswer>();
		if (questionIds.length === 0) return answers;
		const ids = JSON.stringify(questionIds);
		const { results } = await this.database
			.prepare(
				`SELECT a.question_id, a.status, a.answer_text, a.model_id, a.answered_at,
					c.kind, c.passage_id, c.rank, c.score
				FROM question_answers a
				LEFT JOIN (
					SELECT question_id, 'consultationPassage' AS kind, passage_id, rank, score
					FROM question_answer_consultation_passages WHERE question_id IN (SELECT value FROM json_each(?))
					UNION ALL
					SELECT question_id, 'referenceDocumentPassage' AS kind, passage_id, rank, score
					FROM question_answer_reference_passages WHERE question_id IN (SELECT value FROM json_each(?))
				) c ON c.question_id = a.question_id
				WHERE a.question_id IN (SELECT value FROM json_each(?))
				ORDER BY a.question_id, c.rank`,
			)
			.bind(ids, ids, ids)
			.all<AnswerWithCitationRow>();
		for (const row of results) {
			let stored = answers.get(row.question_id);
			if (stored === undefined) {
				stored = {
					answer: {
						questionId: row.question_id,
						status: row.status,
						answerText: row.answer_text,
						modelId: row.model_id,
						answeredAt: row.answered_at,
					},
					citations: [],
				};
				answers.set(row.question_id, stored);
			}
			if (row.kind !== null && row.passage_id !== null)
				stored.citations.push({
					kind: row.kind,
					passageId: row.passage_id,
					rank: row.rank ?? 0,
					score: row.score ?? 0,
				});
		}
		return answers;
	}

	async findCitationSources(
		tenantId: string,
		citations: readonly CitationRef[],
	): Promise<CitationSources> {
		const consultationIds = JSON.stringify([
			...new Set(
				citations
					.filter((c) => c.kind === "consultationPassage")
					.map((c) => c.passageId),
			),
		]);
		const referenceIds = JSON.stringify([
			...new Set(
				citations
					.filter((c) => c.kind === "referenceDocumentPassage")
					.map((c) => c.passageId),
			),
		]);
		const consultationPassages = new Map<string, ConsultationPassageSource>();
		const referencePassages = new Map<string, ReferencePassageSource>();
		if (consultationIds !== "[]") {
			const { results } = await this.database
				.prepare(
					`${CONSULTATION_PASSAGE_SOURCE_SQL}
				WHERE p.id IN (SELECT value FROM json_each(?)) AND c.tenant_id = ? AND c.purged_at IS NULL`,
				)
				.bind(consultationIds, tenantId)
				.all<BatchConsultationPassageRow>();
			for (const row of results) {
				const capture =
					row.capture_recording_id === null ||
					row.capture_sequence === null ||
					row.capture_offset_ms === null
						? null
						: {
								recording_id: row.capture_recording_id,
								sequence: row.capture_sequence,
								offset_ms: row.capture_offset_ms,
							};
				consultationPassages.set(
					row.passage_id,
					consultationSourceOf(row, capture),
				);
			}
		}
		if (referenceIds !== "[]") {
			const { results } = await this.database
				.prepare(
					`SELECT p.id AS passage_id, d.id AS reference_document_id, d.name, d.organization_id,
					d.shared_to_child_organizations, p.sequence, p.text AS quote, d.version, d.issuing_department, d.last_updated_at, d.url, p.heading, d.document_kind AS document_kind, ${DOCUMENT_CURRENT_VERSION_SQL} AS is_current_version
				FROM reference_document_passages p
				JOIN reference_documents d ON d.id = p.reference_document_id
				WHERE p.id IN (SELECT value FROM json_each(?)) AND d.tenant_id = ?`,
				)
				.bind(referenceIds, tenantId)
				.all<ReferencePassageRow>();
			for (const row of results)
				referencePassages.set(row.passage_id, referenceSourceOf(row));
		}
		return { consultationPassages, referencePassages };
	}
}

export function createD1QuestionRepositories(
	database: D1BatchDatabase,
	index?: EvidenceVectorIndex,
) {
	const repository = new D1QuestionRepository(database);
	const search = new D1EvidenceCandidateSearch(database, index);
	return {
		questions: repository,
		evidence: Object.assign(repository, {
			searchCandidates: (
				tenantId: string,
				caller: QuestionCaller,
				queryVector: number[],
			) => search.searchCandidates(tenantId, caller, queryVector),
		}),
	};
}

const candidateIdFilter = (passageIds: readonly string[] | null): string =>
	passageIds === null
		? ""
		: ` AND p.id IN (${inListPlaceholders(passageIds.length)})`;

const vectorFields = (json: string): { vector?: number[] } =>
	json === "" ? {} : { vector: parseVector(json) };

/**
 * Reads evidence candidates with their current D1 state. With passageIds
 * null every candidate of the tenant is read; otherwise only the named
 * passages are read, and the state rule (confirmed, valid, not purged) is the
 * same in both cases.
 */
export async function listCandidatesFrom(
	database: D1RepositoryDatabase,
	tenantId: string,
	passageIds: readonly string[] | null,
): Promise<EvidenceCandidate[]> {
	const ids = passageIds ?? [];
	const filter = candidateIdFilter(passageIds);
	const { results } = await database
		.prepare(
			`SELECT 'consultationPassage' AS kind, p.id AS passage_id, c.id AS parent_id, c.title AS parent_name,
				c.organization_id, c.assignee_user_id, NULL AS shared_to_child_organizations,
				c.scheduled_at AS recorded_at, p.masked_text AS text, e.vector_json,
				speaker.id AS speaker_user_id, speaker.experience_start_year, reviewer.id AS confirmed_by_user_id, NULL AS document_kind, NULL AS is_current_version
			FROM consultation_passage_embeddings e
			JOIN consultation_passages p ON p.id = e.passage_id
			JOIN consultations c ON c.id = p.consultation_id
			LEFT JOIN users speaker ON speaker.id = p.speaker_user_id AND speaker.tenant_id = c.tenant_id
			LEFT JOIN users reviewer ON reviewer.id = c.confirmed_by_user_id AND reviewer.tenant_id = c.tenant_id
			WHERE c.tenant_id = ? AND c.status = 'confirmed' AND c.purged_at IS NULL${filter}
			UNION ALL
			SELECT 'referenceDocumentPassage' AS kind, p.id AS passage_id, d.id AS parent_id, d.name AS parent_name,
				d.organization_id, NULL AS assignee_user_id, d.shared_to_child_organizations,
				d.created_at AS recorded_at, p.text AS text, e.vector_json,
				NULL AS speaker_user_id, NULL AS experience_start_year, NULL AS confirmed_by_user_id, d.document_kind AS document_kind, ${DOCUMENT_CURRENT_VERSION_SQL} AS is_current_version
			FROM reference_document_passage_embeddings e
			JOIN reference_document_passages p ON p.id = e.passage_id
			JOIN reference_documents d ON d.id = p.reference_document_id
			WHERE d.tenant_id = ? AND d.status = 'valid'${filter}`,
		)
		.bind(tenantId, ...ids, tenantId, ...ids)
		.all<CandidateRow>();

	return results.map((row): EvidenceCandidate => {
		if (row.kind === "consultationPassage") {
			if (row.assignee_user_id === null)
				throw new Error(
					`consultation passage ${row.passage_id} has no assignee`,
				);
			return {
				kind: "consultationPassage",
				passageId: row.passage_id,
				consultationId: row.parent_id,
				consultationTitle: row.parent_name,
				organizationId: row.organization_id,
				assigneeUserId: row.assignee_user_id,
				parentId: row.parent_id,
				recordedAt: row.recorded_at,
				text: row.text,
				...vectorFields(row.vector_json),
				trustSource: {
					kind: "statement",
					experienceYears: experienceYearsAt(
						row.experience_start_year,
						row.recorded_at,
					),
					speakerUserId: row.speaker_user_id,
					confirmedByUserId: row.confirmed_by_user_id,
				},
			};
		}
		return {
			kind: "referenceDocumentPassage",
			passageId: row.passage_id,
			referenceDocumentId: row.parent_id,
			name: row.parent_name,
			organizationId: row.organization_id,
			sharedToChildOrganizations: row.shared_to_child_organizations === 1,
			parentId: row.parent_id,
			recordedAt: row.recorded_at,
			text: row.text,
			...vectorFields(row.vector_json),
			trustSource: {
				kind: "document",
				isCurrentVersion: currentVersionOf(row.is_current_version),
				isOfficial: isOfficialDocumentKind(row.document_kind),
			},
		};
	});
}
