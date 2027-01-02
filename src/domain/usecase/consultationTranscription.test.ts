import { describe, expect, it } from "vitest";
import { FixtureConsultationAi } from "../../adapter/ai/FixtureConsultationAi";
import type {
	ReferenceDocument,
	Consultation,
	ConsultationPassage,
	ConsultationPassageMask,
	ConsultationRecording,
	ConsultationRecordingChunk,
	ConsultationSummary,
} from "../consultation/types";
import type { ConsultationAi } from "./consultationPorts";
import {
	applyAcceptedMasks,
	CHUNK_DURATION_MS,
	embedConsultationPassages,
	planAcceptedMasks,
	runConsultationTranscriptionSteps,
	type PassageEmbeddingRow,
	type TranscriptionDependencies,
} from "./consultationTranscription";

const WAV_BYTES = 1920044;
const NOW = "2026-12-29T01:00:00.000Z";

const consultationOf = (overrides: Partial<Consultation>): Consultation => ({
	id: "c1",
	tenantId: "t1",
	organizationId: "o1",
	assigneeUserId: "u1",
	title: "開始時期・勤怠データ移行・価格相談",
	scheduledAt: NOW,
	plannedMicrophone: "builtin",
	plannedCaptureSource: "fullScreen",
	status: "transcribing",
	failureCode: null,
	createdByUserId: "u1",
	createdAt: NOW,
	retentionUntilAt: NOW,
	confirmedAt: null,
	confirmedByUserId: null,
	purgedAt: null,
	...overrides,
});

const chunkOf = (
	sequence: number,
	transcribedAt: string | null = null,
): ConsultationRecordingChunk => ({
	recordingId: "r1",
	sequence,
	byteSize: WAV_BYTES,
	sha256: "a".repeat(64),
	objectKey: `k/${sequence}.wav`,
	transcribedAt,
});

const createStore = (input: {
	consultation: Consultation;
	chunkCount: number;
	recordingStatus?: ConsultationRecording["status"];
	referenceDocumentNames?: string[];
}) => {
	const consultations = [input.consultation];
	const recording: ConsultationRecording = {
		id: "r1",
		consultationId: input.consultation.id,
		source: "upload",
		status: input.recordingStatus ?? "saved",
		microphone: null,
		captureSource: null,
		startedAt: NOW,
		lastReceivedAt: NOW,
		endedAt: NOW,
		durationMs: input.chunkCount * CHUNK_DURATION_MS,
	};
	const chunks = Array.from({ length: input.chunkCount }, (_, index) =>
		chunkOf(index + 1),
	);
	const objects = new Map<string, Uint8Array>(
		chunks.map((chunk) => [chunk.objectKey, new Uint8Array(WAV_BYTES)]),
	);
	const passages: ConsultationPassage[] = [];
	const masks: ConsultationPassageMask[] = [];
	const summaries: ConsultationSummary[] = [];
	const usage: { operation: string; modelId: string; inputUnits: number }[] =
		[];
	const repositories = {
		referenceDocuments: {
			listByConsultation: async (): Promise<ReferenceDocument[]> =>
				(input.referenceDocumentNames ?? []).map((name, index) => ({
					id: `d${index + 1}`,
					tenantId: "t1",
					organizationId: "o1",
					name,
					kind: "guide",
					sharedToChildOrganizations: false,
					status: "valid",
					contentType: "application/pdf",
					createdByUserId: "u1",
					createdAt: NOW,
					updatedAt: NOW,
				})),
		},
		consultations: {
			findById: async (tenantId: string, id: string) =>
				consultations.find(
					(row) => row.tenantId === tenantId && row.id === id,
				) ?? null,
			updateStatus: async (
				tenantId: string,
				id: string,
				patch: Partial<Consultation>,
			) => {
				const target = consultations.find(
					(row) => row.tenantId === tenantId && row.id === id,
				);
				if (target) Object.assign(target, patch);
			},
		},
		recordings: {
			findActive: async (consultationId: string) =>
				consultationId === recording.consultationId ? recording : null,
		},
		chunks: {
			listByRecording: async () => chunks.map((chunk) => ({ ...chunk })),
			markTranscribed: async (
				_recordingId: string,
				sequence: number,
				at: string,
			) => {
				const target = chunks.find((chunk) => chunk.sequence === sequence);
				if (target) target.transcribedAt = at;
			},
		},
		passages: {
			listByConsultation: async (
				consultationId: string,
				limit: number,
				offset: number,
			) => {
				const rows = passages.filter(
					(row) => row.consultationId === consultationId,
				);
				return {
					items: rows.slice(offset, offset + limit),
					total: rows.length,
				};
			},
			maxSequence: async (consultationId: string) =>
				passages
					.filter((row) => row.consultationId === consultationId)
					.reduce((max, row) => Math.max(max, row.sequence), 0),
			insertMany: async (rows: ConsultationPassage[]) => {
				passages.push(...rows);
			},
			updateMaskedText: async (passageId: string, maskedText: string) => {
				const target = passages.find((row) => row.id === passageId);
				if (target) target.maskedText = maskedText;
			},
		},
		masks: {
			listByConsultation: async () => [...masks],
			insertMany: async (rows: ConsultationPassageMask[]) => {
				masks.push(...rows);
			},
		},
		summaries: {
			find: async (consultationId: string) =>
				summaries.find((row) => row.consultationId === consultationId) ?? null,
			upsert: async (row: ConsultationSummary) => {
				summaries.push(row);
			},
		},
		objects: {
			get: async (key: string) => objects.get(key) ?? null,
		},
		aiUsage: {
			record: async (row: {
				operation: string;
				modelId: string;
				inputUnits: number;
			}) => {
				usage.push(row);
			},
		},
	};
	return {
		consultations,
		repositories,
		passages,
		masks,
		summaries,
		usage,
		chunks,
	};
};

