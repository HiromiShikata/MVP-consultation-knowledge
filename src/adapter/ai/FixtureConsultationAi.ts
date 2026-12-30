import type {
	AnswerResult,
	ConsultationAi,
	EmbeddingResult,
	MaskCandidate,
	MaskProposalResult,
	SummaryResult,
	TranscribeResult,
} from "../../domain/usecase/consultationPorts";
import {
	CONSULTATION_AI_MODEL_IDS,
	EMBEDDING_DIMENSIONS,
} from "./consultationAiModelIds";
import {
	FIXTURE_ANSWERS,
	FIXTURE_EMBEDDING_KEYWORDS,
	FIXTURE_EVIDENCE_TEXTS,
	FIXTURE_MASK_PERSON_NAMES,
	FIXTURE_SEGMENT_MS,
	FIXTURE_SUMMARIES,
	FIXTURE_TRANSCRIPTS,
} from "./fixtureData";

const CHUNK_MS = 60000;

const evidenceIdsForLabel = (
	label: string,
	evidence: readonly { id: string; text: string }[],
): string[] => {
	const sentence = FIXTURE_EVIDENCE_TEXTS.get(label);
	const matches = evidence.filter(
		(item) => sentence !== undefined && item.text.includes(sentence),
	);
	return matches.length > 0 ? matches.map((item) => item.id) : [label];
};

const findOccurrences = (text: string, name: string): number[] => {
	const starts: number[] = [];
	let index = text.indexOf(name);
	while (index !== -1) {
		starts.push(index);
		index = text.indexOf(name, index + name.length);
	}
	return starts;
};

const toEmbeddingVector = (text: string): number[] => {
	const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
	FIXTURE_EMBEDDING_KEYWORDS.forEach((keyword, index) => {
		vector[index] = text.includes(keyword) ? 1 : 0;
	});
	// The fixed sample statement and the question about that statement use different wording.
	const statement = FIXTURE_EVIDENCE_TEXTS.get("qa-10");
	const policy = FIXTURE_EVIDENCE_TEXTS.get("qa-15");
	if (
		text.includes("小野寺は申請締切について何と案内した？") ||
		text.includes("翌月5日までの申請でよい？") ||
		text.includes("経費締切を過ぎた申請は誰の確認を受ける？") ||
		(policy && text.includes(policy)) ||
		(statement && text.includes(statement))
	) {
		for (let index = 0; index < 64; index += 1)
			vector[EMBEDDING_DIMENSIONS - 1 - index] = 1;
	}
	return vector;
};

export class FixtureConsultationAi implements ConsultationAi {
	readonly mode = "fixture";
	readonly modelIds = CONSULTATION_AI_MODEL_IDS;

	async transcribe(input: {
		window: { sequence: number; startMs: number; wav: Uint8Array };
		language: "ja";
		consultationTitle: string;
	}): Promise<TranscribeResult> {
		const transcript = FIXTURE_TRANSCRIPTS.get(input.consultationTitle);
		if (!transcript) return { status: "failed", reason: "unavailable" };
		const windowEndMs = input.window.startMs + CHUNK_MS;
		return {
			status: "ok",
			segments: transcript
				.filter(
					(utterance) =>
						utterance.startMs >= input.window.startMs &&
						utterance.startMs < windowEndMs,
				)
				.map((utterance) => {
					const startMs = utterance.startMs - input.window.startMs;
					return {
						startMs,
						endMs: startMs + FIXTURE_SEGMENT_MS,
						text: utterance.text,
					};
				}),
		};
	}

	async proposeMasks(input: {
		passages: { id: string; text: string }[];
	}): Promise<MaskProposalResult> {
		const candidates: MaskCandidate[] = input.passages.flatMap((passage) =>
			FIXTURE_MASK_PERSON_NAMES.flatMap((name) =>
				findOccurrences(passage.text, name).map((startChar) => ({
					passageId: passage.id,
					startChar,
					endChar: startChar + name.length,
					kind: "personName" as const,
				})),
			),
		);
		return { status: "ok", candidates };
	}

	async summarize(input: {
		title: string;
		passages: { id: string; startMs: number; maskedText: string }[];
	}): Promise<SummaryResult> {
		const summary = FIXTURE_SUMMARIES.get(input.title);
		if (!summary) return { status: "failed", reason: "unavailable" };
		return { status: "ok", ...summary };
	}

	async embed(input: { texts: string[] }): Promise<EmbeddingResult> {
		return {
			status: "ok",
			modelId: CONSULTATION_AI_MODEL_IDS.embedding,
			vectors: input.texts.map(toEmbeddingVector),
		};
	}

	async answer(input: {
		question: string;
		evidence: {
			id: string;
			kind: "consultationPassage" | "referenceDocumentPassage";
			text: string;
		}[];
	}): Promise<AnswerResult> {
		const entry = FIXTURE_ANSWERS.get(input.question.trim());
		if (!entry)
			return {
				status: "ok",
				answerable: false,
				answerText: null,
				citedEvidenceIds: [],
			};
		const official = input.evidence.find((item) =>
			item.text.includes(FIXTURE_EVIDENCE_TEXTS.get("qa-15") ?? "\0"),
		);
		const statement = input.evidence.find((item) =>
			item.text.includes(FIXTURE_EVIDENCE_TEXTS.get("qa-10") ?? "\0"),
		);
		return {
			status: "ok",
			answerable: true,
			...(input.question.trim() === "翌月5日までの申請でよい？" &&
			official &&
			statement
				? {
						conflictingEvidenceIds: [[official.id, statement.id]] as [
							string,
							string,
						][],
					}
				: {}),
			answerText: entry.answerText,
			citedEvidenceIds: entry.citedEvidenceIds.flatMap((label) =>
				evidenceIdsForLabel(label, input.evidence),
			),
		};
	}
}
