import type { NeuronReservation } from "./reserveAiNeurons";
import { evidenceConflictParse } from "../../domain/consultation/evidenceConflict";
import type {
	AiSubject,
	AnswerEvidence,
	AnswerResult,
	AudioWindow,
	ConsultationAi,
	EmbeddingResult,
	MaskCandidate,
	MaskProposalResult,
	SummaryResult,
	TranscribeResult,
	TranscriptSegment,
} from "../../domain/usecase/consultationPorts";
import {
	CONSULTATION_AI_MODEL_IDS,
	EMBEDDING_DIMENSIONS,
} from "./consultationAiModelIds";
import { errorKindOf } from "../errorKindOf";
import {
	estimateRequestNeurons,
	type AiUsageOperation,
} from "./workersAiNeuronBudget";
import {
	inspectWavChunk,
	RECORDING_BYTES_PER_SECOND,
} from "../../domain/usecase/consultationRecordingAudio";

export type WorkersAiRun = (
	model: string,
	input: Record<string, unknown>,
) => Promise<unknown>;

export type AiFailureDetail = {
	operation: string;
	subject: AiSubject;
	reason: "callFailed" | "unexpectedShape" | "textWithoutJson";
	errorKind: string | null;
	responseLength: number | null;
};

export type WorkersAiDependencies = {
	run: WorkersAiRun;
	reserveNeurons: (neurons: number) => Promise<NeuronReservation>;
	logError: (message: string, detail: AiFailureDetail) => void;
};

const lengthOfOutput = (output: unknown): number =>
	JSON.stringify(output)?.length ?? 0;

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

export const encodeBase64 = (bytes: Uint8Array): string => {
	const CHUNK_SIZE = 0x8000;
	let binary = "";
	for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
		binary += String.fromCharCode(
			...bytes.subarray(offset, offset + CHUNK_SIZE),
		);
	}
	return btoa(binary);
};

const WHISPER_PROMPT_MAX_CHARACTERS = 200;

export const buildWhisperInput = (input: {
	window: AudioWindow;
	consultationTitle: string;
	referenceDocumentNames: string[];
}): JsonObject => ({
	audio: encodeBase64(input.window.wav),
	task: "transcribe",
	language: "ja",
	vad_filter: true,
	initial_prompt: [input.consultationTitle, ...input.referenceDocumentNames]
		.map((name) => `${name}。`)
		.join("")
		.slice(0, WHISPER_PROMPT_MAX_CHARACTERS),
});

export const readWhisperSegments = (
	output: unknown,
): TranscriptSegment[] | null => {
	if (!isObject(output) || !Array.isArray(output.segments)) return null;
	const segments: TranscriptSegment[] = [];
	for (const item of output.segments) {
		if (
			!isObject(item) ||
			!isFiniteNumber(item.start) ||
			!isFiniteNumber(item.end) ||
			!isString(item.text)
		)
			return null;
		segments.push({
			startMs: Math.round(item.start * 1000),
			endMs: Math.round(item.end * 1000),
			text: item.text.trim(),
		});
	}
	return segments.filter((segment) => segment.text.length > 0);
};

export type ReplyFormat = { name: string; schema: JsonObject };

export const buildChatInput = (
	system: string,
	user: string,
	maxTokens: number,
	replyFormat: ReplyFormat,
): JsonObject => ({
	messages: [
		{ role: "system", content: system },
		{ role: "user", content: user },
	],
	max_completion_tokens: maxTokens,
	chat_template_kwargs: { enable_thinking: false },
	temperature: 0,
	response_format: {
		type: "json_schema",
		json_schema: {
			name: replyFormat.name,
			strict: true,
			schema: replyFormat.schema,
		},
	},
});

export const readChatText = (output: unknown): string | null => {
	if (!isObject(output) || !Array.isArray(output.choices)) return null;
	const first: unknown = output.choices[0];
	if (!isObject(first) || !isObject(first.message)) return null;
	return isString(first.message.content) ? first.message.content : null;
};

export const parseJsonFromText = (text: string): unknown => {
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start === -1 || end < start) return null;
	try {
		return JSON.parse(text.slice(start, end + 1));
	} catch {
		return null;
	}
};

