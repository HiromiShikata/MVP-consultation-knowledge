import type {
	CaptureSource,
	Consultation,
	ConsultationConsent,
	ConsultationFailureCode,
	ConsultationParticipant,
	ConsultationRecording,
	ConsultationStatus,
	ConsultationSummary,
	Microphone,
	PrivacyNoticeItem,
	PrivacyNoticeVersion,
	ReferenceDocument,
} from "../../domain/consultation/types";
import type { ConsultationListRow } from "../../domain/usecase/consultationList";
import type {
	ConsultationManagementRepositories,
	ConsultationObjectKeys,
	ConsultationPassageCounts,
	ConsultationStatusPatch,
	RecentQuestion,
	StaleRecording,
} from "../../domain/usecase/consultationManagementPorts";
import type { D1RepositoryDatabase } from "./d1/D1RepositoryDatabase";

type ConsultationRow = {
	id: string;
	tenant_id: string;
	organization_id: string;
	assignee_user_id: string;
	title: string;
	scheduled_at: string;
	planned_microphone: Microphone;
	planned_capture_source: CaptureSource;
	status: ConsultationStatus;
	failure_code: ConsultationFailureCode | null;
	created_by_user_id: string;
	created_at: string;
	retention_until_at: string;
	confirmed_at: string | null;
	confirmed_by_user_id: string | null;
	purged_at: string | null;
};

type ListRowRecord = ConsultationRow & {
	assignee_name: string;
	organization_name: string;
	duration_ms: number | null;
};

type RecordingRow = {
	id: string;
	consultation_id: string;
	source: ConsultationRecording["source"];
	status: ConsultationRecording["status"];
	microphone: Microphone | null;
	capture_source: CaptureSource | null;
	started_at: string;
	last_received_at: string;
	ended_at: string | null;
	duration_ms: number | null;
};

type ParticipantRow = {
	id: string;
	consultation_id: string;
	display_name: string;
	position: number;
};

type ConsentRow = {
	participant_id: string;
	decision: ConsultationConsent["decision"];
	privacy_notice_version_id: string;
	decided_by_user_id: string;
	decided_at: string;
};

const consultationOf = (row: ConsultationRow): Consultation => ({
	id: row.id,
	tenantId: row.tenant_id,
	organizationId: row.organization_id,
	assigneeUserId: row.assignee_user_id,
	title: row.title,
	scheduledAt: row.scheduled_at,
	plannedMicrophone: row.planned_microphone,
	plannedCaptureSource: row.planned_capture_source,
	status: row.status,
	failureCode: row.failure_code,
	createdByUserId: row.created_by_user_id,
	createdAt: row.created_at,
	retentionUntilAt: row.retention_until_at,
	confirmedAt: row.confirmed_at,
	confirmedByUserId: row.confirmed_by_user_id,
	purgedAt: row.purged_at,
});

const recordingOf = (row: RecordingRow): ConsultationRecording => ({
	id: row.id,
	consultationId: row.consultation_id,
	source: row.source,
	status: row.status,
	microphone: row.microphone,
	captureSource: row.capture_source,
	startedAt: row.started_at,
	lastReceivedAt: row.last_received_at,
	endedAt: row.ended_at,
	durationMs: row.duration_ms,
});

const participantOf = (row: ParticipantRow): ConsultationParticipant => ({
	id: row.id,
	consultationId: row.consultation_id,
	displayName: row.display_name,
	position: row.position,
});

const consentOf = (row: ConsentRow): ConsultationConsent => ({
	participantId: row.participant_id,
	decision: row.decision,
	privacyNoticeVersionId: row.privacy_notice_version_id,
	decidedByUserId: row.decided_by_user_id,
	decidedAt: row.decided_at,
});

const referenceDocumentOf = (row: ReferenceDocumentRow): ReferenceDocument => ({
	id: row.id,
	tenantId: row.tenant_id,
	organizationId: row.organization_id,
	name: row.name,
	kind: row.kind,
	sharedToChildOrganizations: row.shared_to_child_organizations === 1,
	status: row.status,
	contentType: row.content_type,
	createdByUserId: row.created_by_user_id,
	createdAt: row.created_at,
	updatedAt: row.updated_at,
});

