export const CONSULTATION_AI_MODEL_IDS = {
	transcription: "@cf/openai/whisper-large-v3-turbo",
	masking: "@cf/google/gemma-4-26b-a4b-it",
	summary: "@cf/google/gemma-4-26b-a4b-it",
	embedding: "@cf/google/embeddinggemma-2",
	answer: "@cf/google/gemma-4-26b-a4b-it",
} as const;

export const EMBEDDING_DIMENSIONS = 768;