export const readEmbeddingVectors = (
	output: unknown,
	expectedCount: number,
): number[][] | null => {
	if (!isObject(output) || !Array.isArray(output.data)) return null;
	const items = output.data as unknown[];
	if (items.length !== expectedCount) return null;
	const result: number[][] = [];
	for (const [position, item] of items.entries()) {
		if (!isObject(item) || item.index !== position) return null;
		const vector = item.embedding;
		if (
			!Array.isArray(vector) ||
			vector.length !== EMBEDDING_DIMENSIONS ||
			!vector.every(isFiniteNumber)
		)
			return null;
		result.push(vector as number[]);
	}
	return result;
};

const findAllOccurrences = (text: string, name: string): number[] => {
	const starts: number[] = [];
	let index = text.indexOf(name);
	while (index !== -1) {
		starts.push(index);
		index = text.indexOf(name, index + name.length);
	}
	return starts;
};

const MASK_SYSTEM_PROMPT =
	'発言から個人の名前だけを抜き出し、JSON {"items":[{"passageId":string,"names":string[]}]} だけで返す。';

const SUMMARY_SYSTEM_PROMPT = [
	'相談の発言から要点を作り、JSON {"desireText":string,"decisionText":string,"decisionReasonText":string,"nextActionText":string} だけで返す。',
	"desireText には、お客様や御家族の希望（社員や家族の思いに関わるものを含む）を一つも落とさず入れる。",
	"decisionReasonText には、会話の中で述べられた、判断や断りや順番の理由（「〜ので」「〜ため」「〜から」と続く説明を含む）を、根拠になった数字や条件とともに書く。理由が一つも述べられていないときだけ「会話の中では述べられていません」と書く。後でする作業は nextActionText に書く。",
	"発言にないことは書かない。",
].join("");

const ANSWER_SYSTEM_PROMPT =
	'根拠だけから質問に答える。answerText は体言止めを避けた丁寧な完結した文で書き、最初の文に結論と発言者または資料名を入れる。根拠の sourceName は資料名または発言者名であり、名前がない場合は「発言者不明」と書き、名前を推測しない。不明な場合も何の発言や資料から分からないかを書く。根拠が食い違う場合は信頼度の高い根拠を優先して答え、食い違いは根拠 ID の組として返す。資料に定めがあるときは、その定めを結論にする。質問が確約や約束の有無を前提にしていて、根拠の中で確約や約束をしていないと分かるときは、answerable を true にし、確約や約束をしていないことと、代わりに何と述べているかを書く。質問に関係する根拠が一つもないときだけ answerable を false にする。citedEvidenceIds には答えに使った根拠の ID をすべて入れ、ないときは空の配列にする。JSON {"answerable":boolean,"answerText":string|null,"citedEvidenceIds":string[],"conflictingEvidenceIds":string[][]} だけで返す。';

const schemaString: JsonObject = { type: "string" };
const schemaBoolean: JsonObject = { type: "boolean" };
const schemaObject = (properties: JsonObject): JsonObject => ({
	type: "object",
	properties,
	required: Object.keys(properties),
	additionalProperties: false,
});
const schemaArray = (items: JsonObject): JsonObject => ({
	type: "array",
	items,
});

const MASK_REPLY_FORMAT: ReplyFormat = {
	name: "mask",
	schema: schemaObject({
		items: schemaArray(
			schemaObject({
				passageId: schemaString,
				names: schemaArray(schemaString),
			}),
		),
	}),
};

const SUMMARY_REPLY_FORMAT: ReplyFormat = {
	name: "summary",
	schema: schemaObject({
		desireText: schemaString,
		decisionText: schemaString,
		decisionReasonText: schemaString,
		nextActionText: schemaString,
	}),
};

const ANSWER_REPLY_FORMAT: ReplyFormat = {
	name: "answer",
	schema: schemaObject({
		answerable: schemaBoolean,
		answerText: { type: ["string", "null"] },
		citedEvidenceIds: schemaArray(schemaString),
		conflictingEvidenceIds: schemaArray(schemaArray(schemaString)),
	}),
};

