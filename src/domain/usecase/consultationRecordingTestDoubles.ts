import type {
	Consultation,
	ConsultationConsent,
	ConsultationParticipant,
	ConsultationRecording,
	ConsultationRecordingChunk,
	ConsultationScreenCapture,
} from "../consultation/types";
import type { Clock } from "./adapter-interface/repository";
import type {
	ConsultationRecordingCaller,
	ConsultationRecordingPorts,
} from "./consultationRecordingPorts";

export const RECORDING_NOW = "2026-12-28T01:00:00.000Z";
export const RECORDING_TENANT = "tenant-a";
export const RECORDING_CONSULTATION_ID = "consultation-1";
export const RECORDING_ASSIGNEE_ID = "user-assignee";

export const fixedClock: Clock = { nowIso: () => RECORDING_NOW };

export const callerAllowingAll: ConsultationRecordingCaller = {
	tenantId: RECORDING_TENANT,
	userId: RECORDING_ASSIGNEE_ID,
	canSeeOrganization: async () => true,
};

export function consultationFixture(
	overrides: Partial<Consultation> = {},
): Consultation {
	return {
		id: RECORDING_CONSULTATION_ID,
		tenantId: RECORDING_TENANT,
		organizationId: "organization-1",
		assigneeUserId: RECORDING_ASSIGNEE_ID,
		title: "開始時期・勤怠データ移行・価格相談",
		scheduledAt: "2026-12-28T00:00:00.000Z",
		plannedMicrophone: "builtin",
		plannedCaptureSource: "fullScreen",
		status: "registered",
		failureCode: null,
		createdByUserId: RECORDING_ASSIGNEE_ID,
		createdAt: "2026-12-27T00:00:00.000Z",
		retentionUntilAt: "2029-12-27T00:00:00.000Z",
		confirmedAt: null,
		confirmedByUserId: null,
		purgedAt: null,
		...overrides,
	};
}

export type RecordingPortsState = {
	consultations: Consultation[];
	participants: ConsultationParticipant[];
	consents: ConsultationConsent[];
	recordings: ConsultationRecording[];
	chunks: ConsultationRecordingChunk[];
	screenCaptures: ConsultationScreenCapture[];
	objects: Map<string, Uint8Array>;
	objectWrites: string[];
};

export function emptyRecordingState(): RecordingPortsState {
	return {
		consultations: [],
		participants: [],
		consents: [],
		recordings: [],
		chunks: [],
		screenCaptures: [],
		objects: new Map(),
		objectWrites: [],
	};
}

