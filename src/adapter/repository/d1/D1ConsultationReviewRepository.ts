import type {
	ConsultationPassage,
	ConsultationPassageMask,
	ConsultationSummary,
	MaskKind,
	SpeakerRef,
} from "../../../domain/consultation/types";
import type { AiUsageRow } from "../../../adapter/ai/workersAiNeuronBudget";
import type { PassageEmbeddingRow } from "../../../domain/usecase/consultationTranscription";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

export type D1BatchDatabase = D1RepositoryDatabase & {
	batch(statements: D1RepositoryStatement[]): Promise<unknown>;
};

type PassageRow = {
	id: string;
	consultation_id: string;
	recording_id: string;
	sequence: number;
	start_ms: number;
	end_ms: number;
	text: string;
	masked_text: string;
	speaker_kind: "participant" | "staff" | null;
	speaker_participant_id: string | null;
	speaker_user_id: string | null;
	addressee_user_id: string | null;
	addressee_participant_id: string | null;
	expert_note: string | null;
};

const mapSpeaker = (row: PassageRow): SpeakerRef | null => {
	if (row.speaker_kind === "participant" && row.speaker_participant_id !== null)
		return { kind: "participant", participantId: row.speaker_participant_id };
	if (row.speaker_kind === "staff" && row.speaker_user_id !== null)
		return { kind: "staff", userId: row.speaker_user_id };
	return null;
};

const mapPassage = (row: PassageRow): ConsultationPassage => ({
	id: row.id,
	consultationId: row.consultation_id,
	recordingId: row.recording_id,
	sequence: row.sequence,
	startMs: row.start_ms,
	endMs: row.end_ms,
	text: row.text,
	maskedText: row.masked_text,
	speaker: mapSpeaker(row),
	addresseeUserId: row.addressee_user_id ?? null,
	addresseeParticipantId: row.addressee_participant_id ?? null,
	expertNote: row.expert_note,
});

const PASSAGE_COLUMNS =
	"id,consultation_id,recording_id,sequence,start_ms,end_ms,text,masked_text,speaker_kind,speaker_participant_id,speaker_user_id,expert_note,addressee_user_id,addressee_participant_id";

export class D1ConsultationPassageRepository {
	constructor(private readonly database: D1BatchDatabase) {}

	async findById(
		consultationId: string,
		passageId: string,
	): Promise<ConsultationPassage | null> {
		const row = await this.database
			.prepare(
				`SELECT ${PASSAGE_COLUMNS} FROM consultation_passages WHERE consultation_id = ? AND id = ?`,
			)
			.bind(consultationId, passageId)
			.first<PassageRow>();
		return row == null ? null : mapPassage(row);
	}

	async listByConsultation(
		consultationId: string,
		limit: number,
		offset: number,
	) {
		const countRow = await this.database
			.prepare(
				"SELECT COUNT(*) AS total FROM consultation_passages WHERE consultation_id = ?",
			)
			.bind(consultationId)
			.first<{ total: number }>();
		const rows = await this.database
			.prepare(
				`SELECT ${PASSAGE_COLUMNS} FROM consultation_passages WHERE consultation_id = ? ORDER BY sequence LIMIT ? OFFSET ?`,
			)
			.bind(consultationId, limit, offset)
			.all<PassageRow>();
		return { items: rows.results.map(mapPassage), total: countRow?.total ?? 0 };
	}

	async maxSequence(consultationId: string): Promise<number> {
		const row = await this.database
			.prepare(
				"SELECT MAX(sequence) AS max_sequence FROM consultation_passages WHERE consultation_id = ?",
			)
			.bind(consultationId)
			.first<{ max_sequence: number | null }>();
		return row?.max_sequence ?? 0;
	}

