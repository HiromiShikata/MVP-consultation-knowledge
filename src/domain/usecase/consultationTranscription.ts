import type {
	ConsultationFailureCode,
	ConsultationPassage,
	ConsultationPassageMask,
	ConsultationStatus,
	ConsultationSummary,
} from "../consultation/types";
import type { ConsultationManagementRepositories } from "./consultationManagementPorts";
import type {
	ConsultationAi,
	ConsultationRepositories,
	MaskCandidate,
	AiFailure,
} from "./consultationPorts";

export type ConsultationAiUsageOperation =
	"transcription" | "masking" | "summary" | "embedding" | "answer";

export type TranscriptionDependencies = {
	ai: ConsultationAi;
	clock: { nowIso(): string };
	newId: () => string;
	repositories: {
		consultations: Pick<
			ConsultationRepositories["consultations"],
			"findById" | "updateStatus"
		>;
		recordings: Pick<ConsultationRepositories["recordings"], "findActive">;
		chunks: Pick<
			ConsultationRepositories["chunks"],
			"listByRecording" | "markTranscribed"
		>;
		passages: Pick<
			ConsultationRepositories["passages"],
			"listByConsultation" | "maxSequence" | "insertMany" | "updateMaskedText"
		>;
		masks: Pick<
			ConsultationRepositories["masks"],
			"listByConsultation" | "insertMany"
		>;
		summaries: Pick<ConsultationRepositories["summaries"], "find" | "upsert">;
		objects: Pick<ConsultationRepositories["objects"], "get">;
		aiUsage: Pick<ConsultationRepositories["aiUsage"], "record">;
		referenceDocuments: Pick<
			ConsultationManagementRepositories["referenceDocuments"],
			"listByConsultation"
		>;
	};
};

export type TranscriptionStepsOutcome =
	| { outcome: "notFound" }
	| { outcome: "stateConflict" }
	| { outcome: "unchanged"; status: "awaitingReview" | "confirmed" }
	| {
			outcome: "processed";
			status: ConsultationStatus;
			failureCode: ConsultationFailureCode | null;
			processedChunks: number;
			remainingChunks: number;
			passageCount: number;
			aiError: boolean;
			aiDailyLimit: boolean;
	  };

export const CHUNK_DURATION_MS = 60000;
export const CHUNKS_PER_TRANSCRIPTION_STEP = 3;
const PASSAGE_TEXT_MAX_CHARS = 1000;
const PASSAGE_PAGE_SIZE = 200;
const WAV_HEADER_BYTES = 44;
const PCM_BYTES_PER_SECOND = 32000;
const SECONDS_PER_MINUTE = 60;

const splitByCharacters = (text: string, size: number): string[] => {
	const characters = Array.from(text);
	const pieces: string[] = [];
	for (let offset = 0; offset < characters.length; offset += size)
		pieces.push(characters.slice(offset, offset + size).join(""));
	return pieces;
};

export const applyAcceptedMasks = (
	text: string,
	ranges: readonly { startChar: number; endChar: number }[],
): string => {
	const units = text.split("");
	for (const range of ranges)
		for (let index = range.startChar; index < range.endChar; index++)
			units[index] = "■";
	return units.join("");
};

type PlannedMasks = {
	rows: Omit<ConsultationPassageMask, "id">[];
	maskedTextByPassageId: Map<string, string>;
};

