import { describe, expect, it } from "vitest";
import {
	buildChatInput,
	buildWhisperInput,
	encodeBase64,
	parseJsonFromText,
	readChatText,
	readEmbeddingVectors,
	readWhisperSegments,
	WorkersAiConsultationAi,
	type WorkersAiRun,
} from "./WorkersAiConsultationAi";

describe("request and response mapping", () => {
	it.each([
		{ name: "empty bytes", bytes: new Uint8Array([]), expected: "" },
		{ name: "ASCII bytes", bytes: new Uint8Array([72, 105]), expected: "SGk=" },
		{
			name: "bytes beyond one encoding block",
			bytes: new Uint8Array(0x8001).fill(65),
			expected: btoa("A".repeat(0x8001)),
		},
	])("encodes $name as base64", ({ bytes, expected }) => {
		expect(encodeBase64(bytes)).toBe(expected);
	});

	it.each([
		{
			name: "the consultation title and every reference document name",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
			referenceDocumentNames: ["勤怠クラウド料金案内", "会議室の案内"],
			expected:
				"開始時期・勤怠データ移行・価格相談。勤怠クラウド料金案内。会議室の案内。",
		},
		{
			name: "the title alone when no document is registered",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
			referenceDocumentNames: [],
			expected: "開始時期・勤怠データ移行・価格相談。",
		},
		{
			name: "at most 200 characters",
			consultationTitle: "あ".repeat(150),
			referenceDocumentNames: ["い".repeat(150)],
			expected: `${"あ".repeat(150)}。${"い".repeat(49)}`,
		},
	])("hints whisper with $name", ({ expected, ...names }) => {
		expect(
			buildWhisperInput({
				window: {
					sequence: 1,
					startMs: 0,
					wav: new Uint8Array([72, 105]),
				},
				...names,
			}),
		).toEqual({
			audio: "SGk=",
			task: "transcribe",
			language: "ja",
			vad_filter: true,
			initial_prompt: expected,
		});
	});

	it.each([
		{
			name: "converts seconds to milliseconds and drops empty text",
			output: {
				segments: [
					{ start: 0.5, end: 2.25, text: " こんにちは " },
					{ start: 3, end: 4, text: "   " },
				],
			},
			expected: [{ startMs: 500, endMs: 2250, text: "こんにちは" }],
		},
		{
			name: "returns null when a segment lacks its timing",
			output: { segments: [{ text: "x" }] },
			expected: null,
		},
		{
			name: "returns null without a segments array",
			output: {},
			expected: null,
		},
	])("$name", ({ output, expected }) => {
		expect(readWhisperSegments(output)).toEqual(expected);
	});

	it("builds a chat input with the system and user messages", () => {
		expect(
			buildChatInput("sys", "usr", 100, {
				name: "reply",
				schema: { type: "object" },
			}),
		).toEqual({
			messages: [
				{ role: "system", content: "sys" },
				{ role: "user", content: "usr" },
			],
			max_completion_tokens: 100,
			chat_template_kwargs: { enable_thinking: false },
			temperature: 0,
			response_format: {
				type: "json_schema",
				json_schema: {
					name: "reply",
					strict: true,
					schema: { type: "object" },
				},
			},
		});
	});

	it.each([
		{
			name: "masking",
			call: (ai: WorkersAiConsultationAi) =>
				ai.proposeMasks({
					passages: [{ id: "p1", text: "田中さんと話した" }],
					subject: { kind: "consultation", id: "consultation-1" } as const,
				}),
			maxCompletionTokens: 4096,
			jsonSchema: {
				name: "mask",
				strict: true,
				schema: {
					type: "object",
					properties: {
						items: {
							type: "array",
							items: {
								type: "object",
								properties: {
									passageId: { type: "string" },
									names: { type: "array", items: { type: "string" } },
								},
								required: ["passageId", "names"],
								additionalProperties: false,
							},
						},
					},
					required: ["items"],
					additionalProperties: false,
				},
			},
		},
		{
			name: "summary",
			call: (ai: WorkersAiConsultationAi) =>
				ai.summarize({
					title: "相談",
					passages: [{ id: "p1", startMs: 0, maskedText: "発言" }],
					subject: { kind: "consultation", id: "consultation-1" } as const,
				}),
			maxCompletionTokens: 2048,
			jsonSchema: {
				name: "summary",
				strict: true,
				schema: {
					type: "object",
					properties: {
						desireText: { type: "string" },
						decisionText: { type: "string" },
						decisionReasonText: { type: "string" },
						nextActionText: { type: "string" },
					},
					required: [
						"desireText",
						"decisionText",
						"decisionReasonText",
						"nextActionText",
					],
					additionalProperties: false,
				},
			},
		},
		{
			name: "answer",
			call: (ai: WorkersAiConsultationAi) =>
				ai.answer({
					question: "q",
					evidence: [],
					subject: { kind: "question", id: "question-1" } as const,
				}),
			maxCompletionTokens: 2048,
			jsonSchema: {
				name: "answer",
				strict: true,
				schema: {
					type: "object",
					properties: {
						answerable: { type: "boolean" },
						answerText: { type: ["string", "null"] },
						citedEvidenceIds: { type: "array", items: { type: "string" } },
						conflictingEvidenceIds: {
							type: "array",
							items: { type: "array", items: { type: "string" } },
						},
					},
					required: [
						"answerable",
						"answerText",
						"citedEvidenceIds",
						"conflictingEvidenceIds",
					],
					additionalProperties: false,
				},
			},
		},
	])(
		"sends the $name request with its own JSON schema response_format",
		async ({ call, maxCompletionTokens, jsonSchema }) => {
			const calls: Record<string, unknown>[] = [];
			const { ai } = createAi(async (_model, input) => {
				calls.push(input);
				return { choices: [{ message: { content: "{}" } }] };
			});
			await call(ai);
			expect(calls).toHaveLength(1);
			expect(calls[0]).toEqual({
				messages: expect.any(Array),
				max_completion_tokens: maxCompletionTokens,
				chat_template_kwargs: { enable_thinking: false },
				temperature: 0,
				response_format: { type: "json_schema", json_schema: jsonSchema },
			});
		},
	);

	it.each([
		{
			name: "reads the first choice",
			output: { choices: [{ message: { content: "a" } }] },
			expected: "a",
		},
		{ name: "returns null without choices", output: {}, expected: null },
		{
			name: "returns null when content is not text",
			output: { choices: [{ message: {} }] },
			expected: null,
		},
	])("$name", ({ output, expected }) => {
		expect(readChatText(output)).toBe(expected);
	});

	it.each([
		{
			name: "extracts JSON wrapped in prose",
			text: 'はい {"a":1} です',
			expected: { a: 1 },
		},
		{ name: "returns null without braces", text: "no json", expected: null },
		{ name: "returns null for broken JSON", text: "{a:}", expected: null },
	])("$name", ({ text, expected }) => {
		expect(parseJsonFromText(text)).toEqual(expected);
	});

	it("accepts only the expected vector count and dimension", () => {
		const good = Array.from({ length: 768 }, () => 0.5);
		const item = (index: number, embedding: unknown) => ({
			object: "embedding",
			index,
			embedding,
		});
		expect(
			readEmbeddingVectors({ object: "list", data: [item(0, good)] }, 1),
		).toEqual([good]);
		expect(
			readEmbeddingVectors({ object: "list", data: [item(0, good)] }, 2),
		).toBeNull();
		expect(readEmbeddingVectors({ data: [item(0, [1, 2])] }, 1)).toBeNull();
		expect(readEmbeddingVectors({ data: [good] }, 1)).toBeNull();
		expect(readEmbeddingVectors({ data: [item(1, good)] }, 1)).toBeNull();
		expect(readEmbeddingVectors({}, 1)).toBeNull();
	});
});

