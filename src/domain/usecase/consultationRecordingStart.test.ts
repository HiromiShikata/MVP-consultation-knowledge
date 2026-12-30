import { describe, expect, it } from "vitest";
import { startConsultationRecording } from "./consultationRecordingStart";
import {
	RECORDING_CONSULTATION_ID,
	RECORDING_NOW,
	callerAllowingAll,
	emptyRecordingState,
	fixedClock,
	recordingPortsOf,
	seedConsultationWithParticipants,
	seedRecording,
	type RecordingPortsState,
	type SeedDecision,
} from "./consultationRecordingTestDoubles";

const liveInput = {
	consultationId: RECORDING_CONSULTATION_ID,
	recordingId: "recording-new",
	source: "live" as const,
	startedAtIso: "2026-12-28T01:00:00.000Z",
};

function setup(decisions: SeedDecision[], overrides = {}) {
	const state: RecordingPortsState = emptyRecordingState();
	seedConsultationWithParticipants(state, decisions, overrides);
	return state;
}

describe("startConsultationRecording", () => {
	it("creates a live recording with the planned devices and moves the consultation to recording", async () => {
		const state = setup(["granted", "granted"]);
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			liveInput,
		);
		expect(result).toEqual({
			status: "created",
			recording: {
				id: "recording-new",
				consultationId: RECORDING_CONSULTATION_ID,
				source: "live",
				status: "recording",
				microphone: "builtin",
				captureSource: "fullScreen",
				startedAt: "2026-12-28T01:00:00.000Z",
				lastReceivedAt: RECORDING_NOW,
				endedAt: null,
				durationMs: null,
			},
		});
		expect(state.consultations[0]?.status).toBe("recording");
	});

	it("creates an upload recording with no devices and the current time as its start", async () => {
		const state = setup(["granted"]);
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			{
				...liveInput,
				source: "upload",
				startedAtIso: null,
			},
		);
		expect(result.status).toBe("created");
		if (result.status !== "created") return;
		expect(result.recording).toMatchObject({
			source: "upload",
			microphone: null,
			captureSource: null,
			startedAt: RECORDING_NOW,
		});
	});

	it.each([
		{
			name: "returns the existing recording for the same id and source",
			recordingSource: "live" as const,
			input: liveInput,
			expected: "existing",
		},
		{
			name: "rejects the same id with a different source",
			recordingSource: "upload" as const,
			input: liveInput,
			expected: "stateConflict",
		},
	])("$name", async ({ recordingSource, input, expected }) => {
		const state = setup(["granted"]);
		seedRecording(state, {
			id: "recording-new",
			source: recordingSource,
			microphone: null,
			captureSource: null,
		});
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			input,
		);
		expect(result.status).toBe(expected);
	});

	it.each([
		{
			name: "a consultation that is not registered",
			overrides: { status: "awaitingReview" as const },
			expected: "stateConflict",
		},
		{
			name: "a failed consultation without a failure code",
			overrides: { status: "failed" as const, failureCode: null },
			expected: "stateConflict",
		},
		{
			name: "a consultation with a different active recording",
			overrides: {},
			expected: "stateConflict",
			activeOther: true,
		},
	])("rejects $name", async ({ overrides, expected, activeOther }) => {
		const state = setup(["granted"], overrides);
		if (activeOther) seedRecording(state, { id: "recording-other" });
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			liveInput,
		);
		expect(result.status).toBe(expected);
		expect(state.recordings.some((row) => row.id === "recording-new")).toBe(
			false,
		);
	});

	it.each([
		{
			name: "one participant declined",
			decisions: ["granted", "declined"] as SeedDecision[],
		},
		{
			name: "one participant has not decided",
			decisions: ["granted", "pending"] as SeedDecision[],
		},
		{ name: "no participant is listed", decisions: [] as SeedDecision[] },
	])("refuses to start when $name", async ({ decisions }) => {
		const state = setup(decisions);
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			liveInput,
		);
		expect(result.status).toBe("consentIncomplete");
		expect(state.recordings).toHaveLength(0);
	});

	it("returns notFound for a consultation outside the caller's organization", async () => {
		const state = setup(["granted"], { assigneeUserId: "someone-else" });
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			{
				...callerAllowingAll,
				canSeeOrganization: async () => false,
			},
			liveInput,
		);
		expect(result).toEqual({ status: "notFound" });
	});

	it.each([
		{ name: "purged", overrides: { purgedAt: "2026-12-01T00:00:00.000Z" } },
		{
			name: "past its retention",
			overrides: { retentionUntilAt: "2026-12-27T00:00:00.000Z" },
		},
	])(
		"returns notFound for a consultation that is $name",
		async ({ overrides }) => {
			const state = setup(["granted"], overrides);
			const result = await startConsultationRecording(
				recordingPortsOf(state),
				fixedClock,
				callerAllowingAll,
				liveInput,
			);
			expect(result).toEqual({ status: "notFound" });
		},
	);

	it("treats another tenant's consultation as not found", async () => {
		const state = setup(["granted"]);
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			{
				...callerAllowingAll,
				tenantId: "tenant-other",
			},
			liveInput,
		);
		expect(result).toEqual({ status: "notFound" });
	});

	it("uses the consultation fixture planned devices for the live recording", async () => {
		const state = setup(["granted"], {
			plannedMicrophone: "external",
			plannedCaptureSource: "window",
		});
		const result = await startConsultationRecording(
			recordingPortsOf(state),
			fixedClock,
			callerAllowingAll,
			liveInput,
		);
		expect(result).toMatchObject({
			status: "created",
			recording: { microphone: "external", captureSource: "window" },
		});
	});
});