export const planAcceptedMasks = (
	passages: readonly { id: string; text: string }[],
	candidates: readonly MaskCandidate[],
): PlannedMasks => {
	const textByPassageId = new Map(
		passages.map((passage) => [passage.id, passage.text]),
	);
	const seenKeys = new Set<string>();
	const rows: Omit<ConsultationPassageMask, "id">[] = [];
	const rangesByPassageId = new Map<
		string,
		{ startChar: number; endChar: number }[]
	>();
	for (const candidate of candidates) {
		const text = textByPassageId.get(candidate.passageId);
		if (text === undefined)
			throw new Error(
				`mask candidate refers to an unknown passage ${candidate.passageId}`,
			);
		if (
			!(
				0 <= candidate.startChar &&
				candidate.startChar < candidate.endChar &&
				candidate.endChar <= text.length
			)
		)
			throw new Error(
				`mask candidate range ${candidate.startChar}-${candidate.endChar} is outside passage ${candidate.passageId}`,
			);
		const key = `${candidate.passageId}:${candidate.startChar}:${candidate.endChar}`;
		if (seenKeys.has(key)) continue;
		seenKeys.add(key);
		rows.push({
			passageId: candidate.passageId,
			startChar: candidate.startChar,
			endChar: candidate.endChar,
			kind: candidate.kind,
			source: "ai",
			decision: "accepted",
		});
		const ranges = rangesByPassageId.get(candidate.passageId) ?? [];
		ranges.push({ startChar: candidate.startChar, endChar: candidate.endChar });
		rangesByPassageId.set(candidate.passageId, ranges);
	}
	const maskedTextByPassageId = new Map<string, string>();
	for (const [passageId, ranges] of rangesByPassageId) {
		const text = textByPassageId.get(passageId) ?? "";
		maskedTextByPassageId.set(passageId, applyAcceptedMasks(text, ranges));
	}
	return { rows, maskedTextByPassageId };
};

const audioMinutesOf = (wav: Uint8Array): number =>
	(wav.byteLength - WAV_HEADER_BYTES) /
	PCM_BYTES_PER_SECOND /
	SECONDS_PER_MINUTE;