const validWav = () => {
	const bytes = new Uint8Array(46);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("RIFF"), 0);
	view.setUint32(4, 38, true);
	bytes.set(new TextEncoder().encode("WAVEfmt "), 8);
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, 16000, true);
	view.setUint32(28, 32000, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	bytes.set(new TextEncoder().encode("data"), 36);
	view.setUint32(40, 2, true);
	return bytes;
};

const createAi = (run: WorkersAiRun, usedNeurons = 0) => {
	const logged: string[] = [];
	const details: unknown[] = [];
	const ai = new WorkersAiConsultationAi({
		run,
		reserveNeurons: async (neurons) =>
			usedNeurons + neurons <= 9000 ? "reserved" : "limitReached",
		logError: (message, detail) => {
			logged.push(message);
			details.push(detail);
		},
	});
	return { ai, logged, details };
};

describe("WorkersAiConsultationAi", () => {
	it("passes the whisper model and input to the binding", async () => {
		const calls: { model: string; input: Record<string, unknown> }[] = [];
		const { ai } = createAi(async (model, input) => {
			calls.push({ model, input });
			return { segments: [{ start: 1, end: 2, text: "はい" }] };
		});
		const result = await ai.transcribe({
			window: { sequence: 1, startMs: 0, wav: validWav() },
			language: "ja",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
			referenceDocumentNames: ["会議室の案内"],
		});
		expect(result).toEqual({
			status: "ok",
			segments: [{ startMs: 1000, endMs: 2000, text: "はい" }],
		});
		expect(calls).toEqual([
			{
				model: "@cf/openai/whisper-large-v3-turbo",
				input: {
					audio: btoa(String.fromCharCode(...validWav())),
					task: "transcribe",
					language: "ja",
					vad_filter: true,
					initial_prompt: "開始時期・勤怠データ移行・価格相談。会議室の案内。",
				},
			},
		]);
	});

	it("turns a binding error into a failed result and logs it", async () => {
		const { ai, logged } = createAi(async () => {
			throw new Error("boom");
		});
		const result = await ai.embed({ texts: ["a"] });
		expect(result).toEqual({ status: "failed", reason: "unavailable" });
		expect(logged).toEqual(["workersAi embedding failed"]);
	});

	it("maps an unexpected transcription shape to a failed result and logs it", async () => {
		const { ai, logged } = createAi(async () => ({ nope: true }));
		const result = await ai.transcribe({
			window: { sequence: 1, startMs: 0, wav: validWav() },
			language: "ja",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
			referenceDocumentNames: ["会議室の案内"],
		});
		expect(result).toEqual({ status: "failed", reason: "unavailable" });
		expect(logged).toEqual([
			"workersAi transcribe returned an unexpected shape",
		]);
	});

	it("reports unavailable, not the daily limit, when AI is off", async () => {
		let called = false;
		const ai = new WorkersAiConsultationAi({
			run: async () => {
				called = true;
				return {};
			},
			reserveNeurons: async () => "unavailable",
			logError: () => {},
		});
		expect(await ai.embed({ texts: ["a"] })).toEqual({
			status: "failed",
			reason: "unavailable",
		});
		expect(called).toBe(false);
	});
	it("sends embedding texts under input and reads the official output by index", async () => {
		const calls: { model: string; input: Record<string, unknown> }[] = [];
		const vectorA = Array.from({ length: 768 }, (_, i) => i / 1000);
		const vectorB = Array.from({ length: 768 }, (_, i) => -i / 1000);
		const { ai } = createAi(async (model, input) => {
			calls.push({ model, input });
			return {
				object: "list",
				data: [
					{ object: "embedding", index: 0, embedding: vectorA },
					{ object: "embedding", index: 1, embedding: vectorB },
				],
				usage: { prompt_tokens: 2, total_tokens: 2 },
			};
		});
		expect(await ai.embed({ texts: ["本文", "質問"] })).toEqual({
			status: "ok",
			modelId: "@cf/google/embeddinggemma-2",
			vectors: [vectorA, vectorB],
		});
		expect(calls).toEqual([
			{
				model: "@cf/google/embeddinggemma-2",
				input: { input: ["本文", "質問"] },
			},
		]);
	});

	it("sends the gemma chat input in the official Messages shape", async () => {
		const calls: { model: string; input: Record<string, unknown> }[] = [];
		const { ai } = createAi(async (model, input) => {
			calls.push({ model, input });
			return { choices: [{ message: { content: "{}" } }] };
		});
		await ai.summarize({ title: "相談", passages: [] });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.model).toBe("@cf/google/gemma-4-26b-a4b-it");
		const input = calls[0]?.input ?? {};
		expect(Object.keys(input).sort()).toEqual([
			"chat_template_kwargs",
			"max_completion_tokens",
			"messages",
			"response_format",
			"temperature",
		]);
		expect(input.chat_template_kwargs).toEqual({ enable_thinking: false });
		expect(input.temperature).toBe(0);
		expect(typeof input.max_completion_tokens).toBe("number");
		expect(Array.isArray(input.messages)).toBe(true);
		for (const message of input.messages as {
			role: unknown;
			content: unknown;
		}[]) {
			expect(["system", "user"]).toContain(message.role);
			expect(typeof message.content).toBe("string");
		}
	});

	it("refuses to call the model once the daily limit is reached", async () => {
		let called = false;
		const { ai } = createAi(async () => {
			called = true;
			return {};
		}, 9000);
		expect(await ai.embed({ texts: ["a"] })).toEqual({
			status: "failed",
			reason: "dailyLimit",
		});
		expect(called).toBe(false);
	});

	it("parses masking names into UTF-16 candidate ranges", async () => {
		const { ai } = createAi(async () => ({
			choices: [
				{
					message: {
						content: JSON.stringify({
							items: [{ passageId: "p1", names: ["北川"] }],
						}),
					},
				},
			],
		}));
		await expect(
			ai.proposeMasks({ passages: [{ id: "p1", text: "北川様、北川です" }] }),
		).resolves.toEqual({
			status: "ok",
			candidates: [
				{ passageId: "p1", startChar: 0, endChar: 2, kind: "personName" },
				{ passageId: "p1", startChar: 4, endChar: 6, kind: "personName" },
			],
		});
	});

	it("reads an unanswerable answer with null citations as no citations", async () => {
		const { ai } = createAi(async () => ({
			choices: [
				{
					message: {
						content:
							'{"answerable":false,"answerText":null,"citedEvidenceIds":null,"conflictingEvidenceIds":null}',
					},
				},
			],
		}));
		await expect(ai.answer({ question: "q", evidence: [] })).resolves.toEqual({
			status: "ok",
			answerable: false,
			answerText: null,
			citedEvidenceIds: [],
			conflictingEvidenceIds: [],
		});
	});

	it("still fails an answerable answer whose citations are null", async () => {
		const { ai } = createAi(async () => ({
			choices: [
				{
					message: {
						content:
							'{"answerable":true,"answerText":"x","citedEvidenceIds":null}',
					},
				},
			],
		}));
		await expect(ai.answer({ question: "q", evidence: [] })).resolves.toEqual({
			status: "failed",
			reason: "unavailable",
		});
	});

	it("fails the answer when the reply stopped at the token limit with null content", async () => {
		const { ai, logged } = createAi(async () => ({
			choices: [
				{
					finish_reason: "length",
					message: { content: null, reasoning: "考え中" },
				},
			],
		}));
		await expect(ai.answer({ question: "q", evidence: [] })).resolves.toEqual({
			status: "failed",
			reason: "unavailable",
		});
		expect(logged).toEqual(["workersAi answer returned an unexpected shape"]);
	});

	it("tells the answer model to conclude from the stated terms and to cite every used evidence", async () => {
		const sent: { messages: { role: string; content: string }[] }[] = [];
		const { ai } = createAi(async (_model, input) => {
			sent.push(input as never);
			return {
				choices: [
					{
						message: {
							content:
								'{"answerable":false,"answerText":null,"citedEvidenceIds":[]}',
						},
					},
				],
			};
		});
		await ai.answer({ question: "q", evidence: [] });
		const system = sent[0]?.messages[0]?.content ?? "";
		expect(system).toContain(
			"質問に関係する根拠が一つもないときだけ answerable を false にする。",
		);
		expect(system).toContain("ないときは空の配列にする。");
	});

	it("fails the answer when the JSON lacks the answerable flag", async () => {
		const { ai, logged } = createAi(async () => ({
			choices: [{ message: { content: '{"answerText":"x"}' } }],
		}));
		await expect(ai.answer({ question: "q", evidence: [] })).resolves.toEqual({
			status: "failed",
			reason: "unavailable",
		});
		expect(logged).toEqual([]);
	});
});

