export const DAILY_NEURON_LIMIT = 9000;

// https://developers.cloudflare.com/workers-ai/platform/pricing/
// Whisper model page: https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/
// $0.000513/minute / ($0.011/1000 neurons) = 46.63636...; round up.
// https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
// https://developers.cloudflare.com/workers-ai/models/embeddinggemma-2/
const NEURONS_PER_AUDIO_MINUTE = 46.64;
const NEURONS_PER_MILLION_GEMMA_INPUT_TOKENS = 9091;
const NEURONS_PER_MILLION_GEMMA_OUTPUT_TOKENS = 27273;
const NEURONS_PER_MILLION_EMBEDDING_INPUT_TOKENS = 155;

export type AiUsageOperation =
	"transcription" | "masking" | "summary" | "embedding" | "answer";

export type AiUsageRow = {
	operation: AiUsageOperation;
	inputUnits: number;
	outputUnits: number;
};

export const estimateNeurons = (row: AiUsageRow): number => {
	if (row.operation === "transcription")
		return row.inputUnits * NEURONS_PER_AUDIO_MINUTE;
	if (row.operation === "embedding")
		return (
			(row.inputUnits * NEURONS_PER_MILLION_EMBEDDING_INPUT_TOKENS) / 1_000_000
		);
	return (
		(row.inputUnits * NEURONS_PER_MILLION_GEMMA_INPUT_TOKENS +
			row.outputUnits * NEURONS_PER_MILLION_GEMMA_OUTPUT_TOKENS) /
		1_000_000
	);
};

export const sumEstimatedNeurons = (rows: readonly AiUsageRow[]): number =>
	rows.reduce((total, row) => total + estimateNeurons(row), 0);

export const isDailyNeuronLimitReached = (usedNeurons: number): boolean =>
	usedNeurons >= DAILY_NEURON_LIMIT;

export const startOfUtcDayIso = (nowIso: string): string => {
	const now = new Date(Date.parse(nowIso));
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
	).toISOString();
};

export class ConsultationAiDailyLimitError extends Error {
	constructor(readonly usedNeurons: number) {
		super(`daily AI limit reached: ${usedNeurons} estimated neurons used`);
		this.name = "ConsultationAiDailyLimitError";
	}
}

// UTF-8 bytes overestimate token count for the actual serialized request; the
// allowance covers the provider's chat template and per-input special tokens.
export function estimateRequestNeurons(
	operation: AiUsageOperation,
	input: Record<string, unknown>,
	audioMinutes?: number,
): number {
	if (operation === "transcription") {
		if (
			audioMinutes === undefined ||
			!Number.isFinite(audioMinutes) ||
			audioMinutes <= 0
		)
			throw new Error("Invalid audio duration");
		return estimateNeurons({
			operation,
			inputUnits: audioMinutes,
			outputUnits: 0,
		});
	}
	const bytes = new TextEncoder().encode(JSON.stringify(input)).length;
	const count =
		operation === "embedding" && Array.isArray(input.text)
			? input.text.length
			: 1;
	const inputUnits = bytes * 2 + 1024 * Math.max(count, 1);
	const outputUnits =
		operation === "embedding" ? 0 : input.max_completion_tokens;
	if (
		typeof outputUnits !== "number" ||
		!Number.isSafeInteger(outputUnits) ||
		outputUnits < 0 ||
		(operation !== "embedding" && outputUnits === 0)
	)
		throw new Error("Missing output token limit");
	return estimateNeurons({ operation, inputUnits, outputUnits });
}