export const runConsultationTranscriptionSteps = async (
	dependencies: TranscriptionDependencies,
	input: { tenantId: string; consultationId: string },
): Promise<TranscriptionStepsOutcome> => {
	const { ai, clock, newId, repositories } = dependencies;
	const consultation = await repositories.consultations.findById(
		input.tenantId,
		input.consultationId,
	);
	if (consultation === null) return { outcome: "notFound" };
	if (
		consultation.status === "awaitingReview" ||
		consultation.status === "confirmed"
	)
		return { outcome: "unchanged", status: consultation.status };
	if (
		consultation.status !== "recording" &&
		consultation.status !== "transcribing"
	)
		return { outcome: "stateConflict" };
	const recording = await repositories.recordings.findActive(consultation.id);
	if (recording === null) return { outcome: "stateConflict" };

	const usageModelId = (operation: ConsultationAiUsageOperation): string =>
		ai.mode === "fixture"
			? `fixture:${ai.modelIds[operation]}`
			: ai.modelIds[operation];

	const recordUsage = async (
		operation: ConsultationAiUsageOperation,
		units: { inputUnits: number; outputUnits: number },
	) =>
		repositories.aiUsage.record({
			id: newId(),
			tenantId: consultation.tenantId,
			operation,
			modelId: usageModelId(operation),
			consultationId: consultation.id,
			questionId: null,
			inputUnits: units.inputUnits,
			outputUnits: units.outputUnits,
			createdAt: clock.nowIso(),
		});

	const pendingChunks = (
		await repositories.chunks.listByRecording(recording.id)
	)
		.filter((chunk) => chunk.transcribedAt === null)
		.sort((left, right) => left.sequence - right.sequence);
	const batch = pendingChunks.slice(0, CHUNKS_PER_TRANSCRIPTION_STEP);
	let processedChunks = 0;

	const failConsultation = async (failureCode: ConsultationFailureCode) => {
		await repositories.consultations.updateStatus(
			consultation.tenantId,
			consultation.id,
			{
				status: "failed",
				failureCode,
			},
		);
		return failureCode;
	};

	const referenceDocumentNames =
		batch.length === 0
			? []
			: (
					await repositories.referenceDocuments.listByConsultation(
						consultation.id,
					)
				).map((document) => document.name);

	for (const chunk of batch) {
		const wav = await repositories.objects.get(chunk.objectKey);
		if (wav === null)
			throw new Error(
				`audio object is missing for recording ${recording.id} chunk ${chunk.sequence}`,
			);
		const chunkStartMs = (chunk.sequence - 1) * CHUNK_DURATION_MS;
		const result = await ai.transcribe({
			window: { sequence: chunk.sequence, startMs: chunkStartMs, wav },
			language: "ja",
			consultationTitle: consultation.title,
			referenceDocumentNames,
			subject: { kind: "consultation", id: consultation.id },
		});
		if (result.status === "failed") {
			const passageCount = await repositories.passages.maxSequence(
				consultation.id,
			);
			const aiDailyLimit = result.reason === "dailyLimit";
			if (consultation.status === "recording" || aiDailyLimit)
				return {
					outcome: "processed",
					status: consultation.status,
					failureCode: null,
					processedChunks,
					remainingChunks: pendingChunks.length - processedChunks,
					passageCount,
					aiError: true,
					aiDailyLimit,
				};
			const failureCode = await failConsultation("transcriptionUnavailable");
			return {
				outcome: "processed",
				status: "failed",
				failureCode,
				processedChunks,
				remainingChunks: pendingChunks.length - processedChunks,
				passageCount,
				aiError: false,
				aiDailyLimit: false,
			};
		}

		const rows: ConsultationPassage[] = [];
		let sequence = await repositories.passages.maxSequence(consultation.id);
		for (const segment of result.segments) {
			for (const piece of splitByCharacters(
				segment.text,
				PASSAGE_TEXT_MAX_CHARS,
			)) {
				sequence += 1;
				rows.push({
					id: newId(),
					consultationId: consultation.id,
					recordingId: recording.id,
					sequence,
					startMs: chunkStartMs + segment.startMs,
					endMs: chunkStartMs + segment.endMs,
					text: piece,
					maskedText: piece,
					speaker: null,
					expertNote: null,
				});
			}
		}
		if (rows.length > 0) await repositories.passages.insertMany(rows);
		await recordUsage("transcription", {
			inputUnits: audioMinutesOf(wav),
			outputUnits: 0,
		});
		await repositories.chunks.markTranscribed(
			recording.id,
			chunk.sequence,
			clock.nowIso(),
		);
		processedChunks += 1;
	}

	const remainingChunks = pendingChunks.length - processedChunks;
	const passageCount = await repositories.passages.maxSequence(consultation.id);
	const progressOutcome = (
		status: ConsultationStatus,
		failureCode: ConsultationFailureCode | null,
		aiError: boolean,
		aiDailyLimit = false,
	): TranscriptionStepsOutcome => ({
		outcome: "processed",
		status,
		failureCode,
		processedChunks,
		remainingChunks,
		passageCount,
		aiError,
		aiDailyLimit,
	});

	if (consultation.status === "recording" || remainingChunks > 0)
		return progressOutcome(consultation.status, null, false);

	const loadPassages = async () => {
		const passages: ConsultationPassage[] = [];
		let offset = 0;
		for (;;) {
			const page = await repositories.passages.listByConsultation(
				consultation.id,
				PASSAGE_PAGE_SIZE,
				offset,
			);
			passages.push(...page.items);
			offset += page.items.length;
			if (page.items.length === 0 || offset >= page.total) return passages;
		}
	};

	let passages = await loadPassages();
	const existingMasks = await repositories.masks.listByConsultation(
		consultation.id,
	);
	if (existingMasks.length === 0) {
		const proposal = await ai.proposeMasks({
			passages: passages.map((passage) => ({
				id: passage.id,
				text: passage.text,
			})),
			subject: { kind: "consultation", id: consultation.id },
		});
		if (proposal.status === "failed") {
			if (proposal.reason === "dailyLimit")
				return progressOutcome(consultation.status, null, true, true);
			const failureCode = await failConsultation("aiUnavailable");
			return progressOutcome("failed", failureCode, false);
		}
		await recordUsage("masking", {
			inputUnits: passages.reduce(
				(total, passage) => total + passage.text.length,
				0,
			),
			outputUnits: JSON.stringify(proposal.candidates).length,
		});
		const planned = planAcceptedMasks(
			passages.map((passage) => ({ id: passage.id, text: passage.text })),
			proposal.candidates,
		);
		if (planned.rows.length > 0)
			await repositories.masks.insertMany(
				planned.rows.map((row) => ({ ...row, id: newId() })),
			);
		for (const [passageId, maskedText] of planned.maskedTextByPassageId)
			await repositories.passages.updateMaskedText(passageId, maskedText);
		passages = await loadPassages();
	}

	if ((await repositories.summaries.find(consultation.id)) === null) {
		const summaryInput = passages.map((passage) => ({
			id: passage.id,
			startMs: passage.startMs,
			maskedText: passage.maskedText,
		}));
		const summary = await ai.summarize({
			title: consultation.title,
			passages: summaryInput,
			subject: { kind: "consultation", id: consultation.id },
		});
		if (summary.status === "failed") {
			if (summary.reason === "dailyLimit")
				return progressOutcome(consultation.status, null, true, true);
			const failureCode = await failConsultation("aiUnavailable");
			return progressOutcome("failed", failureCode, false);
		}
		await recordUsage("summary", {
			inputUnits: summaryInput.reduce(
				(total, passage) => total + passage.maskedText.length,
				0,
			),
			outputUnits:
				summary.desireText.length +
				summary.decisionText.length +
				summary.decisionReasonText.length +
				summary.nextActionText.length,
		});
		const row: ConsultationSummary = {
			consultationId: consultation.id,
			desireText: summary.desireText,
			decisionText: summary.decisionText,
			decisionReasonText: summary.decisionReasonText,
			nextActionText: summary.nextActionText,
			source: "ai",
			updatedByUserId: null,
			updatedAt: clock.nowIso(),
		};
		await repositories.summaries.upsert(row);
	}

	await repositories.consultations.updateStatus(
		consultation.tenantId,
		consultation.id,
		{
			status: "awaitingReview",
			failureCode: null,
		},
	);
	return progressOutcome("awaitingReview", null, false);
};

