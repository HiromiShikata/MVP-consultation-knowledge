import { describe, expect, it } from "vitest";
import {
	finishConsultationRecording,
	type RecordingFinishInput,
} from "./consultationRecordingFinish";
import {
	RECORDING_CONSULTATION_ID,
	FULL_CHUNK_BYTES,
	callerAllowingAll,
	chunkRow,
	emptyRecordingState,
	fixedClock,
	recordingPortsOf,
	seedConsultationWithParticipants,
	seedRecording,
	type RecordingPortsState,
} from "./consultationRecordingTestDoubles";

function setup(
	chunkSizes: number[],
	overrides: Parameters<typeof seedRecording>[1] = {},
) {
	const state: RecordingPortsState = emptyRecordingState();
	seedConsultationWithParticipants(state, ["granted"], { status: "recording" });
	seedRecording(state, overrides);
	chunkSizes.forEach((size, index) => {
		state.chunks.push(chunkRow("recording-1", index + 1, size));
	});
	return state;
}

const finish = (
	state: RecordingPortsState,
	input: Partial<RecordingFinishInput> = {},
) =>
	finishConsultationRecording(
		recordingPortsOf(state),
		fixedClock,
		callerAllowingAll,
		{
			consultationId: RECORDING_CONSULTATION_ID,
			recordingId: "recording-1",
			endedAtIso: "2026-12-28T01:02:00.000Z",
			...input,
		},
	);

describe("finishConsultationRecording", () => {
	it.each([
		{ name: "one short chunk", sizes: [44 + 32000], duration: 1000, count: 1 },
		{
			name: "two full chunks",
			sizes: [FULL_CHUNK_BYTES, FULL_CHUNK_BYTES],
			duration: 120000,
			count: 2,
		},
		{
			name: "a full chunk and a 1.5 second tail",
			sizes: [FULL_CHUNK_BYTES, 44 + 48000],
			duration: 61500,
			count: 2,
		},
	])(
		"saves $name as $duration ms and moves the consultation to transcribing",
		async ({ sizes, duration, count }) => {
			const state = setup(sizes);
			expect(await finish(state)).toEqual({
				status: "transcribing",
				chunkCount: count,
				durationMs: duration,
			});
			expect(state.recordings[0]).toMatchObject({
				status: "saved",
				durationMs: duration,
			});
			expect(state.consultations[0]?.status).toBe("transcribing");
		},
	);

	it("answers the same finish again with the stored values and changes nothing", async () => {
		const state = setup([FULL_CHUNK_BYTES, 44 + 32000]);
		await finish(state);
		const again = await finish(state);
		expect(again).toEqual({
			status: "transcribing",
			chunkCount: 2,
			durationMs: 61000,
		});
	});

	it("reports the missing sequences when chunks have a gap", async () => {
		const state = setup([FULL_CHUNK_BYTES]);
		state.chunks.push(chunkRow("recording-1", 4, FULL_CHUNK_BYTES));
		expect(await finish(state)).toEqual({
			status: "sequenceGap",
			missingSequences: [2, 3],
		});
		expect(state.recordings[0]?.status).toBe("recording");
	});

	it("reports sequence 1 missing when no chunk was received", async () => {
		expect(await finish(setup([]))).toEqual({
			status: "sequenceGap",
			missingSequences: [1],
		});
	});

	it("lists at most 50 missing sequences", async () => {
		const state = setup([]);
		state.chunks.push(chunkRow("recording-1", 200, FULL_CHUNK_BYTES));
		const result = await finish(state);
		expect(
			result.status === "sequenceGap" ? result.missingSequences.length : -1,
		).toBe(50);
	});

	it("rejects a short chunk that is not the last one", async () => {
		expect((await finish(setup([44 + 32000, FULL_CHUNK_BYTES]))).status).toBe(
			"invalidChunkSequence",
		);
	});

	it("rejects a recording whose total duration is below one millisecond", async () => {
		expect((await finish(setup([44]))).status).toBe("invalidAudio");
	});

	it.each([
		{
			name: "a live recording without endedAt",
			overrides: { endedAtIso: null },
			source: "live" as const,
			expected: "invalidRequest",
		},
		{
			name: "an end before the start",
			overrides: { endedAtIso: "2026-12-28T00:00:00.000Z" },
			source: "live" as const,
			expected: "invalidRequest",
		},
	])("rejects $name", async ({ overrides, source, expected }) => {
		const state = setup([44 + 32000], {
			source,
			microphone: source === "live" ? "builtin" : null,
			captureSource: source === "live" ? "fullScreen" : null,
		});
		expect((await finish(state, overrides)).status).toBe(expected);
	});

	it("uses the receipt time as the end of an upload", async () => {
		const state = setup([44 + 32000], {
			source: "upload",
			microphone: null,
			captureSource: null,
		});
		expect((await finish(state, { endedAtIso: null })).status).toBe(
			"transcribing",
		);
		expect(state.recordings[0]?.endedAt).toBe("2026-12-28T01:00:00.000Z");
	});

	it.each([
		{
			name: "the recording does not exist",
			setupState: (s: RecordingPortsState) => {
				s.recordings.length = 0;
			},
		},
		{
			name: "the consultation is not in the recording state",
			setupState: (s: RecordingPortsState) => {
				const [consultation] = s.consultations;
				if (consultation) consultation.status = "awaitingReview";
			},
		},
	])("returns stateConflict when $name", async ({ setupState }) => {
		const state = setup([44 + 32000]);
		setupState(state);
		expect((await finish(state)).status).toBe("stateConflict");
	});
});