describe("failure logs", () => {
	const SECRET = "面談で話した個人の事情";
	const window = { sequence: 1, startMs: 0, wav: validWav() };

	it.each([
		{
			name: "a transcription in an unexpected shape",
			run: async () => ({ segments: SECRET }),
			call: (ai: WorkersAiConsultationAi) =>
				ai.transcribe({
					window,
					language: "ja",
					consultationTitle: "相談",
					referenceDocumentNames: [],
				}),
		},
		{
			name: "a masking reply without JSON",
			run: async () => ({ choices: [{ message: { content: SECRET } }] }),
			call: (ai: WorkersAiConsultationAi) =>
				ai.proposeMasks({ passages: [{ id: "p1", text: "本文" }] }),
		},
		{
			name: "a summary reply in an unexpected shape",
			run: async () => ({ choices: SECRET }),
			call: (ai: WorkersAiConsultationAi) =>
				ai.summarize({ title: "相談", passages: [] }),
		},
		{
			name: "an embedding in an unexpected shape",
			run: async () => ({ data: SECRET }),
			call: (ai: WorkersAiConsultationAi) => ai.embed({ texts: ["本文"] }),
		},
		{
			name: "a binding error whose message echoes the question",
			run: async () => {
				throw new Error(SECRET);
			},
			call: (ai: WorkersAiConsultationAi) =>
				ai.answer({ question: SECRET, evidence: [] }),
		},
	])("logs $name without any of its text", async ({ run, call }) => {
		const { ai, logged, details } = createAi(run);
		await call(ai);
		expect(logged.length).toBe(1);
		const written = [
			JSON.stringify([logged, details]),
			...details.map((detail) =>
				detail instanceof Error ? `${detail.message}\n${detail.stack}` : "",
			),
		].join("\n");
		expect(written).not.toContain(SECRET);
	});
});

