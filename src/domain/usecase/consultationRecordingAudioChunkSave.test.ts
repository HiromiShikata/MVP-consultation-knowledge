import { describe, expect, it } from "vitest";
import {
	saveConsultationAudioChunk,
	type AudioChunkSaveInput,
} from "./consultationRecordingAudioChunkSave";
import {
	RECORDING_CONSULTATION_ID,
	callerAllowingAll,
	chunkRow,
	emptyRecordingState,
	fixedClock,
	recordingPortsOf,
	seedConsultationWithParticipants,
	seedRecording,
	validWavBytes,
	type RecordingPortsState,
} from "./consultationRecordingTestDoubles";

const SHA = "b".repeat(64);
const OTHER_SHA = "c".repeat(64);

function setup(
	options: {
		status?: "recording" | "saved";
		source?: "live" | "upload";
		decisions?: ("granted" | "declined")[];
	} = {},
) {
	const state: RecordingPortsState = emptyRecordingState();
	seedConsultationWithParticipants(
		state,
		options.decisions ?? ["granted", "granted"],
		{ status: "recording" },
	);
	seedRecording(state, {
		status: options.status ?? "recording",
		source: options.source ?? "live",
	});
	return state;
}

function input(
	overrides: Partial<AudioChunkSaveInput> = {},
): AudioChunkSaveInput {
	const bytes = overrides.bytes ?? validWavBytes(320);
	return {
		consultationId: RECORDING_CONSULTATION_ID,
		recordingId: "recording-1",
		sequence: 1,
		bytes,
		declaredSha256: SHA,
		bodySha256: SHA,
		...overrides,
	};
}

const save = (state: RecordingPortsState, value: AudioChunkSaveInput) =>
	saveConsultationAudioChunk(
		recordingPortsOf(state),
		fixedClock,
		callerAllowingAll,
		value,
	);

describe("saveConsultationAudioChunk", () => {
	it("stores a new valid chunk under the audio key and records the receipt time", async () => {
		const state = setup();
		const result = await save(state, input());
		expect(result).toEqual({ status: "created", sequence: 1, byteSize: 364 });
		expect(state.objectWrites).toEqual([
			`tenants/tenant-a/consultations/consultation-1/recordings/recording-1/audio/1/${SHA}.wav`,
		]);
		expect(state.chunks).toEqual([
			{
				recordingId: "recording-1",
				sequence: 1,
				byteSize: 364,
				sha256: SHA,
				objectKey: `tenants/tenant-a/consultations/consultation-1/recordings/recording-1/audio/1/${SHA}.wav`,
				transcribedAt: null,
			},
		]);
	});

	it("returns unchanged and stores nothing when the same chunk arrives again", async () => {
		const state = setup();
		await save(state, input());
		const writes = state.objectWrites.length;
		const result = await save(state, input());
		expect(result).toEqual({ status: "unchanged", sequence: 1, byteSize: 364 });
		expect(state.objectWrites.length).toBe(writes);
	});

	it("rejects a different content under the same sequence with chunkConflict", async () => {
		const state = setup();
		await save(state, input());
		const result = await save(
			state,
			input({
				bytes: validWavBytes(640),
				bodySha256: OTHER_SHA,
				declaredSha256: OTHER_SHA,
			}),
		);
		expect(result.status).toBe("chunkConflict");
	});

	it.each([
		{
			name: "the recording does not exist",
			setupState: (s: RecordingPortsState) => {
				s.recordings.length = 0;
			},
		},
		{
			name: "the recording is saved",
			setupState: (s: RecordingPortsState) => {
				const [first] = s.recordings;
				if (first)
					s.recordings[0] = {
						...first,
						status: "saved",
						durationMs: 1,
						endedAt: "2026-12-28T01:00:00.000Z",
					};
			},
		},
	])("returns stateConflict when $name", async ({ setupState }) => {
		const state = setup();
		setupState(state);
		expect(await save(state, input())).toEqual({ status: "stateConflict" });
	});

	it("refuses chunks until every participant granted consent", async () => {
		const state = setup({ decisions: ["granted", "declined"] });
		expect(await save(state, input())).toEqual({ status: "consentIncomplete" });
		expect(state.objectWrites).toEqual([]);
	});

	it.each([
		{ name: "sequence 0", sequence: 0, expected: "invalidRequest" },
		{ name: "sequence 2001", sequence: 2001, expected: "invalidRequest" },
		{
			name: "a non integer sequence",
			sequence: 1.5,
			expected: "invalidRequest",
		},
	])("rejects $name", async ({ sequence, expected }) => {
		expect((await save(setup(), input({ sequence }))).status).toBe(expected);
	});

	it("rejects a body larger than one chunk with payloadTooLarge", async () => {
		const result = await save(
			setup(),
			input({ bytes: new Uint8Array(1920045) }),
		);
		expect(result.status).toBe("payloadTooLarge");
	});

	it("rejects a checksum that does not match the body with checksumMismatch", async () => {
		const result = await save(setup(), input({ declaredSha256: OTHER_SHA }));
		expect(result.status).toBe("checksumMismatch");
	});

	it.each([
		{ name: "a non WAV body", bytes: new Uint8Array(100) },
		{
			name: "a body with a wrong sample rate",
			bytes: (() => {
				const b = validWavBytes(320);
				new DataView(b.buffer).setUint32(24, 44100, true);
				return b;
			})(),
		},
	])("rejects $name with invalidAudio", async ({ bytes }) => {
		expect((await save(setup(), input({ bytes }))).status).toBe("invalidAudio");
	});

	it("rejects an upload whose total would pass two GiB with payloadTooLarge", async () => {
		const state = setup();
		seedRecording(state, {
			id: "recording-upload",
			source: "upload",
			microphone: null,
			captureSource: null,
		});
		state.chunks.push(
			chunkRow("recording-upload", 1, 2 * 1024 * 1024 * 1024 - 100),
		);
		const result = await save(
			state,
			input({ recordingId: "recording-upload", sequence: 2 }),
		);
		expect(result.status).toBe("payloadTooLarge");
	});

	it("lets only the request that takes the sequence first write, when two different contents race", async () => {
		const state = setup();
		const results = await Promise.all([
			save(state, input()),
			save(
				state,
				input({
					bytes: validWavBytes(640),
					bodySha256: OTHER_SHA,
					declaredSha256: OTHER_SHA,
				}),
			),
		]);
		expect(results.map((result) => result.status).sort()).toEqual([
			"chunkConflict",
			"created",
		]);
		expect(state.objectWrites).toHaveLength(1);
		expect(state.chunks).toHaveLength(1);
		expect(state.objectWrites).toEqual([state.chunks[0]?.objectKey]);
	});

	it("releases the claimed sequence when the object write fails, so a retry can store it", async () => {
		const state = setup();
		const ports = recordingPortsOf(state);
		const failingObjects = {
			...ports.objects,
			put: async () => {
				throw new Error("object store unavailable");
			},
		};
		await expect(
			saveConsultationAudioChunk(
				{ ...ports, objects: failingObjects },
				fixedClock,
				callerAllowingAll,
				input(),
			),
		).rejects.toThrow("object store unavailable");
		expect(state.chunks).toEqual([]);
		expect(await save(state, input())).toMatchObject({ status: "created" });
	});
});
