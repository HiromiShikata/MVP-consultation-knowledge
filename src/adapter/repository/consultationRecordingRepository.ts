import type {
	ConsultationRecording,
	ConsultationRecordingChunk,
	ConsultationScreenCapture,
} from "../../domain/consultation/types";
import type { ScreenCaptureLimits } from "../../domain/usecase/consultationPorts";
import type { ConsultationRecordingPorts } from "../../domain/usecase/consultationRecordingPorts";
import type { D1RepositoryDatabase } from "./d1/D1RepositoryDatabase";

type DB = D1RepositoryDatabase;

type RecordingRow = {
	id: string;
	consultation_id: string;
	source: ConsultationRecording["source"];
	status: ConsultationRecording["status"];
	microphone: ConsultationRecording["microphone"];
	capture_source: ConsultationRecording["captureSource"];
	started_at: string;
	last_received_at: string;
	ended_at: string | null;
	duration_ms: number | null;
};

type ChunkRow = {
	recording_id: string;
	sequence: number;
	byte_size: number;
	sha256: string;
	object_key: string;
	transcribed_at: string | null;
};

type CaptureRow = {
	recording_id: string;
	sequence: number;
	offset_ms: number;
	byte_size: number;
	object_key: string;
};

const RECORDING_COLUMNS =
	"id, consultation_id, source, status, microphone, capture_source, started_at, last_received_at, ended_at, duration_ms";