type ReferenceDocumentRow = {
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

type SummaryRow = {
	consultation_id: string;
	desire_text: string;
	decision_text: string;
	decision_reason_text: string;
	next_action_text: string;
	source: ConsultationSummary["source"];
	updated_by_user_id: string | null;
	updated_at: string;
};

export class D1ConsultationRepository
	implements ConsultationManagementRepositories
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	readonly tenants = {
		findById: async (id: string) =>
			this.db
				.prepare(
					"SELECT id, consultation_retention_days FROM tenants WHERE id = ?",
				)
				.bind(id)
				.first<{ id: string; consultation_retention_days: number }>()
				.then((row) =>
					row === null
						? null
						: {
								id: row.id,
								consultationRetentionDays: row.consultation_retention_days,
							},
				),
	};

	readonly privacyNotices = {
		findLatest: async (tenantId: string) =>
			this.db
				.prepare(
					"SELECT * FROM privacy_notice_versions WHERE tenant_id = ? ORDER BY version DESC LIMIT 1",
				)
				.bind(tenantId)
				.first<PrivacyNoticeRow>()
				.then((row) => (row === null ? null : privacyNoticeOf(row))),
		findById: async (id: string) =>
			this.db
				.prepare("SELECT * FROM privacy_notice_versions WHERE id = ?")
				.bind(id)
				.first<PrivacyNoticeRow>()
				.then((row) => (row === null ? null : privacyNoticeOf(row))),
	};

	readonly consultations = {
		findById: async (tenantId: string, id: string) =>
			this.db
				.prepare("SELECT * FROM consultations WHERE tenant_id = ? AND id = ?")
				.bind(tenantId, id)
				.first<ConsultationRow>()
				.then((row) => (row === null ? null : consultationOf(row))),
		insert: async (row: Consultation, referenceDocumentIds: string[]) => {
			await this.db
				.prepare(
					`INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at,
					  planned_microphone, planned_capture_source, status, failure_code, created_by_user_id, created_at,
					  retention_until_at, confirmed_at, confirmed_by_user_id, purged_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					row.id,
					row.tenantId,
					row.organizationId,
					row.assigneeUserId,
					row.title,
					row.scheduledAt,
					row.plannedMicrophone,
					row.plannedCaptureSource,
					row.status,
					row.failureCode,
					row.createdByUserId,
					row.createdAt,
					row.retentionUntilAt,
					row.confirmedAt,
					row.confirmedByUserId,
					row.purgedAt,
				)
				.run();
			for (const referenceDocumentId of referenceDocumentIds)
				await this.db
					.prepare(
						"INSERT INTO consultation_reference_documents (consultation_id, reference_document_id) VALUES (?, ?)",
					)
					.bind(row.id, referenceDocumentId)
					.run();
		},
		updateStatus: async (
			tenantId: string,
			id: string,
			patch: ConsultationStatusPatch,
		) => {
			const assignments: string[] = [];
			const values: unknown[] = [];
			const columns: Record<keyof ConsultationStatusPatch, string> = {
				status: "status",
				failureCode: "failure_code",
				confirmedAt: "confirmed_at",
				confirmedByUserId: "confirmed_by_user_id",
			};
			for (const key of Object.keys(
				patch,
			) as (keyof ConsultationStatusPatch)[]) {
				assignments.push(`${columns[key]} = ?`);
				values.push(patch[key] ?? null);
			}
			if (assignments.length === 0) return;
			await this.db
				.prepare(
					`UPDATE consultations SET ${assignments.join(", ")} WHERE tenant_id = ? AND id = ?`,
				)
				.bind(...values, tenantId, id)
				.run();
		},
		listRowsByTenant: async (
			tenantId: string,
		): Promise<ConsultationListRow[]> => {
			const { results } = await this.db
				.prepare(
					`SELECT c.*, u.name AS assignee_name, o.name AS organization_name,
					   (SELECT r.duration_ms FROM consultation_recordings r
					     WHERE r.consultation_id = c.id AND r.status = 'saved'
					     ORDER BY r.started_at DESC LIMIT 1) AS duration_ms
					 FROM consultations c
					 JOIN users u ON u.id = c.assignee_user_id
					 JOIN organizations o ON o.id = c.organization_id
					 WHERE c.tenant_id = ?`,
				)
				.bind(tenantId)
				.all<ListRowRecord>();
			return results.map((row) => ({
				consultation: consultationOf(row),
				assigneeName: row.assignee_name,
				organizationName: row.organization_name,
				durationMs: row.duration_ms,
			}));
		},
		listExpiredObjectKeys: async (
			tenantId: string,
			nowIso: string,
		): Promise<ConsultationObjectKeys[]> => {
			const { results } = await this.db
				.prepare(
					"SELECT id FROM consultations WHERE tenant_id = ? AND purged_at IS NULL AND retention_until_at <= ?",
				)
				.bind(tenantId, nowIso)
				.all<{ id: string }>();
			const expired: ConsultationObjectKeys[] = [];
			for (const { id } of results) {
				const chunks = await this.db
					.prepare(
						`SELECT ch.object_key AS key FROM consultation_recording_chunks ch
						 JOIN consultation_recordings r ON r.id = ch.recording_id WHERE r.consultation_id = ?`,
					)
					.bind(id)
					.all<{ key: string }>();
				const screens = await this.db
					.prepare(
						`SELECT s.object_key AS key FROM consultation_screen_captures s
						 JOIN consultation_recordings r ON r.id = s.recording_id WHERE r.consultation_id = ?`,
					)
					.bind(id)
					.all<{ key: string }>();
				expired.push({
					consultationId: id,
					objectKeys: [...chunks.results, ...screens.results].map(
						(row) => row.key,
					),
				});
			}
			return expired;
		},
		countPassages: async (
			consultationId: string,
		): Promise<ConsultationPassageCounts> => {
			const totals = await this.db
				.prepare(
					`SELECT COUNT(*) AS passages,
					   SUM(CASE WHEN speaker_kind IS NULL THEN 1 ELSE 0 END) AS without_speaker
					 FROM consultation_passages WHERE consultation_id = ?`,
				)
				.bind(consultationId)
				.first<{ passages: number; without_speaker: number | null }>();
			const proposed = await this.db
				.prepare(
					`SELECT COUNT(*) AS proposed FROM consultation_passage_masks m
					 JOIN consultation_passages p ON p.id = m.passage_id
					 WHERE p.consultation_id = ? AND m.decision = 'proposed'`,
				)
				.bind(consultationId)
				.first<{ proposed: number }>();
			return {
				passages: totals?.passages ?? 0,
				passagesWithoutSpeaker: totals?.without_speaker ?? 0,
				proposedMasks: proposed?.proposed ?? 0,
			};
		},
		purgeByIds: async (
			tenantId: string,
			consultationIds: string[],
			purgedAtIso: string,
		) => {
			for (const consultationId of consultationIds) {
				await this.purgeOne(tenantId, consultationId, purgedAtIso);
			}
		},
	};

	private async purgeOne(
		tenantId: string,
		consultationId: string,
		purgedAtIso: string,
	) {
		const answers = await this.db
			.prepare(
				`SELECT DISTINCT question_id AS id FROM question_answer_consultation_passages
				 WHERE passage_id IN (SELECT id FROM consultation_passages WHERE consultation_id = ?)`,
			)
			.bind(consultationId)
			.all<{ id: string }>();
		for (const { id: questionId } of answers.results) {
			await this.db
				.prepare(
					"DELETE FROM question_answer_reference_passages WHERE question_id = ?",
				)
				.bind(questionId)
				.run();
			await this.db
				.prepare(
					"DELETE FROM question_answer_consultation_passages WHERE question_id = ?",
				)
				.bind(questionId)
				.run();
			await this.db
				.prepare("DELETE FROM question_answers WHERE question_id = ?")
				.bind(questionId)
				.run();
		}
		await this.db
			.prepare(
				"UPDATE ai_usage_records SET consultation_id = NULL WHERE consultation_id = ?",
			)
			.bind(consultationId)
			.run();
		await this.db
			.prepare(
				"DELETE FROM consultation_passage_embeddings WHERE consultation_id = ?",
			)
			.bind(consultationId)
			.run();
		await this.db
			.prepare(
				`DELETE FROM consultation_passage_masks WHERE passage_id IN
				 (SELECT id FROM consultation_passages WHERE consultation_id = ?)`,
			)
			.bind(consultationId)
			.run();
		await this.db
			.prepare("DELETE FROM consultation_passages WHERE consultation_id = ?")
			.bind(consultationId)
			.run();
		await this.db
			.prepare("DELETE FROM consultation_summaries WHERE consultation_id = ?")
			.bind(consultationId)
			.run();
		await this.db
			.prepare(
				`DELETE FROM consultation_recording_chunks WHERE recording_id IN
				 (SELECT id FROM consultation_recordings WHERE consultation_id = ?)`,
			)
			.bind(consultationId)
			.run();
		await this.db
			.prepare(
				`DELETE FROM consultation_screen_captures WHERE recording_id IN
				 (SELECT id FROM consultation_recordings WHERE consultation_id = ?)`,
			)
			.bind(consultationId)
			.run();
		await this.db
			.prepare(
				"UPDATE consultations SET purged_at = ? WHERE tenant_id = ? AND id = ?",
			)
			.bind(purgedAtIso, tenantId, consultationId)
			.run();
	}

	readonly participants = {
		listByConsultation: async (consultationId: string) =>
			this.db
				.prepare(
					"SELECT * FROM consultation_participants WHERE consultation_id = ? ORDER BY position",
				)
				.bind(consultationId)
				.all<ParticipantRow>()
				.then(({ results }) => results.map(participantOf)),
		findById: async (consultationId: string, participantId: string) =>
			this.db
				.prepare(
					"SELECT * FROM consultation_participants WHERE consultation_id = ? AND id = ?",
				)
				.bind(consultationId, participantId)
				.first<ParticipantRow>()
				.then((row) => (row === null ? null : participantOf(row))),
		insert: async (rows: ConsultationParticipant[]) => {
			for (const row of rows)
				await this.db
					.prepare(
						"INSERT INTO consultation_participants (id, consultation_id, display_name, position) VALUES (?, ?, ?, ?)",
					)
					.bind(row.id, row.consultationId, row.displayName, row.position)
					.run();
		},
		delete: async (consultationId: string, participantId: string) => {
			await this.db
				.prepare("DELETE FROM consultation_consents WHERE participant_id = ?")
				.bind(participantId)
				.run();
			await this.db
				.prepare(
					"DELETE FROM consultation_participants WHERE consultation_id = ? AND id = ?",
				)
				.bind(consultationId, participantId)
				.run();
		},
	};

	readonly consents = {
		listByConsultation: async (consultationId: string) =>
			this.db
				.prepare(
					`SELECT k.* FROM consultation_consents k
					 JOIN consultation_participants p ON p.id = k.participant_id
					 WHERE p.consultation_id = ?`,
				)
				.bind(consultationId)
				.all<ConsentRow>()
				.then(({ results }) => results.map(consentOf)),
		upsert: async (row: ConsultationConsent) => {
			await this.db
				.prepare(
					`INSERT INTO consultation_consents (participant_id, decision, privacy_notice_version_id, decided_by_user_id, decided_at)
					 VALUES (?, ?, ?, ?, ?)
					 ON CONFLICT (participant_id) DO UPDATE SET decision = excluded.decision,
					   privacy_notice_version_id = excluded.privacy_notice_version_id,
					   decided_by_user_id = excluded.decided_by_user_id, decided_at = excluded.decided_at`,
				)
				.bind(
					row.participantId,
					row.decision,
					row.privacyNoticeVersionId,
					row.decidedByUserId,
					row.decidedAt,
				)
				.run();
		},
		insertIfAbsent: async (row: ConsultationConsent) => {
			const result = await this.db
				.prepare(
					`INSERT INTO consultation_consents (participant_id, decision, privacy_notice_version_id, decided_by_user_id, decided_at)
						 VALUES (?, ?, ?, ?, ?)
						 ON CONFLICT (participant_id) DO NOTHING`,
				)
				.bind(
					row.participantId,
					row.decision,
					row.privacyNoticeVersionId,
					row.decidedByUserId,
					row.decidedAt,
				)
				.run();
			return (
				((result as { meta?: { changes?: number } }).meta?.changes ?? 0) === 1
			);
		},
	};

	readonly recordings = {
		findActive: async (consultationId: string) =>
			this.db
				.prepare(
					"SELECT * FROM consultation_recordings WHERE consultation_id = ? AND status <> 'abandoned' ORDER BY started_at DESC LIMIT 1",
				)
				.bind(consultationId)
				.first<RecordingRow>()
				.then((row) => (row === null ? null : recordingOf(row))),
		update: async (row: ConsultationRecording) => {
			await this.db
				.prepare(
					"UPDATE consultation_recordings SET status = ?, last_received_at = ?, ended_at = ?, duration_ms = ? WHERE id = ?",
				)
				.bind(
					row.status,
					row.lastReceivedAt,
					row.endedAt,
					row.durationMs,
					row.id,
				)
				.run();
		},
		listStaleRecording: async (
			cutoffIso: string,
		): Promise<StaleRecording[]> => {
			const { results } = await this.db
				.prepare(
					`SELECT r.*, c.tenant_id AS tenant_id FROM consultation_recordings r
					 JOIN consultations c ON c.id = r.consultation_id
					 WHERE r.status = 'recording' AND r.last_received_at <= ?`,
				)
				.bind(cutoffIso)
				.all<RecordingRow & { tenant_id: string }>();
			return results.map((row) => ({
				tenantId: row.tenant_id,
				consultationId: row.consultation_id,
				recording: recordingOf(row),
			}));
		},
	};

	readonly summaries = {
		find: async (consultationId: string): Promise<ConsultationSummary | null> =>
			this.db
				.prepare(
					"SELECT * FROM consultation_summaries WHERE consultation_id = ?",
				)
				.bind(consultationId)
				.first<SummaryRow>()
				.then((row) =>
					row === null
						? null
						: {
								consultationId: row.consultation_id,
								desireText: row.desire_text,
								decisionText: row.decision_text,
								decisionReasonText: row.decision_reason_text,
								nextActionText: row.next_action_text,
								source: row.source,
								updatedByUserId: row.updated_by_user_id,
								updatedAt: row.updated_at,
							},
				),
	};

	readonly referenceDocuments = {
		listByTenant: async (tenantId: string) =>
			this.db
				.prepare(
					"SELECT * FROM reference_documents WHERE tenant_id = ? ORDER BY name",
				)
				.bind(tenantId)
				.all<ReferenceDocumentRow>()
				.then(({ results }) => results.map(referenceDocumentOf)),
		findById: async (tenantId: string, id: string) =>
			this.db
				.prepare(
					"SELECT * FROM reference_documents WHERE tenant_id = ? AND id = ?",
				)
				.bind(tenantId, id)
				.first<ReferenceDocumentRow>()
				.then((row) => (row === null ? null : referenceDocumentOf(row))),
		listByConsultation: async (consultationId: string) =>
			this.db
				.prepare(
					`SELECT d.* FROM reference_documents d
					 JOIN consultation_reference_documents cd ON cd.reference_document_id = d.id
					 WHERE cd.consultation_id = ? ORDER BY d.name`,
				)
				.bind(consultationId)
				.all<ReferenceDocumentRow>()
				.then(({ results }) => results.map(referenceDocumentOf)),
	};

	readonly questions = {
		listRecentByUser: async (tenantId: string, userId: string, limit: number) =>
			this.db
				.prepare(
					`SELECT q.id AS id, q.text AS text, q.asked_at AS asked_at, a.status AS status
					 FROM questions q LEFT JOIN question_answers a ON a.question_id = q.id
					 WHERE q.tenant_id = ? AND q.asked_by_user_id = ?
					 ORDER BY q.asked_at DESC LIMIT ?`,
				)
				.bind(tenantId, userId, limit)
				.all<{
					id: string;
					text: string;
					asked_at: string;
					status: RecentQuestion["status"];
				}>()
				.then(({ results }) =>
					results.map((row) => ({
						id: row.id,
						text: row.text,
						askedAt: row.asked_at,
						status: row.status,
					})),
				),
	};
}

type PrivacyNoticeRow = {
	id: string;
	tenant_id: string;
	version: number;
	items_json: string;
	created_by_user_id: string;
	created_at: string;
};

const privacyNoticeOf = (row: PrivacyNoticeRow): PrivacyNoticeVersion => ({
	id: row.id,
	tenantId: row.tenant_id,
	version: row.version,
	items: JSON.parse(row.items_json) as PrivacyNoticeItem[],
	createdByUserId: row.created_by_user_id,
	createdAt: row.created_at,
});