export function recordingPortsOf(
	state: RecordingPortsState,
): ConsultationRecordingPorts {
	const replaceOrAdd = <T>(rows: T[], row: T, same: (left: T) => boolean) => {
		const index = rows.findIndex(same);
		if (index === -1) rows.push(row);
		else rows[index] = row;
	};
	return {
		consultations: {
			findById: async (tenantId, id) =>
				state.consultations.find(
					(row) => row.tenantId === tenantId && row.id === id,
				) ?? null,
			insert: async (row) => {
				state.consultations.push(row);
			},
			updateStatus: async (tenantId, id, patch) => {
				const row = state.consultations.find(
					(item) => item.tenantId === tenantId && item.id === id,
				);
				if (row) Object.assign(row, patch);
			},
			purgeExpired: async () => [],
		},
		participants: {
			listByConsultation: async (consultationId) =>
				state.participants.filter(
					(row) => row.consultationId === consultationId,
				),
			findById: async (consultationId, participantId) =>
				state.participants.find(
					(row) =>
						row.consultationId === consultationId && row.id === participantId,
				) ?? null,
			insert: async (rows) => {
				state.participants.push(...rows);
			},
			delete: async () => {},
		},
		consents: {
			listByConsultation: async (consultationId) =>
				state.consents.filter((row) =>
					state.participants.some(
						(p) =>
							p.id === row.participantId && p.consultationId === consultationId,
					),
				),
			upsert: async (row) =>
				replaceOrAdd(
					state.consents,
					row,
					(left) => left.participantId === row.participantId,
				),
		},
		recordings: {
			findActive: async (consultationId) =>
				state.recordings.find(
					(row) =>
						row.consultationId === consultationId && row.status !== "abandoned",
				) ?? null,
			findById: async (consultationId, recordingId) =>
				state.recordings.find(
					(row) =>
						row.consultationId === consultationId && row.id === recordingId,
				) ?? null,
			insert: async (row) => {
				state.recordings.push(row);
			},
			update: async (row) =>
				replaceOrAdd(state.recordings, row, (left) => left.id === row.id),
		},
		chunks: {
			find: async (recordingId, sequence) =>
				state.chunks.find(
					(row) => row.recordingId === recordingId && row.sequence === sequence,
				) ?? null,
			listByRecording: async (recordingId) =>
				state.chunks.filter((row) => row.recordingId === recordingId),
			claim: async (row) => {
				const taken = state.chunks.some(
					(left) =>
						left.recordingId === row.recordingId &&
						left.sequence === row.sequence,
				);
				if (taken) return false;
				state.chunks.push(row);
				return true;
			},
			release: async (recordingId, sequence) => {
				const index = state.chunks.findIndex(
					(left) =>
						left.recordingId === recordingId && left.sequence === sequence,
				);
				if (index !== -1) state.chunks.splice(index, 1);
			},
			markTranscribed: async () => {},
		},
		screenCaptures: {
			find: async (recordingId, sequence) =>
				state.screenCaptures.find(
					(row) => row.recordingId === recordingId && row.sequence === sequence,
				) ?? null,
			findAtOrBefore: async (recordingId, offsetMs) =>
				state.screenCaptures
					.filter(
						(row) =>
							row.recordingId === recordingId && row.offsetMs <= offsetMs,
					)
					.sort((left, right) => right.offsetMs - left.offsetMs)[0] ?? null,
			listByRecording: async (recordingId) =>
				state.screenCaptures
					.filter((row) => row.recordingId === recordingId)
					.sort((left, right) => left.sequence - right.sequence),
			insertWithinLimits: async (row, limits) => {
				const stored = state.screenCaptures.filter(
					(left) => left.recordingId === row.recordingId,
				);
				if (stored.some((left) => left.sequence === row.sequence)) return false;
				const storedBytes = stored.reduce(
					(sum, left) => sum + left.byteSize,
					0,
				);
				if (
					stored.length >= limits.maxCount ||
					storedBytes + row.byteSize > limits.maxTotalBytes
				)
					return false;
				state.screenCaptures.push(row);
				return true;
			},
			upsert: async (row) =>
				replaceOrAdd(
					state.screenCaptures,
					row,
					(left) =>
						left.recordingId === row.recordingId &&
						left.sequence === row.sequence,
				),
		},
		objects: {
			put: async (key, bytes) => {
				state.objects.set(key, bytes);
				state.objectWrites.push(key);
			},
			get: async (key) => state.objects.get(key) ?? null,
			delete: async (key) => {
				state.objects.delete(key);
			},
		},
	};
}

export type SeedDecision = "granted" | "declined" | "pending";

export function seedConsultationWithParticipants(
	state: RecordingPortsState,
	decisions: SeedDecision[],
	overrides: Partial<Consultation> = {},
): Consultation {
	const consultation = consultationFixture(overrides);
	state.consultations.push(consultation);
	decisions.forEach((decision, index) => {
		const participantId = `participant-${index + 1}`;
		state.participants.push({
			id: participantId,
			consultationId: consultation.id,
			displayName: `同席者${index + 1}`,
			position: index + 1,
		});
		if (decision !== "pending")
			state.consents.push({
				participantId,
				decision,
				privacyNoticeVersionId: "notice-1",
				decidedByUserId: RECORDING_ASSIGNEE_ID,
				decidedAt: RECORDING_NOW,
			});
	});
	return consultation;
}

export function seedRecording(
	state: RecordingPortsState,
	overrides: Partial<ConsultationRecording> = {},
): ConsultationRecording {
	const recording: ConsultationRecording = {
		id: "recording-1",
		consultationId: RECORDING_CONSULTATION_ID,
		source: "live",
		status: "recording",
		microphone: "builtin",
		captureSource: "fullScreen",
		startedAt: "2026-12-28T00:59:00.000Z",
		lastReceivedAt: RECORDING_NOW,
		endedAt: null,
		durationMs: null,
		...overrides,
	};
	state.recordings.push(recording);
	return recording;
}

export function validWavBytes(dataBytes: number): Uint8Array {
	const out = new Uint8Array(44 + dataBytes);
	const view = new DataView(out.buffer);
	out.set(new TextEncoder().encode("RIFF"), 0);
	view.setUint32(4, 36 + dataBytes, true);
	out.set(new TextEncoder().encode("WAVEfmt "), 8);
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 16000, true);
	view.setUint32(28, 32000, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	out.set(new TextEncoder().encode("data"), 36);
	view.setUint32(40, dataBytes, true);
	return out;
}

export const FULL_CHUNK_BYTES = 1920044;

export function chunkRow(
	recordingId: string,
	sequence: number,
	byteSize: number,
	sha256 = "a".repeat(64),
) {
	return {
		recordingId,
		sequence,
		byteSize,
		sha256,
		objectKey: `chunk/${recordingId}/${sequence}`,
		transcribedAt: null,
	};
}