const DAILY_LIMIT_REACHED = Symbol("dailyLimitReached");

export class WorkersAiConsultationAi implements ConsultationAi {
	readonly mode = "workersAi";
	readonly modelIds = CONSULTATION_AI_MODEL_IDS;

	constructor(private readonly dependencies: WorkersAiDependencies) {}

	private async callModel(
		model: string,
		input: Record<string, unknown>,
		operation: AiUsageOperation | "transcribe",
		subject: AiSubject,
		audioMinutes?: number,
	): Promise<unknown> {
		const usageOperation: AiUsageOperation =
			operation === "transcribe" ? "transcription" : operation;
		const neurons = estimateRequestNeurons(usageOperation, input, audioMinutes);
		const reservation = await this.dependencies.reserveNeurons(neurons);
		if (reservation === "limitReached") return DAILY_LIMIT_REACHED;
		if (reservation === "unavailable") return null;
		try {
			return await this.dependencies.run(model, input);
		} catch (error) {
			this.dependencies.logError(`workersAi ${operation} failed`, {
				operation,
				subject,
				reason: "callFailed",
				errorKind: errorKindOf(error),
				responseLength: null,
			});
			return null;
		}
	}

	async transcribe(input: {
		window: AudioWindow;
		language: "ja";
		consultationTitle: string;
		referenceDocumentNames: string[];
		subject: AiSubject;
	}): Promise<TranscribeResult> {
		const wav = inspectWavChunk(input.window.wav);
		if (wav.status !== "valid" || wav.dataBytes === 0)
			return { status: "failed", reason: "unavailable" };
		const output = await this.callModel(
			this.modelIds.transcription,
			buildWhisperInput(input),
			"transcribe",
			input.subject,
			wav.dataBytes / RECORDING_BYTES_PER_SECOND / 60,
		);
		if (output === DAILY_LIMIT_REACHED)
			return { status: "failed", reason: "dailyLimit" };
		if (output === null) return { status: "failed", reason: "unavailable" };
		const segments = readWhisperSegments(output);
		if (segments === null) {
			this.dependencies.logError(
				"workersAi transcribe returned an unexpected shape",
				{
					operation: "transcribe",
					subject: input.subject,
					reason: "unexpectedShape",
					errorKind: null,
					responseLength: lengthOfOutput(output),
				},
			);
			return { status: "failed", reason: "unavailable" };
		}
		return { status: "ok", segments };
	}

	async proposeMasks(input: {
		passages: { id: string; text: string }[];
		subject: AiSubject;
	}): Promise<MaskProposalResult> {
		const output = await this.callModel(
			this.modelIds.masking,
			buildChatInput(
				MASK_SYSTEM_PROMPT,
				JSON.stringify(input.passages),
				4096,
				MASK_REPLY_FORMAT,
			),
			"masking",
			input.subject,
		);
		if (output === DAILY_LIMIT_REACHED)
			return { status: "failed", reason: "dailyLimit" };
		const parsed = this.parseChat(output, "masking", input.subject);
		if (parsed === null) return { status: "failed", reason: "unavailable" };
		const items =
			isObject(parsed) && Array.isArray(parsed.items) ? parsed.items : null;
		if (items === null) return { status: "failed", reason: "unavailable" };
		const candidates: MaskCandidate[] = [];
		for (const passage of input.passages) {
			const entry = items.find(
				(item) => isObject(item) && item.passageId === passage.id,
			);
			if (!isObject(entry) || !Array.isArray(entry.names)) continue;
			for (const name of entry.names) {
				if (!isString(name) || name.length === 0) continue;
				for (const startChar of findAllOccurrences(passage.text, name)) {
					candidates.push({
						passageId: passage.id,
						startChar,
						endChar: startChar + name.length,
						kind: "personName",
					});
				}
			}
		}
		return { status: "ok", candidates };
	}

