import { describe, expect, it } from "vitest";
import type {
	Consultation,
	ConsultationFailureCode,
	ConsultationRecording,
	ConsultationStatus,
} from "../consultation/types";
import {
	changeConsultationStatus,
	type ConsultationStatusChangeDeps,
	type ConsultationStatusChangeRepositories,
	type ConsultationStatusTarget,
} from "./ConsultationStatusChange";
import {
	InMemoryConsultations,
	InMemoryMasks,
	InMemoryPassages,
	InMemoryRecordings,
	InMemorySummaries,
} from "./testing/inMemoryConsultationReview";
import {
	consultationOf,
	maskOf,
	NOW_ISO,
	passageOf,
	recordingOf,
	summaryOf,
} from "./testing/consultationReviewFixtures";

type Setup = {
	name: string;
	status: ConsultationStatus;
	failureCode?: ConsultationFailureCode | null;
	target: ConsultationStatusTarget;
	canRecord: boolean;
	canReview: boolean;
	recording?: ConsultationRecording | null;
	expectedStatus?: ConsultationStatus;
	expectedFailure?: string;
};

const readyForConfirm = {
	passages: [
		passageOf({
			id: "passage-1",
			speaker: { kind: "participant", participantId: "p-1" },
		}),
	],
	masks: [maskOf({ id: "mask-1", decision: "accepted" })],
	summary: summaryOf(),
};

function depsFor(input: {
	consultation: Consultation;
	recording: ConsultationRecording | null;
	indexOk?: boolean;
	complete?: boolean;
}) {
	const consultations = new InMemoryConsultations([input.consultation]);
	const recordings = new InMemoryRecordings(input.recording);
	const passages = new InMemoryPassages(
		input.complete === false
			? [passageOf({ id: "passage-1", speaker: null })]
			: readyForConfirm.passages,
	);
	const masks = new InMemoryMasks(readyForConfirm.masks);
	const summaries = new InMemorySummaries(
		input.complete === false ? null : readyForConfirm.summary,
	);
	const indexed: Consultation[] = [];
	const repositories: ConsultationStatusChangeRepositories = {
		consultations,
		recordings,
		passages,
		masks,
		summaries,
	};
	const deps: ConsultationStatusChangeDeps = {
		repositories,
		nowIso: () => NOW_ISO,
		indexPassages: async (consultation) => {
			indexed.push(consultation);
			return (input.indexOk ?? true) ? "ok" : "aiUnavailable";
		},
	};
	return { deps, consultations, indexed };
}

describe("changeConsultationStatus transitions", () => {
	const cases: Setup[] = [
		{
			name: "same status is unchanged for anyone",
			status: "registered",
			target: "registered",
			canRecord: false,
			canReview: false,
			expectedStatus: "registered",
		},
		{
			name: "recording cannot jump to transcribing",
			status: "recording",
			target: "transcribing",
			canRecord: true,
			canReview: true,
			expectedFailure: "stateConflict",
		},
		{
			name: "awaitingReview cannot go back to transcribing",
			status: "awaitingReview",
			target: "transcribing",
			canRecord: true,
			canReview: true,
			expectedFailure: "stateConflict",
		},
		{
			name: "transcription failure retries with a saved recording",
			status: "failed",
			failureCode: "transcriptionUnavailable",
			target: "transcribing",
			canRecord: true,
			canReview: false,
			recording: recordingOf({ status: "saved" }),
			expectedStatus: "transcribing",
		},
		{
			name: "AI failure retries with a reviewer",
			status: "failed",
			failureCode: "aiUnavailable",
			target: "transcribing",
			canRecord: false,
			canReview: true,
			recording: recordingOf({ status: "saved" }),
			expectedStatus: "transcribing",
		},
		{
			name: "retry needs a saved recording",
			status: "failed",
			failureCode: "transcriptionUnavailable",
			target: "transcribing",
			canRecord: true,
			canReview: true,
			recording: recordingOf({ status: "failed" }),
			expectedFailure: "stateConflict",
		},
		{
			name: "retry needs record or review permission",
			status: "failed",
			failureCode: "transcriptionUnavailable",
			target: "transcribing",
			canRecord: false,
			canReview: false,
			recording: recordingOf({ status: "saved" }),
			expectedFailure: "forbidden",
		},
		{
			name: "timed out recording returns to registered for a recorder",
			status: "failed",
			failureCode: "recordingTimedOut",
			target: "registered",
			canRecord: true,
			canReview: false,
			recording: recordingOf({ status: "failed" }),
			expectedStatus: "registered",
		},
		{
			name: "timed out recording cannot be reset by a reviewer only",
			status: "failed",
			failureCode: "recordingTimedOut",
			target: "registered",
			canRecord: false,
			canReview: true,
			recording: recordingOf({ status: "failed" }),
			expectedFailure: "forbidden",
		},
		{
			name: "failure with no code is an invalid state",
			status: "failed",
			failureCode: null,
			target: "transcribing",
			canRecord: true,
			canReview: true,
			expectedFailure: "stateConflict",
		},
		{
			name: "confirm needs review permission",
			status: "awaitingReview",
			target: "confirmed",
			canRecord: true,
			canReview: false,
			expectedFailure: "forbidden",
		},
		{
			name: "confirmed stays confirmed",
			status: "confirmed",
			target: "confirmed",
			canRecord: false,
			canReview: false,
			expectedStatus: "confirmed",
		},
		{
			name: "confirmed cannot be reopened",
			status: "confirmed",
			target: "transcribing",
			canRecord: true,
			canReview: true,
			expectedFailure: "stateConflict",
		},
	];

	it.each(cases)("$name", async (setup) => {
		const failureCode = setup.failureCode ?? null;
		const consultation = consultationOf({
			status: setup.status,
			failureCode,
			confirmedAt: setup.status === "confirmed" ? NOW_ISO : null,
		});
		const { deps, consultations } = depsFor({
			consultation,
			recording: setup.recording ?? null,
		});
		const result = await changeConsultationStatus(deps, {
			consultation,
			target: setup.target,
			actor: {
				userId: "user-1",
				canRecord: setup.canRecord,
				canReview: setup.canReview,
			},
		});
		if (setup.expectedFailure !== undefined) {
			expect(result).toEqual({
				ok: false,
				failure: { status: setup.expectedFailure },
			});
			expect(consultations.statusUpdates).toEqual([]);
			return;
		}
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.value.status).toBe(setup.expectedStatus);
	});
});