	async insertMany(rows: ConsultationPassage[]): Promise<void> {
		const statements = rows.map((row) =>
			this.database
				.prepare(
					`INSERT INTO consultation_passages (${PASSAGE_COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
				)
				.bind(
					row.id,
					row.consultationId,
					row.recordingId,
					row.sequence,
					row.startMs,
					row.endMs,
					row.text,
					row.maskedText,
					row.speaker?.kind ?? null,
					row.speaker?.kind === "participant"
						? row.speaker.participantId
						: null,
					row.speaker?.kind === "staff" ? row.speaker.userId : null,
					row.expertNote,
					row.addresseeUserId ?? null,
					row.addresseeParticipantId ?? null,
				),
		);
		if (statements.length > 0) await this.database.batch(statements);
	}

	async updateMaskedText(passageId: string, maskedText: string): Promise<void> {
		await this.database
			.prepare("UPDATE consultation_passages SET masked_text = ? WHERE id = ?")
			.bind(maskedText, passageId)
			.run();
	}

	async compareAndSetMaskedText(
		passageId: string,
		expectedMaskedText: string,
		maskedText: string,
	): Promise<boolean> {
		const updated = await this.database
			.prepare(
				"UPDATE consultation_passages SET masked_text = ? WHERE id = ? AND masked_text = ? RETURNING id",
			)
			.bind(maskedText, passageId, expectedMaskedText)
			.first<{ id: string }>();
		return updated !== null;
	}

	async updateSpeaker(
		passageId: string,
		speaker: SpeakerRef | null,
	): Promise<void> {
		await this.database
			.prepare(
				"UPDATE consultation_passages SET speaker_kind = ?, speaker_participant_id = ?, speaker_user_id = ? WHERE id = ?",
			)
			.bind(
				speaker?.kind ?? null,
				speaker?.kind === "participant" ? speaker.participantId : null,
				speaker?.kind === "staff" ? speaker.userId : null,
				passageId,
			)
			.run();
	}

	async updateAddressee(
		passageId: string,
		userId: string | null,
		participantId: string | null = null,
	): Promise<void> {
		await this.database
			.prepare(
				"UPDATE consultation_passages SET addressee_user_id = ?, addressee_participant_id = ? WHERE id = ?",
			)
			.bind(userId, participantId, passageId)
			.run();
	}

	async updateExpertNote(
		passageId: string,
		note: string | null,
	): Promise<void> {
		await this.database
			.prepare("UPDATE consultation_passages SET expert_note = ? WHERE id = ?")
			.bind(note, passageId)
			.run();
	}

	async updateTextAndMasks(
		passageId: string,
		text: string,
		maskedText: string,
		masks: ConsultationPassageMask[],
		removedMaskIds: string[],
	): Promise<void> {
		const statements = [
			this.database
				.prepare(
					"UPDATE consultation_passages SET text = ?, masked_text = ? WHERE id = ?",
				)
				.bind(text, maskedText, passageId),
			...masks.map((mask) =>
				this.database
					.prepare(
						"UPDATE consultation_passage_masks SET start_char = ?, end_char = ? WHERE id = ? AND passage_id = ?",
					)
					.bind(mask.startChar, mask.endChar, mask.id, passageId),
			),
			...removedMaskIds.map((maskId) =>
				this.database
					.prepare(
						"DELETE FROM consultation_passage_masks WHERE id = ? AND passage_id = ?",
					)
					.bind(maskId, passageId),
			),
		];
		await this.database.batch(statements);
	}
}

type MaskRow = {
	id: string;
	passage_id: string;
	start_char: number;
	end_char: number;
	kind: MaskKind;
	source: "ai" | "manual";
	decision: "proposed" | "accepted" | "rejected";
};

export class D1ConsultationPassageMaskRepository {
	constructor(private readonly database: D1BatchDatabase) {}

	async findById(
		consultationId: string,
		maskId: string,
	): Promise<ConsultationPassageMask | null> {
		const row = await this.database
			.prepare(
				"SELECT m.id,m.passage_id,m.start_char,m.end_char,m.kind,m.source,m.decision FROM consultation_passage_masks m JOIN consultation_passages p ON p.id = m.passage_id WHERE p.consultation_id = ? AND m.id = ?",
			)
			.bind(consultationId, maskId)
			.first<MaskRow>();
		return row == null ? null : maskOf(row);
	}

	async listByConsultation(
		consultationId: string,
	): Promise<ConsultationPassageMask[]> {
		const rows = await this.database
			.prepare(
				`SELECT m.id,m.passage_id,m.start_char,m.end_char,m.kind,m.source,m.decision FROM consultation_passage_masks m JOIN consultation_passages p ON p.id = m.passage_id WHERE p.consultation_id = ? ORDER BY p.sequence, m.start_char`,
			)
			.bind(consultationId)
			.all<MaskRow>();
		return rows.results.map(maskOf);
	}

	async insertMany(rows: ConsultationPassageMask[]): Promise<void> {
		const statements = rows.map((row) =>
			this.database
				.prepare(
					"INSERT INTO consultation_passage_masks (id,passage_id,start_char,end_char,kind,source,decision) VALUES (?,?,?,?,?,?,?)",
				)
				.bind(
					row.id,
					row.passageId,
					row.startChar,
					row.endChar,
					row.kind,
					row.source,
					row.decision,
				),
		);
		if (statements.length > 0) await this.database.batch(statements);
	}

	async updateDecision(
		maskId: string,
		decision: ConsultationPassageMask["decision"],
	): Promise<void> {
		await this.database
			.prepare(
				"UPDATE consultation_passage_masks SET decision = ? WHERE id = ?",
			)
			.bind(decision, maskId)
			.run();
	}
}

const maskOf = (row: MaskRow): ConsultationPassageMask => ({
	id: row.id,
	passageId: row.passage_id,
	startChar: row.start_char,
	endChar: row.end_char,
	kind: row.kind,
	source: row.source,
	decision: row.decision,
});

type SummaryRow = {
	consultation_id: string;
	desire_text: string;
	decision_text: string;
	decision_reason_text: string;
	next_action_text: string;
	source: "ai" | "staff";
	updated_by_user_id: string | null;
	updated_at: string;
};

export class D1ConsultationSummaryRepository {
	constructor(private readonly database: D1RepositoryDatabase) {}

	async find(consultationId: string): Promise<ConsultationSummary | null> {
		const row = await this.database
			.prepare(
				"SELECT consultation_id,desire_text,decision_text,decision_reason_text,next_action_text,source,updated_by_user_id,updated_at FROM consultation_summaries WHERE consultation_id = ?",
			)
			.bind(consultationId)
			.first<SummaryRow>();
		if (row === null) return null;
		return {
			consultationId: row.consultation_id,
			desireText: row.desire_text,
			decisionText: row.decision_text,
			decisionReasonText: row.decision_reason_text,
			nextActionText: row.next_action_text,
			source: row.source,
			updatedByUserId: row.updated_by_user_id,
			updatedAt: row.updated_at,
		};
	}

	async upsert(row: ConsultationSummary): Promise<void> {
		await this.database
			.prepare(
				"INSERT INTO consultation_summaries (consultation_id,desire_text,decision_text,decision_reason_text,next_action_text,source,updated_by_user_id,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(consultation_id) DO UPDATE SET desire_text=excluded.desire_text,decision_text=excluded.decision_text,decision_reason_text=excluded.decision_reason_text,next_action_text=excluded.next_action_text,source=excluded.source,updated_by_user_id=excluded.updated_by_user_id,updated_at=excluded.updated_at",
			)
			.bind(
				row.consultationId,
				row.desireText,
				row.decisionText,
				row.decisionReasonText,
				row.nextActionText,
				row.source,
				row.updatedByUserId,
				row.updatedAt,
			)
			.run();
	}
}

export class D1ConsultationPassageEmbeddingRepository {
	constructor(private readonly database: D1BatchDatabase) {}

	async insertMany(rows: PassageEmbeddingRow[]): Promise<void> {
		const statements = rows.map((row) =>
			this.database
				.prepare(
					"INSERT INTO consultation_passage_embeddings (passage_id,consultation_id,model_id,vector_json) VALUES (?,?,?,?) ON CONFLICT(passage_id) DO UPDATE SET model_id=excluded.model_id,vector_json=excluded.vector_json",
				)
				.bind(
					row.passageId,
					row.consultationId,
					row.modelId,
					JSON.stringify(row.vector),
				),
		);
		if (statements.length > 0) await this.database.batch(statements);
	}
}

export class D1AiUsageRepository {
	constructor(private readonly database: D1RepositoryDatabase) {}

	async record(row: {
		id: string;
		tenantId: string;
		operation: AiUsageRow["operation"];
		modelId: string;
		consultationId: string | null;
		questionId: string | null;
		inputUnits: number;
		outputUnits: number;
		createdAt: string;
	}): Promise<void> {
		await this.database
			.prepare(
				"INSERT INTO ai_usage_records (id,tenant_id,operation,model_id,consultation_id,question_id,input_units,output_units,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
			)
			.bind(
				row.id,
				row.tenantId,
				row.operation,
				row.modelId,
				row.consultationId,
				row.questionId,
				row.inputUnits,
				row.outputUnits,
				row.createdAt,
			)
			.run();
	}

	async listWorkersAiUsageSince(sinceIso: string): Promise<AiUsageRow[]> {
		const rows = await this.database
			.prepare(
				"SELECT operation,input_units,output_units FROM ai_usage_records WHERE created_at >= ? AND model_id NOT LIKE 'fixture:%'",
			)
			.bind(sinceIso)
			.all<{
				operation: AiUsageRow["operation"];
				input_units: number;
				output_units: number;
			}>();
		return rows.results.map((row) => ({
			operation: row.operation,
			inputUnits: row.input_units,
			outputUnits: row.output_units,
		}));
	}
}