	async summarize(input: {
		title: string;
		passages: { id: string; startMs: number; maskedText: string }[];
		subject: AiSubject;
	}): Promise<SummaryResult> {
		const output = await this.callModel(
			this.modelIds.summary,
			buildChatInput(
				SUMMARY_SYSTEM_PROMPT,
				JSON.stringify({ title: input.title, passages: input.passages }),
				2048,
				SUMMARY_REPLY_FORMAT,
			),
			"summary",
			input.subject,
		);
		if (output === DAILY_LIMIT_REACHED)
			return { status: "failed", reason: "dailyLimit" };
		const parsed = this.parseChat(output, "summary", input.subject);
		if (
			!isObject(parsed) ||
			!isString(parsed.desireText) ||
			!isString(parsed.decisionText) ||
			!isString(parsed.decisionReasonText) ||
			!isString(parsed.nextActionText)
		)
			return { status: "failed", reason: "unavailable" };
		return {
			status: "ok",
			desireText: parsed.desireText,
			decisionText: parsed.decisionText,
			decisionReasonText: parsed.decisionReasonText,
			nextActionText: parsed.nextActionText,
		};
	}

	async embed(input: {
		texts: string[];
		subject: AiSubject;
	}): Promise<EmbeddingResult> {
		const output = await this.callModel(
			this.modelIds.embedding,
			{ input: input.texts },
			"embedding",
			input.subject,
		);
		if (output === DAILY_LIMIT_REACHED)
			return { status: "failed", reason: "dailyLimit" };
		if (output === null) return { status: "failed", reason: "unavailable" };
		const vectors = readEmbeddingVectors(output, input.texts.length);
		if (vectors === null) {
			this.dependencies.logError(
				"workersAi embedding returned an unexpected shape",
				{
					operation: "embedding",
					subject: input.subject,
					reason: "unexpectedShape",
					errorKind: null,
					responseLength: lengthOfOutput(output),
				},
			);
			return { status: "failed", reason: "unavailable" };
		}
		return { status: "ok", modelId: this.modelIds.embedding, vectors };
	}

	async answer(input: {
		question: string;
		evidence: AnswerEvidence[];
		subject: AiSubject;
	}): Promise<AnswerResult> {
		const output = await this.callModel(
			this.modelIds.answer,
			buildChatInput(
				ANSWER_SYSTEM_PROMPT,
				JSON.stringify({ question: input.question, evidence: input.evidence }),
				2048,
				ANSWER_REPLY_FORMAT,
			),
			"answer",
			input.subject,
		);
		if (output === DAILY_LIMIT_REACHED)
			return { status: "failed", reason: "dailyLimit" };
		const parsed = this.parseChat(output, "answer", input.subject);
		if (!isObject(parsed) || typeof parsed.answerable !== "boolean")
			return { status: "failed", reason: "unavailable" };
		const citedIds =
			parsed.citedEvidenceIds ?? (parsed.answerable ? undefined : []);
		if (!Array.isArray(citedIds) || !citedIds.every(isString))
			return { status: "failed", reason: "unavailable" };
		return {
			status: "ok",
			answerable: parsed.answerable,
			answerText: isString(parsed.answerText) ? parsed.answerText : null,
			citedEvidenceIds: citedIds,
			...(Object.hasOwn(parsed, "conflictingEvidenceIds")
				? {
						conflictingEvidenceIds: evidenceConflictParse(
							parsed.conflictingEvidenceIds,
							input.evidence.map((item) => item.id),
						),
					}
				: {}),
		};
	}

	private parseChat(
		output: unknown,
		operation: string,
		subject: AiSubject,
	): unknown {
		if (output === null) return null;
		const text = readChatText(output);
		if (text === null) {
			this.dependencies.logError(
				`workersAi ${operation} returned an unexpected shape`,
				{
					operation: operation,
					subject,
					reason: "unexpectedShape",
					errorKind: null,
					responseLength: lengthOfOutput(output),
				},
			);
			return null;
		}
		const parsed = parseJsonFromText(text);
		if (parsed === null)
			this.dependencies.logError(
				`workersAi ${operation} returned text without JSON`,
				{
					operation: operation,
					subject,
					reason: "textWithoutJson",
					errorKind: null,
					responseLength: text.length,
				},
			);
		return parsed;
	}
}