let idCounter = 0;
const dependenciesWith = (
	ai: ConsultationAi,
	store: ReturnType<typeof createStore>,
): TranscriptionDependencies => ({
	ai,
	clock: { nowIso: () => NOW },
	newId: () => {
		idCounter += 1;
		return `id-${idCounter}`;
	},
	repositories: store.repositories,
});

class TranscribeFailingAi extends FixtureConsultationAi {
	override async transcribe(): Promise<{
		status: "failed";
		reason: "unavailable";
	}> {
		return { status: "failed", reason: "unavailable" };
	}
}

class EmbedFailingAfterAi extends FixtureConsultationAi {
	private calls = 0;
	constructor(private readonly failFromCall: number) {
		super();
	}
	override async embed(input: { texts: string[] }) {
		this.calls += 1;
		if (this.calls >= this.failFromCall)
			return { status: "failed" as const, reason: "unavailable" as const };
		return super.embed(input);
	}
}

describe("runConsultationTranscriptionSteps", () => {
	it("processes the three chunks, masks names and summarises to awaitingReview", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 3,
		});
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new FixtureConsultationAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toEqual({
			outcome: "processed",
			status: "awaitingReview",
			failureCode: null,
			processedChunks: 3,
			remainingChunks: 0,
			passageCount: 17,
			aiError: false,
			aiDailyLimit: false,
		});
		expect(store.consultations[0]?.status).toBe("awaitingReview");
		expect(store.passages.map((row) => row.sequence)).toEqual(
			Array.from({ length: 17 }, (_, index) => index + 1),
		);
		expect(store.passages[4]?.startMs).toBe(40070);
		expect(store.masks).toEqual([]);
		expect(store.summaries[0]).toMatchObject({
			source: "ai",
			desireText:
				"切替月に勤怠の打刻漏れ・二重入力を避け、給与計算データを一つにしたい。",
		});
		expect(store.usage.map((row) => row.operation)).toEqual([
			"transcription",
			"transcription",
			"transcription",
			"masking",
			"summary",
		]);
		expect(store.usage[0]?.inputUnits).toBeCloseTo(1, 6);
		expect(store.usage[0]?.modelId).toBe(
			"fixture:@cf/openai/whisper-large-v3-turbo",
		);
	});

	it("leaves the rest of the chunks for the next call when more than three are pending", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 4,
		});
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new FixtureConsultationAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toMatchObject({
			outcome: "processed",
			status: "transcribing",
			processedChunks: 3,
			remainingChunks: 1,
		});
		expect(store.summaries).toEqual([]);
	});

	it("processes all four chunks over two calls into 17 passages", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 4,
		});
		const dependencies = dependenciesWith(new FixtureConsultationAi(), store);
		await runConsultationTranscriptionSteps(dependencies, {
			tenantId: "t1",
			consultationId: "c1",
		});
		const outcome = await runConsultationTranscriptionSteps(dependencies, {
			tenantId: "t1",
			consultationId: "c1",
		});
		expect(outcome).toMatchObject({
			outcome: "processed",
			status: "awaitingReview",
			processedChunks: 1,
			remainingChunks: 0,
		});
		expect(store.consultations[0]?.status).toBe("awaitingReview");
		expect(store.passages.map((row) => row.sequence)).toEqual(
			Array.from({ length: 17 }, (_, index) => index + 1),
		);
	});

	it("marks the consultation failed when transcription is unavailable during transcribing", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 2,
		});
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new TranscribeFailingAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toMatchObject({
			outcome: "processed",
			status: "failed",
			failureCode: "transcriptionUnavailable",
			aiError: false,
		});
		expect(store.consultations[0]).toMatchObject({
			status: "failed",
			failureCode: "transcriptionUnavailable",
		});
	});

	it("hands the consultation title and its reference document names to the transcriber", async () => {
		const store = createStore({
			consultation: consultationOf({
				title: "開始時期・勤怠データ移行・価格相談",
			}),
			chunkCount: 1,
			referenceDocumentNames: ["勤怠クラウド料金案内", "会議室の案内"],
		});
		const hints: { consultationTitle: string; names: string[] }[] = [];
		class HintRecordingAi extends FixtureConsultationAi {
			override async transcribe(
				input: Parameters<ConsultationAi["transcribe"]>[0],
			) {
				hints.push({
					consultationTitle: input.consultationTitle,
					names: input.referenceDocumentNames,
				});
				return super.transcribe(input);
			}
		}
		await runConsultationTranscriptionSteps(
			dependenciesWith(new HintRecordingAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(hints).toEqual([
			{
				consultationTitle: "開始時期・勤怠データ移行・価格相談",
				names: ["勤怠クラウド料金案内", "会議室の案内"],
			},
		]);
	});

	it("keeps the status and reports the daily AI limit without failing the consultation", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 2,
		});
		class DailyLimitTranscribingAi extends FixtureConsultationAi {
			override async transcribe() {
				return { status: "failed" as const, reason: "dailyLimit" as const };
			}
		}
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new DailyLimitTranscribingAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toEqual({
			outcome: "processed",
			status: "transcribing",
			failureCode: null,
			processedChunks: 0,
			remainingChunks: 2,
			passageCount: 0,
			aiError: true,
			aiDailyLimit: true,
		});
		expect(store.consultations[0]).toMatchObject({
			status: "transcribing",
			failureCode: null,
		});
	});

	it("keeps the transcribing status when the daily AI limit stops masking or summarising", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 1,
		});
		class DailyLimitSummaryAi extends FixtureConsultationAi {
			override async summarize() {
				return { status: "failed" as const, reason: "dailyLimit" as const };
			}
		}
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new DailyLimitSummaryAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toMatchObject({
			outcome: "processed",
			status: "transcribing",
			failureCode: null,
			aiError: true,
			aiDailyLimit: true,
		});
		expect(store.summaries).toEqual([]);
		expect(store.consultations[0]?.status).toBe("transcribing");
	});

	it("keeps the status and reports aiError while recording", async () => {
		const store = createStore({
			consultation: consultationOf({ status: "recording" }),
			chunkCount: 1,
			recordingStatus: "recording",
		});
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new TranscribeFailingAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toMatchObject({
			outcome: "processed",
			status: "recording",
			aiError: true,
		});
		expect(store.consultations[0]?.status).toBe("recording");
	});

	it("marks the consultation failed with aiUnavailable when summarising fails", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 1,
		});
		class SummaryFailingAi extends FixtureConsultationAi {
			override async summarize() {
				return { status: "failed" as const, reason: "unavailable" as const };
			}
		}
		const outcome = await runConsultationTranscriptionSteps(
			dependenciesWith(new SummaryFailingAi(), store),
			{ tenantId: "t1", consultationId: "c1" },
		);
		expect(outcome).toMatchObject({
			status: "failed",
			failureCode: "aiUnavailable",
		});
		expect(store.summaries).toEqual([]);
	});

	it.each([
		{
			name: "another tenant",
			tenantId: "t2",
			status: "transcribing" as const,
			expected: { outcome: "notFound" },
		},
		{
			name: "awaitingReview",
			tenantId: "t1",
			status: "awaitingReview" as const,
			expected: { outcome: "unchanged", status: "awaitingReview" },
		},
		{
			name: "confirmed",
			tenantId: "t1",
			status: "confirmed" as const,
			expected: { outcome: "unchanged", status: "confirmed" },
		},
		{
			name: "registered",
			tenantId: "t1",
			status: "registered" as const,
			expected: { outcome: "stateConflict" },
		},
	])(
		"returns $expected.outcome for $name",
		async ({ tenantId, status, expected }) => {
			const store = createStore({
				consultation: consultationOf({
					status,
					confirmedAt: status === "confirmed" ? NOW : null,
					confirmedByUserId: status === "confirmed" ? "u1" : null,
				}),
				chunkCount: 1,
			});
			const outcome = await runConsultationTranscriptionSteps(
				dependenciesWith(new FixtureConsultationAi(), store),
				{ tenantId, consultationId: "c1" },
			);
			expect(outcome).toEqual(expected);
			expect(store.passages).toEqual([]);
		},
	);

	it("fails loudly when an audio object is missing", async () => {
		const store = createStore({
			consultation: consultationOf({}),
			chunkCount: 1,
		});
		store.repositories.objects.get = async () => null;
		await expect(
			runConsultationTranscriptionSteps(
				dependenciesWith(new FixtureConsultationAi(), store),
				{
					tenantId: "t1",
					consultationId: "c1",
				},
			),
		).rejects.toThrow("audio object is missing");
	});
});