export type PassageEmbeddingRow = {
	passageId: string;
	consultationId: string;
	modelId: string;
	vector: number[];
};

export type EmbeddingDependencies = {
	ai: ConsultationAi;
	clock: { nowIso(): string };
	newId: () => string;
	repositories: {
		aiUsage: Pick<ConsultationRepositories["aiUsage"], "record">;
		passageEmbeddings: {
			insertMany(rows: PassageEmbeddingRow[]): Promise<void>;
		};
	};
};

export const EMBEDDING_CALL_MAX_TEXTS = 64;

export const embedConsultationPassages = async (
	dependencies: EmbeddingDependencies,
	input: {
		tenantId: string;
		consultationId: string;
		passages: readonly { id: string; maskedText: string }[];
	},
): Promise<
	{ status: "ok" } | { status: "failed"; reason: AiFailure["reason"] }
> => {
	const { ai, clock, newId, repositories } = dependencies;
	const rows: PassageEmbeddingRow[] = [];
	for (
		let offset = 0;
		offset < input.passages.length;
		offset += EMBEDDING_CALL_MAX_TEXTS
	) {
		const batch = input.passages.slice(
			offset,
			offset + EMBEDDING_CALL_MAX_TEXTS,
		);
		const texts = batch.map((passage) => passage.maskedText);
		const result = await ai.embed({
			texts,
			subject: { kind: "consultation", id: input.consultationId },
		});
		if (result.status === "failed")
			return { status: "failed", reason: result.reason };
		const vectorOf = (index: number): number[] => {
			const vector = result.vectors[index];
			if (vector === undefined)
				throw new Error(`embedding result has no vector for index ${index}`);
			return vector;
		};
		batch.forEach((passage, index) => {
			rows.push({
				passageId: passage.id,
				consultationId: input.consultationId,
				modelId: result.modelId,
				vector: vectorOf(index),
			});
		});
		await repositories.aiUsage.record({
			id: newId(),
			tenantId: input.tenantId,
			operation: "embedding",
			modelId:
				ai.mode === "fixture" ? `fixture:${result.modelId}` : result.modelId,
			consultationId: input.consultationId,
			questionId: null,
			inputUnits: texts.reduce((total, text) => total + text.length, 0),
			outputUnits: 0,
			createdAt: clock.nowIso(),
		});
	}
	if (rows.length > 0) await repositories.passageEmbeddings.insertMany(rows);
	return { status: "ok" };
};
