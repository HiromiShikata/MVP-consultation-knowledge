import { describe, expect, it } from "vitest";
import {
	listConsultationScreenCaptures,
	readConsultationAudioChunk,
	readConsultationScreenCapture,
} from "./consultationRecordingMediaRead";
import {
	RECORDING_CONSULTATION_ID,
	callerAllowingAll,
	chunkRow,
	emptyRecordingState,
	fixedClock,
	recordingPortsOf,
	seedConsultationWithParticipants,
	seedRecording,
	type RecordingPortsState,
} from "./consultationRecordingTestDoubles";

const BYTES = new Uint8Array([1, 2, 3]);

function setup() {
	const state: RecordingPortsState = emptyRecordingState();
	seedConsultationWithParticipants(state, ["granted"]);
	seedRecording(state);
	state.chunks.push(chunkRow("recording-1", 1, 364, "x".repeat(64)));
	const [chunk] = state.chunks;
	if (chunk) state.chunks[0] = { ...chunk, objectKey: "audio-1" };
	state.screenCaptures.push({
		recordingId: "recording-1",
		sequence: 1,
		offsetMs: 0,
		byteSize: 3,
		objectKey: "screen-1",
	});
	state.objects.set("audio-1", BYTES);
	state.objects.set("screen-1", BYTES);
	return state;
}

describe("consultation recording media reads", () => {
	it("returns the stored audio bytes of a chunk", async () => {
		const state = setup();
		const result = await readConsultationAudioChunk(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			{
				consultationId: RECORDING_CONSULTATION_ID,
				recordingId: "recording-1",
				sequence: 1,
			},
		);
		expect(result).toEqual({ status: "ok", bytes: BYTES });
	});

	it("returns the stored screen bytes of a capture", async () => {
		const state = setup();
		const result = await readConsultationScreenCapture(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			{
				consultationId: RECORDING_CONSULTATION_ID,
				recordingId: "recording-1",
				sequence: 1,
			},
		);
		expect(result).toEqual({ status: "ok", bytes: BYTES });
	});

	it.each([{ name: "a missing chunk sequence", sequence: 9 }])(
		"returns notFound for $name",
		async ({ sequence }) => {
			const state = setup();
			const result = await readConsultationAudioChunk(
				recordingPortsOf(state),
				fixedClock,
				callerAllowingAll,
				{
					consultationId: RECORDING_CONSULTATION_ID,
					recordingId: "recording-1",
					sequence,
				},
			);
			expect(result).toEqual({ status: "notFound" });
		},
	);

	it("returns notFound when the caller cannot see the consultation", async () => {
		const state = setup();
		const result = await readConsultationScreenCapture(
			recordingPortsOf(state),
			fixedClock,
			{
				...callerAllowingAll,
				userId: "someone-else",
				canSeeOrganization: async () => false,
			},
			{
				consultationId: RECORDING_CONSULTATION_ID,
				recordingId: "recording-1",
				sequence: 1,
			},
		);
		expect(result).toEqual({ status: "notFound" });
	});

	it("returns notFound when the object is missing from storage", async () => {
		const state = setup();
		state.objects.clear();
		const result = await readConsultationAudioChunk(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			{
				consultationId: RECORDING_CONSULTATION_ID,
				recordingId: "recording-1",
				sequence: 1,
			},
		);
		expect(result).toEqual({ status: "notFound" });
	});

	it("lists the captures of a recording in sequence order with their offsets", async () => {
		const state = setup();
		state.screenCaptures.push({
			recordingId: "recording-1",
			sequence: 2,
			offsetMs: 60000,
			byteSize: 3,
			objectKey: "screen-2",
		});
		const result = await listConsultationScreenCaptures(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			{ consultationId: RECORDING_CONSULTATION_ID, recordingId: "recording-1" },
		);
		expect(result).toEqual({
			status: "ok",
			items: [
				{ sequence: 1, offsetMs: 0 },
				{ sequence: 2, offsetMs: 60000 },
			],
		});
	});

	it("reports notFound for a recording that does not belong to the consultation", async () => {
		const state = setup();
		const result = await listConsultationScreenCaptures(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			{ consultationId: "another-consultation", recordingId: "recording-1" },
		);
		expect(result).toEqual({ status: "notFound" });
	});
});