describe("changeConsultationStatus side effects", () => {
	it("confirms, indexes passages first and records who confirmed", async () => {
		const consultation = consultationOf({ status: "awaitingReview" });
		const { deps, consultations, indexed } = depsFor({
			consultation,
			recording: null,
		});
		const result = await changeConsultationStatus(deps, {
			consultation,
			target: "confirmed",
			actor: { userId: "user-reviewer", canRecord: false, canReview: true },
		});
		expect(result).toEqual({
			ok: true,
			value: { status: "confirmed", confirmedAt: NOW_ISO },
		});
		expect(indexed).toHaveLength(1);
		expect(consultations.rows.get(consultation.id)).toMatchObject({
			status: "confirmed",
			confirmedAt: NOW_ISO,
			confirmedByUserId: "user-reviewer",
		});
	});

	it("keeps the state and reports aiUnavailable when indexing fails", async () => {
		const consultation = consultationOf({ status: "awaitingReview" });
		const { deps, consultations } = depsFor({
			consultation,
			recording: null,
			indexOk: false,
		});
		const result = await changeConsultationStatus(deps, {
			consultation,
			target: "confirmed",
			actor: { userId: "user-reviewer", canRecord: false, canReview: true },
		});
		expect(result).toEqual({ ok: false, failure: { status: "aiUnavailable" } });
		expect(consultations.statusUpdates).toEqual([]);
	});

	it("lists every unresolved gap in speakers, masks, summary order", async () => {
		const consultation = consultationOf({ status: "awaitingReview" });
		const consultations = new InMemoryConsultations([consultation]);
		const repositories: ConsultationStatusChangeRepositories = {
			consultations,
			recordings: new InMemoryRecordings(null),
			passages: new InMemoryPassages([
				passageOf({ id: "passage-1", speaker: null }),
			]),
			masks: new InMemoryMasks([
				maskOf({ id: "mask-1", decision: "proposed" }),
			]),
			summaries: new InMemorySummaries(summaryOf({ desireText: "" })),
		};
		const result = await changeConsultationStatus(
			{ repositories, nowIso: () => NOW_ISO, indexPassages: async () => "ok" },
			{
				consultation,
				target: "confirmed",
				actor: { userId: "u", canRecord: false, canReview: true },
			},
		);
		expect(result).toEqual({
			ok: false,
			failure: {
				status: "confirmationIncomplete",
				unresolved: ["speakers", "masks", "summary"],
			},
		});
		expect(consultations.statusUpdates).toEqual([]);
	});

	it("abandons the timed out recording when registering again", async () => {
		const consultation = consultationOf({
			status: "failed",
			failureCode: "recordingTimedOut",
		});
		const timedOut = recordingOf({ status: "failed" });
		const { deps } = depsFor({ consultation, recording: timedOut });
		const result = await changeConsultationStatus(deps, {
			consultation,
			target: "registered",
			actor: { userId: "u", canRecord: true, canReview: false },
		});
		expect(result.ok).toBe(true);
		const recordings = deps.repositories.recordings as InMemoryRecordings;
		expect(recordings.updates).toEqual([{ ...timedOut, status: "abandoned" }]);
	});
});