describe("applyAcceptedMasks and planAcceptedMasks", () => {
	it.each([
		{ name: "no ranges", text: "北川様", ranges: [], expected: "北川様" },
		{
			name: "one range",
			text: "北川様",
			ranges: [{ startChar: 0, endChar: 2 }],
			expected: "■■様",
		},
		{
			name: "overlapping ranges are masked once",
			text: "abcdef",
			ranges: [
				{ startChar: 1, endChar: 4 },
				{ startChar: 2, endChar: 5 },
			],
			expected: "a■■■■f",
		},
	])("$name", ({ text, ranges, expected }) => {
		expect(applyAcceptedMasks(text, ranges)).toBe(expected);
	});

	it.each([
		{
			name: "unknown passage",
			candidate: {
				passageId: "x",
				startChar: 0,
				endChar: 1,
				kind: "personName" as const,
			},
		},
		{
			name: "range beyond the text",
			candidate: {
				passageId: "p1",
				startChar: 0,
				endChar: 9,
				kind: "personName" as const,
			},
		},
		{
			name: "empty range",
			candidate: {
				passageId: "p1",
				startChar: 1,
				endChar: 1,
				kind: "personName" as const,
			},
		},
	])("rejects a candidate with $name", ({ candidate }) => {
		expect(() =>
			planAcceptedMasks([{ id: "p1", text: "北川様" }], [candidate]),
		).toThrow();
	});

	it("drops duplicate candidates", () => {
		const candidate = {
			passageId: "p1",
			startChar: 0,
			endChar: 2,
			kind: "personName" as const,
		};
		const planned = planAcceptedMasks(
			[{ id: "p1", text: "北川様" }],
			[candidate, candidate],
		);
		expect(planned.rows).toHaveLength(1);
		expect(planned.maskedTextByPassageId.get("p1")).toBe("■■様");
	});
});