describe("failure log subject", () => {
	const consultationSubject = { kind: "consultation", id: "consultation-1" };
	const referenceDocumentSubject = {
		kind: "referenceDocument",
		id: "reference-document-1",
	};
	const questionSubject = { kind: "question", id: "question-1" };
	const boom = async () => {
		throw new Error("boom");
	};
	const window = { sequence: 1, startMs: 0, wav: validWav() };

	it.each([
		{
			name: "a binding error during embedding",
			run: boom,
			call: (ai: WorkersAiConsultationAi) =>
				ai.embed({ texts: ["a"], subject: referenceDocumentSubject }),
			subject: referenceDocumentSubject,
		},
		{
			name: "an unexpected transcription shape",
			run: async () => ({ nope: true }),
			call: (ai: WorkersAiConsultationAi) =>
				ai.transcribe({
					window,
					language: "ja",
					consultationTitle: "相談",
					referenceDocumentNames: [],
					subject: consultationSubject,
				}),
			subject: consultationSubject,
		},
		{
			name: "a binding error during an answer",
			run: boom,
			call: (ai: WorkersAiConsultationAi) =>
				ai.answer({ question: "q", evidence: [], subject: questionSubject }),
			subject: questionSubject,
		},
	])("logs the subject id for $name", async ({ run, call, subject }) => {
		const { ai, details } = createAi(run);
		await call(ai);
		expect(details).toEqual([expect.objectContaining({ subject })]);
	});
});

