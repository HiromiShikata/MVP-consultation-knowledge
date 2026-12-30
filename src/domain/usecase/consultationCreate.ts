import type {
	CaptureSource,
	Consultation,
	ConsultationParticipant,
	Microphone,
} from "../consultation/types";
import type { ConsultationManagementRepositories } from "./consultationManagementPorts";

export type ConsultationCreateRequest = {
	title: string;
	scheduledAt: string | null;
	assigneeUserId: string;
	organizationId: string;
	referenceDocumentIds: string[];
	participantNames: string[];
	plannedMicrophone: Microphone;
	plannedCaptureSource: CaptureSource;
};

export type ConsultationCreateRequestResult =
	| { ok: true; request: ConsultationCreateRequest }
	| { ok: false; reason: "invalidRequest" | "duplicateParticipantName" };

const characterCount = (value: string) => Array.from(value).length;

const isNonEmptyString = (value: unknown): value is string =>
	typeof value === "string" && value.length > 0;

const isBetween = (value: string, min: number, max: number) =>
	characterCount(value) >= min && characterCount(value) <= max;

const MICROPHONES: readonly Microphone[] = ["builtin", "external"];
const CAPTURE_SOURCES: readonly CaptureSource[] = ["fullScreen", "window"];

export function parseConsultationCreateRequest(
	body: unknown,
): ConsultationCreateRequestResult {
	const invalid = { ok: false as const, reason: "invalidRequest" as const };
	if (typeof body !== "object" || body === null) return invalid;
	const record = body as Record<string, unknown>;
	const { title, scheduledAt, assigneeUserId, organizationId } = record;
	if (typeof title !== "string" || !isBetween(title, 1, 100)) return invalid;
	if (scheduledAt !== undefined && scheduledAt !== null) {
		if (
			typeof scheduledAt !== "string" ||
			Number.isNaN(Date.parse(scheduledAt))
		)
			return invalid;
	}
	if (!isNonEmptyString(assigneeUserId) || !isNonEmptyString(organizationId))
		return invalid;

	const documentIds = record.referenceDocumentIds ?? [];
	if (
		!Array.isArray(documentIds) ||
		documentIds.length > 10 ||
		!documentIds.every(isNonEmptyString) ||
		new Set(documentIds).size !== documentIds.length
	)
		return invalid;

	const participants = record.participants;
	if (
		!Array.isArray(participants) ||
		participants.length < 1 ||
		participants.length > 10
	)
		return invalid;
	const names: string[] = [];
	for (const participant of participants) {
		if (typeof participant !== "object" || participant === null) return invalid;
		const displayName = (participant as Record<string, unknown>).displayName;
		if (typeof displayName !== "string" || !isBetween(displayName, 1, 50))
			return invalid;
		names.push(displayName);
	}
	if (new Set(names).size !== names.length)
		return { ok: false, reason: "duplicateParticipantName" };

	const plannedMicrophone = record.plannedMicrophone ?? "builtin";
	const plannedCaptureSource = record.plannedCaptureSource ?? "fullScreen";
	if (!MICROPHONES.includes(plannedMicrophone as Microphone)) return invalid;
	if (!CAPTURE_SOURCES.includes(plannedCaptureSource as CaptureSource))
		return invalid;

	return {
		ok: true,
		request: {
			title,
			scheduledAt: typeof scheduledAt === "string" ? scheduledAt : null,
			assigneeUserId,
			organizationId,
			referenceDocumentIds: documentIds,
			participantNames: names,
			plannedMicrophone: plannedMicrophone as Microphone,
			plannedCaptureSource: plannedCaptureSource as CaptureSource,
		},
	};
}

export type ConsultationCreateResult =
	| {
			ok: true;
			consultation: Consultation;
			participants: ConsultationParticipant[];
	  }
	| { ok: false; reason: "notFound" };

export async function ConsultationCreate(
	repositories: Pick<
		ConsultationManagementRepositories,
		"consultations" | "participants"
	>,
	input: {
		tenantId: string;
		actorUserId: string;
		nowIso: string;
		retentionDays: number;
		request: ConsultationCreateRequest;
		newConsultationId: string;
		newParticipantId: () => string;
		assignee: { id: string; canRecord: boolean } | null;
		organizationExists: boolean;
		visibleReferenceDocumentIds: string[];
	},
): Promise<ConsultationCreateResult> {
	const { request } = input;
	const assigneeOk =
		input.assignee !== null &&
		input.assignee.id === request.assigneeUserId &&
		input.assignee.canRecord;
	const documentsOk = request.referenceDocumentIds.every((id) =>
		input.visibleReferenceDocumentIds.includes(id),
	);
	if (!assigneeOk || !input.organizationExists || !documentsOk)
		return { ok: false, reason: "notFound" };

	const createdAt = input.nowIso;
	const retentionUntilAt = new Date(
		Date.parse(createdAt) + input.retentionDays * 24 * 60 * 60 * 1000,
	).toISOString();
	const consultation: Consultation = {
		id: input.newConsultationId,
		tenantId: input.tenantId,
		organizationId: request.organizationId,
		assigneeUserId: request.assigneeUserId,
		title: request.title,
		scheduledAt: request.scheduledAt ?? createdAt,
		plannedMicrophone: request.plannedMicrophone,
		plannedCaptureSource: request.plannedCaptureSource,
		status: "registered",
		failureCode: null,
		createdByUserId: input.actorUserId,
		createdAt,
		retentionUntilAt,
		confirmedAt: null,
		confirmedByUserId: null,
		purgedAt: null,
	};
	const participants: ConsultationParticipant[] = request.participantNames.map(
		(displayName, index) => ({
			id: input.newParticipantId(),
			consultationId: consultation.id,
			displayName,
			position: index + 1,
		}),
	);
	await repositories.consultations.insert(
		consultation,
		request.referenceDocumentIds,
	);
	await repositories.participants.insert(participants);
	return { ok: true, consultation, participants };
}