const toRecording = (row: RecordingRow): ConsultationRecording => ({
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

const toChunk = (row: ChunkRow): ConsultationRecordingChunk => ({
	recordingId: row.recording_id,
	sequence: row.sequence,
	byteSize: row.byte_size,
	sha256: row.sha256,
	objectKey: row.object_key,
	transcribedAt: row.transcribed_at,
});

const toCapture = (row: CaptureRow): ConsultationScreenCapture => ({
	recordingId: row.recording_id,
	sequence: row.sequence,
	offsetMs: row.offset_ms,
	byteSize: row.byte_size,
	objectKey: row.object_key,
});

export class D1ConsultationRecordingRepository {
	constructor(private readonly db: DB) {}

	readonly recordings = {
		findActive: async (consultationId: string) => {
			const row = await this.db
				.prepare(
					`SELECT ${RECORDING_COLUMNS} FROM consultation_recordings WHERE consultation_id = ? AND status <> 'abandoned' LIMIT 1`,
				)
				.bind(consultationId)
				.first<RecordingRow>();
			return row ? toRecording(row) : null;
		},
		findById: async (consultationId: string, recordingId: string) => {
			const row = await this.db
				.prepare(
					`SELECT ${RECORDING_COLUMNS} FROM consultation_recordings WHERE consultation_id = ? AND id = ?`,
				)
				.bind(consultationId, recordingId)
				.first<RecordingRow>();
			return row ? toRecording(row) : null;
		},
		insert: async (row: ConsultationRecording) => {
			await this.db
				.prepare(
					"INSERT INTO consultation_recordings (id, consultation_id, source, status, microphone, capture_source, started_at, last_received_at, ended_at, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				)
				.bind(
					row.id,
					row.consultationId,
					row.source,
					row.status,
					row.microphone,
					row.captureSource,
					row.startedAt,
					row.lastReceivedAt,
					row.endedAt,
					row.durationMs,
				)
				.run();
		},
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
	};

	readonly chunks = {
		find: async (recordingId: string, sequence: number) => {
			const row = await this.db
				.prepare(
					"SELECT recording_id, sequence, byte_size, sha256, object_key, transcribed_at FROM consultation_recording_chunks WHERE recording_id = ? AND sequence = ?",
				)
				.bind(recordingId, sequence)
				.first<ChunkRow>();
			return row ? toChunk(row) : null;
		},
		listByRecording: async (recordingId: string) => {
			const result = await this.db
				.prepare(
					"SELECT recording_id, sequence, byte_size, sha256, object_key, transcribed_at FROM consultation_recording_chunks WHERE recording_id = ? ORDER BY sequence",
				)
				.bind(recordingId)
				.all<ChunkRow>();
			return result.results.map(toChunk);
		},
		claim: async (row: ConsultationRecordingChunk) => {
			const inserted = await this.db
				.prepare(
					"INSERT INTO consultation_recording_chunks (recording_id, sequence, byte_size, sha256, object_key, transcribed_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (recording_id, sequence) DO NOTHING RETURNING sequence",
				)
				.bind(
					row.recordingId,
					row.sequence,
					row.byteSize,
					row.sha256,
					row.objectKey,
					row.transcribedAt,
				)
				.first<{ sequence: number }>();
			return inserted !== null;
		},
		release: async (recordingId: string, sequence: number) => {
			await this.db
				.prepare(
					"DELETE FROM consultation_recording_chunks WHERE recording_id = ? AND sequence = ?",
				)
				.bind(recordingId, sequence)
				.run();
		},
		markTranscribed: async (
			recordingId: string,
			sequence: number,
			transcribedAt: string,
		) => {
			await this.db
				.prepare(
					"UPDATE consultation_recording_chunks SET transcribed_at = ? WHERE recording_id = ? AND sequence = ?",
				)
				.bind(transcribedAt, recordingId, sequence)
				.run();
		},
	};

	readonly screenCaptures = {
		find: async (recordingId: string, sequence: number) => {
			const row = await this.db
				.prepare(
					"SELECT recording_id, sequence, offset_ms, byte_size, object_key FROM consultation_screen_captures WHERE recording_id = ? AND sequence = ?",
				)
				.bind(recordingId, sequence)
				.first<CaptureRow>();
			return row ? toCapture(row) : null;
		},
		findAtOrBefore: async (recordingId: string, offsetMs: number) => {
			const row = await this.db
				.prepare(
					"SELECT recording_id, sequence, offset_ms, byte_size, object_key FROM consultation_screen_captures WHERE recording_id = ? AND offset_ms <= ? ORDER BY offset_ms DESC LIMIT 1",
				)
				.bind(recordingId, offsetMs)
				.first<CaptureRow>();
			return row ? toCapture(row) : null;
		},
		listByRecording: async (recordingId: string) => {
			const rows = await this.db
				.prepare(
					"SELECT recording_id, sequence, offset_ms, byte_size, object_key FROM consultation_screen_captures WHERE recording_id = ? ORDER BY sequence",
				)
				.bind(recordingId)
				.all<CaptureRow>();
			return rows.results.map(toCapture);
		},
		insertWithinLimits: async (
			row: ConsultationScreenCapture,
			limits: ScreenCaptureLimits,
		) => {
			const inserted = await this.db
				.prepare(
					"INSERT INTO consultation_screen_captures (recording_id, sequence, offset_ms, byte_size, object_key) SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM consultation_screen_captures WHERE recording_id = ?) < ? AND (SELECT COALESCE(SUM(byte_size), 0) FROM consultation_screen_captures WHERE recording_id = ?) + ? <= ? ON CONFLICT (recording_id, sequence) DO NOTHING RETURNING sequence",
				)
				.bind(
					row.recordingId,
					row.sequence,
					row.offsetMs,
					row.byteSize,
					row.objectKey,
					row.recordingId,
					limits.maxCount,
					row.recordingId,
					row.byteSize,
					limits.maxTotalBytes,
				)
				.first<{ sequence: number }>();
			return inserted !== null;
		},
		upsert: async (row: ConsultationScreenCapture) => {
			await this.db
				.prepare(
					"INSERT INTO consultation_screen_captures (recording_id, sequence, offset_ms, byte_size, object_key) VALUES (?, ?, ?, ?, ?) ON CONFLICT (recording_id, sequence) DO UPDATE SET offset_ms = excluded.offset_ms, byte_size = excluded.byte_size, object_key = excluded.object_key",
				)
				.bind(
					row.recordingId,
					row.sequence,
					row.offsetMs,
					row.byteSize,
					row.objectKey,
				)
				.run();
		},
	};
}

type R2Object = { arrayBuffer(): Promise<ArrayBuffer> };
export type R2BucketLike = {
	put(
		key: string,
		value: Uint8Array,
		options: { httpMetadata: { contentType: string } },
	): Promise<unknown>;
	get(key: string): Promise<R2Object | null>;
	delete(key: string): Promise<unknown>;
};

type ObjectStore = ConsultationRecordingPorts["objects"];

export class R2ConsultationObjectStore implements ObjectStore {
	constructor(private readonly bucket: R2BucketLike) {}

	async put(
		key: string,
		bytes: Uint8Array,
		contentType: string,
	): Promise<void> {
		await this.bucket.put(key, bytes, { httpMetadata: { contentType } });
	}

	async get(key: string): Promise<Uint8Array | null> {
		const object = await this.bucket.get(key);
		return object ? new Uint8Array(await object.arrayBuffer()) : null;
	}

	async delete(key: string): Promise<void> {
		await this.bucket.delete(key);
	}
}