describe("WorkersAiConsultationAi.summarize instructions", () => {
	it.each([
		{
			name: "keeps every wish of the customer and family",
			phrase: "一つも落とさず",
		},
		{
			name: "keeps later work out of the reason of the decision",
			phrase: "後でする作業は nextActionText",
		},
		{
			name: "adds nothing that was not said in the conversation",
			phrase: "発言にないことは書かない",
		},
		{
			name: "keeps the stated reasons with their numbers and conditions",
			phrase: "根拠になった数字や条件とともに書く",
		},
	])("tells the model to $name", async ({ phrase }) => {
		const sent: unknown[] = [];
		const { ai } = createAi(async (_model, input) => {
			sent.push(input);
			return {
				choices: [
					{
						message: {
							content: JSON.stringify({
								desireText: "希望",
								decisionText: "判断",
								decisionReasonText: "理由",
								nextActionText: "次",
							}),
						},
					},
				],
			};
		});
		await ai.summarize({ title: "相談", passages: [] });
		expect(sent.length).toBe(1);
		expect(JSON.stringify(sent)).toContain(phrase);
	});
});

describe("reserved AI calls", () => {
	it("keeps a failed call's reservation and refuses the next call at the limit", async () => {
		const { DatabaseSync } = await import("node:sqlite");
		const { readFileSync } = await import("node:fs");
		const { fileURLToPath } = await import("node:url");
		const { createNodeSqliteDatabase } = await import(
			"../repository/d1/nodeSqliteDatabase"
		);
		const { reserveNeuronBudget } = await import("./neuronReservation");
		const { estimateRequestNeurons } = await import("./workersAiNeuronBudget");
		const sqlite = new DatabaseSync(":memory:");
		try {
			for (const name of [
				"0001_foundation.sql",
				"0002_consultation.sql",
				"0009_neuron_reservations.sql",
			]) {
				sqlite.exec(
					readFileSync(
						fileURLToPath(
							new URL(`../../../migrations/${name}`, import.meta.url),
						),
						"utf8",
					),
				);
			}
			const database = createNodeSqliteDatabase(sqlite);
			const now = "2026-12-30T12:00:00.000Z";
			const cost = estimateRequestNeurons("embedding", { input: ["a"] });
			expect(await reserveNeuronBudget(database, 9000 - cost, now)).toBe(true);
			let calls = 0;
			const ai = new WorkersAiConsultationAi({
				run: async () => {
					calls++;
					throw new Error("failed");
				},
				reserveNeurons: async (neurons) =>
					(await reserveNeuronBudget(database, neurons, now))
						? "reserved"
						: "limitReached",
				logError: () => {},
			});
			expect(await ai.embed({ texts: ["a"] })).toEqual({
				status: "failed",
				reason: "unavailable",
			});
			expect(await ai.embed({ texts: ["a"] })).toEqual({
				status: "failed",
				reason: "dailyLimit",
			});
			expect(calls).toBe(1);
			const row = sqlite
				.prepare("SELECT COUNT(*) AS n FROM ai_neuron_reservations")
				.get();
			expect(row?.n).toBe(2);
		} finally {
			sqlite.close();
		}
	});
});
