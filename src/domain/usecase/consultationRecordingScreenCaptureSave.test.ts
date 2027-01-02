import { describe, expect, it } from "vitest";
import {
	MAX_SCREEN_CAPTURES_PER_RECORDING,
	MAX_SCREEN_CAPTURE_TOTAL_BYTES,
} from "./consultationRecordingAudio";
import {
	saveConsultationScreenCapture,
	type ScreenCaptureSaveInput,
} from "./consultationRecordingScreenCaptureSave";
import {
	RECORDING_CONSULTATION_ID,
	callerAllowingAll,
	emptyRecordingState,
	fixedClock,
	recordingPortsOf,
	seedConsultationWithParticipants,
	seedRecording,
	type RecordingPortsState,
} from "./consultationRecordingTestDoubles";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function setup(
	source: "live" | "upload" = "live",
	status: "recording" | "saved" = "recording",
) {
	const state: RecordingPortsState = emptyRecordingState();
	seedConsultationWithParticipants(state, ["granted"], { status: "recording" });
	seedRecording(state, {
		status,
		source,
		...(source === "upload" ? { microphone: null, captureSource: null } : {}),
	});
	return state;
}

function input(
	overrides: Partial<ScreenCaptureSaveInput> = {},
): ScreenCaptureSaveInput {
	return {
		consultationId: RECORDING_CONSULTATION_ID,
		recordingId: "recording-1",
		sequence: 1,
		offsetMs: 4000,
		bytes: JPEG,
		...overrides,
	};
}

const save = (state: RecordingPortsState, value: ScreenCaptureSaveInput) =>
	saveConsultationScreenCapture(
		recordingPortsOf(state),
		fixedClock,
		callerAllowingAll,
		value,
	);

describe("saveConsultationScreenCapture", () => {
	it("stores a new capture with its offset", async () => {
		const state = setup();
		expect(await save(state, input())).toEqual({
			status: "created",
			sequence: 1,
			offsetMs: 4000,
		});
		expect(state.screenCaptures).toEqual([
			{
				recordingId: "recording-1",
				sequence: 1,
				offsetMs: 4000,
				byteSize: JPEG.byteLength,
				objectKey: expect.stringMatching(
					/^tenants\/tenant-a\/consultations\/consultation-1\/recordings\/recording-1\/screen\/1-[0-9a-f-]+\.jpg$/,
				),
			},
		]);
	});

	it("returns unchanged for the same sequence with the same content", async () => {
		const state = setup();
		await save(state, input());
		expect(await save(state, input())).toEqual({
			status: "unchanged",
			sequence: 1,
			offsetMs: 4000,
		});
	});

	it("returns chunkConflict for the same sequence with different content", async () => {
		const state = setup();
		await save(state, input());
		expect(
			(await save(state, input({ bytes: new Uint8Array([9, 9]) }))).status,
		).toBe("chunkConflict");
	});

	it("keeps the accepted bytes when two saves race on one sequence", async () => {
		const state = setup();
		const ports = recordingPortsOf(state);
		let raced = false;
		const racingPorts = {
			...ports,
			objects: {
				...ports.objects,
				put: async (key: string, bytes: Uint8Array, contentType: string) => {
					if (!raced) {
						raced = true;
						await saveConsultationScreenCapture(
							ports,
							fixedClock,
							callerAllowingAll,
							input({ bytes: new Uint8Array([9, 9]) }),
						);
					}
					await ports.objects.put(key, bytes, contentType);
				},
			},
		};
		const loser = await saveConsultationScreenCapture(
			racingPorts,
			fixedClock,
			callerAllowingAll,
			input(),
		);
		expect(loser.status).toBe("chunkConflict");
		expect(state.screenCaptures).toHaveLength(1);
		const [accepted] = state.screenCaptures;
		expect(state.objects.get(accepted.objectKey)).toEqual(
			new Uint8Array([9, 9]),
		);
	});

	it("returns chunkConflict for the same sequence at a different offset", async () => {
		const state = setup();
		await save(state, input());
		expect((await save(state, input({ offsetMs: 9000 }))).status).toBe(
			"chunkConflict",
		);
	});

	it("returns captureLimitExceeded when the recording already holds the maximum number of captures", async () => {
		const state = setup();
		state.screenCaptures.push(
			...Array.from(
				{ length: MAX_SCREEN_CAPTURES_PER_RECORDING },
				(_, index) => ({
					recordingId: "recording-1",
					sequence: index + 1,
					offsetMs: (index + 1) * 1000,
					byteSize: 1,
					objectKey: `stored/${index + 1}.jpg`,
				}),
			),
		);
		const sequence = MAX_SCREEN_CAPTURES_PER_RECORDING + 1;
		expect(
			await save(state, input({ sequence, offsetMs: sequence * 1000 })),
		).toEqual({ status: "captureLimitExceeded" });
		expect(state.objectWrites).toEqual([]);
	});

	it("returns captureLimitExceeded when the new capture would exceed the recording's total bytes", async () => {
		const state = setup();
		state.screenCaptures.push({
			recordingId: "recording-1",
			sequence: 1,
			offsetMs: 1000,
			byteSize: MAX_SCREEN_CAPTURE_TOTAL_BYTES - JPEG.byteLength + 1,
			objectKey: "stored/1.jpg",
		});
		expect(await save(state, input({ sequence: 2, offsetMs: 2000 }))).toEqual({
			status: "captureLimitExceeded",
		});
		expect(state.objectWrites).toEqual([]);
	});

	it("stores a capture that lands exactly on the total bytes limit", async () => {
		const state = setup();
		state.screenCaptures.push({
			recordingId: "recording-1",
			sequence: 1,
			offsetMs: 1000,
			byteSize: MAX_SCREEN_CAPTURE_TOTAL_BYTES - JPEG.byteLength,
			objectKey: "stored/1.jpg",
		});
		expect(
			(await save(state, input({ sequence: 2, offsetMs: 2000 }))).status,
		).toBe("created");
	});

	it("returns captureOffsetConflict when another sequence already holds that offset", async () => {
		const state = setup();
		await save(state, input());
		expect((await save(state, input({ sequence: 2 }))).status).toBe(
			"captureOffsetConflict",
		);
	});

	it.each([
		{
			name: "the recording is saved",
			source: "live" as const,
			status: "saved" as const,
			expected: "stateConflict",
		},
		{
			name: "the recording is an upload",
			source: "upload" as const,
			status: "recording" as const,
			expected: "unsupportedSource",
		},
	])("rejects when $name", async ({ source, status, expected }) => {
		expect((await save(setup(source, status), input())).status).toBe(expected);
	});

	it.each([
		{
			name: "a sequence of 0",
			overrides: { sequence: 0 },
			expected: "invalidRequest",
		},
		{
			name: "a negative offset",
			overrides: { offsetMs: -1 },
			expected: "invalidRequest",
		},
		{
			name: "an empty body",
			overrides: { bytes: new Uint8Array(0) },
			expected: "invalidRequest",
		},
		{
			name: "a body over one MiB",
			overrides: { bytes: new Uint8Array(1048577) },
			expected: "payloadTooLarge",
		},
	])("rejects $name", async ({ overrides, expected }) => {
		expect((await save(setup(), input(overrides))).status).toBe(expected);
	});

	it("returns stateConflict when the recording does not exist", async () => {
		const state = setup();
		state.recordings.length = 0;
		expect((await save(state, input())).status).toBe("stateConflict");
	});
});