describe("embedConsultationPassages", () => {
	const passages = Array.from({ length: 65 }, (_, index) => ({
		id: `p${index}`,
		maskedText: `発言${index}`,
	}));

	it("embeds in batches of 64 and stores every row", async () => {
		const stored: PassageEmbeddingRow[] = [];
		const usage: number[] = [];
		const result = await embedConsultationPassages(
			{
				ai: new FixtureConsultationAi(),
				clock: { nowIso: () => NOW },
				newId: () => "u",
				repositories: {
					aiUsage: { record: async (row) => void usage.push(row.inputUnits) },
					passageEmbeddings: {
						insertMany: async (rows) => void stored.push(...rows),
					},
				},
			},
			{ tenantId: "t1", consultationId: "c1", passages },
		);
		expect(result).toEqual({ status: "ok" });
		expect(stored).toHaveLength(65);
		expect(stored[64]).toMatchObject({
			passageId: "p64",
			consultationId: "c1",
			modelId: "@cf/google/embeddinggemma-2",
		});
		expect(usage).toHaveLength(2);
	});

	it("stores nothing when a later batch fails", async () => {
		const stored: PassageEmbeddingRow[] = [];
		const result = await embedConsultationPassages(
			{
				ai: new EmbedFailingAfterAi(2),
				clock: { nowIso: () => NOW },
				newId: () => "u",
				repositories: {
					aiUsage: { record: async () => undefined },
					passageEmbeddings: {
						insertMany: async (rows) => void stored.push(...rows),
					},
				},
			},
			{ tenantId: "t1", consultationId: "c1", passages },
		);
		expect(result).toEqual({ status: "failed", reason: "unavailable" });
		expect(stored).toEqual([]);
	});
});
