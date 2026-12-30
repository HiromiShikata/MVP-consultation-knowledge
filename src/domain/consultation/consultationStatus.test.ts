import { describe, expect, it } from "vitest";
import {
	type ConsultationState,
	consultationStateKey,
	judgeConsultationStatusChange,
} from "./consultationStatus";

const registered: ConsultationState = {
	status: "registered",
	failureCode: null,
};
const recording: ConsultationState = { status: "recording", failureCode: null };
const transcribing: ConsultationState = {
	status: "transcribing",
	failureCode: null,
};
const awaitingReview: ConsultationState = {
	status: "awaitingReview",
	failureCode: null,
};
const confirmed: ConsultationState = { status: "confirmed", failureCode: null };
const failedTranscription: ConsultationState = {
	status: "failed",
	failureCode: "transcriptionUnavailable",
};
const failedAi: ConsultationState = {
	status: "failed",
	failureCode: "aiUnavailable",
};
const failedTimedOut: ConsultationState = {
	status: "failed",
	failureCode: "recordingTimedOut",
};

const allStates: ConsultationState[] = [
	registered,
	recording,
	transcribing,
	awaitingReview,
	confirmed,
	failedTranscription,
	failedAi,
	failedTimedOut,
];

const allowedPairs: [ConsultationState, ConsultationState][] = [
	[registered, recording],
	[recording, transcribing],
	[recording, failedTimedOut],
	[transcribing, awaitingReview],
	[transcribing, failedTranscription],
	[transcribing, failedAi],
	[failedTranscription, transcribing],
	[failedAi, transcribing],
	[failedTimedOut, registered],
	[awaitingReview, confirmed],
];

describe("judgeConsultationStatusChange", () => {
	it("allows exactly the transitions of contract section 5 and rejects every other pair", () => {
		const allowedKeys = new Set(
			allowedPairs.map(
				([from, to]) =>
					`${consultationStateKey(from)}->${consultationStateKey(to)}`,
			),
		);
		const cases = allStates.flatMap((from) =>
			allStates.map((to) => {
				const key = `${consultationStateKey(from)}->${consultationStateKey(to)}`;
				const expected =
					consultationStateKey(from) === consultationStateKey(to)
						? "unchanged"
						: allowedKeys.has(key)
							? "allowed"
							: "notAllowed";
				return { from, to, expected };
			}),
		);
		const mismatches = cases
			.map(({ from, to, expected }) => ({
				key: `${consultationStateKey(from)}->${consultationStateKey(to)}`,
				expected,
				actual: judgeConsultationStatusChange(from, to).outcome,
			}))
			.filter((row) => row.actual !== row.expected);
		expect(cases).toHaveLength(64);
		expect(mismatches).toEqual([]);
	});

	it("judges the refused and unchanged cases named in contract section 5", () => {
		const cases = [
			{
				label: "awaitingReview to transcribing is refused",
				from: awaitingReview,
				to: transcribing,
				outcome: "notAllowed",
			},
			{
				label: "awaitingReview to registered is refused",
				from: awaitingReview,
				to: registered,
				outcome: "notAllowed",
			},
			{
				label: "awaitingReview to recording is refused",
				from: awaitingReview,
				to: recording,
				outcome: "notAllowed",
			},
			{
				label: "confirmed to awaitingReview is refused",
				from: confirmed,
				to: awaitingReview,
				outcome: "notAllowed",
			},
			{
				label: "confirmed to confirmed is unchanged",
				from: confirmed,
				to: confirmed,
				outcome: "unchanged",
			},
			{
				label:
					"recording to failed(transcriptionUnavailable) is refused because the status stays",
				from: recording,
				to: failedTranscription,
				outcome: "notAllowed",
			},
			{
				label: "failed(aiUnavailable) to registered is refused",
				from: failedAi,
				to: registered,
				outcome: "notAllowed",
			},
			{
				label: "failed(recordingTimedOut) to transcribing is refused",
				from: failedTimedOut,
				to: transcribing,
				outcome: "notAllowed",
			},
			{
				label: "registered to transcribing is refused",
				from: registered,
				to: transcribing,
				outcome: "notAllowed",
			},
			{
				label: "transcribing to transcribing is unchanged",
				from: transcribing,
				to: transcribing,
				outcome: "unchanged",
			},
			{
				label: "registered to recording is allowed",
				from: registered,
				to: recording,
				outcome: "allowed",
			},
			{
				label: "failed(aiUnavailable) to transcribing is allowed",
				from: failedAi,
				to: transcribing,
				outcome: "allowed",
			},
		];
		const mismatches = cases
			.map(({ label, from, to, outcome }) => ({
				label,
				outcome,
				actual: judgeConsultationStatusChange(from, to).outcome,
			}))
			.filter((row) => row.actual !== row.outcome);
		expect(mismatches).toEqual([]);
	});
});
