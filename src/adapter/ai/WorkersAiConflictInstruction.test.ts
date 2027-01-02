import { describe, expect, it } from "vitest";
import { WorkersAiConsultationAi } from "./WorkersAiConsultationAi";

describe("WorkersAiConsultationAi conflict instruction", () => {
	it("directs the model to base an answer on higher-trust evidence when sources conflict", async () => {
		const calls: Record<string, unknown>[] = [];
		const ai = new WorkersAiConsultationAi({
			run: async (_model, input) => {
				calls.push(input);
				return {
					choices: [
						{
							message: {
								content: JSON.stringify({
									answerable: true,
									answerText: "月末です。",
									citedEvidenceIds: ["policy"],
									conflictingEvidenceIds: [["policy", "note"]],
								}),
							},
						},
					],
				};
			},
			reserveNeurons: async () => true,
			logError: () => {},
		});
		await ai.answer({
			question: "申請期限はいつですか？",
			subject: { kind: "question", id: "question-1" },
			evidence: [
				{
					id: "policy",
					kind: "referenceDocumentPassage",
					text: "期限は月末です。",
					trustLevel: "high",
				},
				{
					id: "note",
					kind: "referenceDocumentPassage",
					text: "期限は翌月です。",
					trustLevel: "low",
				},
			],
		});
		expect(calls).toHaveLength(1);
		const messages = calls[0].messages;
		expect(Array.isArray(messages)).toBe(true);
		if (!Array.isArray(messages)) throw new Error("Missing messages");
		const system = messages.find(
			(message: { role: string }) => message.role === "system",
		);
		expect(system.content).toMatch(
			/(?:矛盾|食い違|競合)[\s\S]{0,120}信頼度[\s\S]{0,40}高[\s\S]{0,40}(?:基づ|根拠)/,
		);
	});
});

describe("answer and summary instructions", () => {
	it("requires a sourced complete answer and a reason stated in the conversation", async () => {
		const calls: Record<string, unknown>[] = [];
		const ai = new WorkersAiConsultationAi({
			run: async (_model, input) => {
				calls.push(input);
				return { choices: [{ message: { content: "{}" } }] };
			},
			reserveNeurons: async () => true,
			logError: () => {},
		});
		await ai.answer({
			question: "質問",
			evidence: [],
			subject: { kind: "question", id: "q" },
		});
		await ai.summarize({
			title: "相談",
			passages: [],
			subject: { kind: "consultation", id: "c" },
		});
		const prompts = calls.map(
			(call) => (call.messages as { content: string }[])[0].content,
		);
		expect(prompts[0]).toContain("最初の文に結論と発言者または資料名");
		expect(prompts[0]).toContain("丁寧な完結した文");
		expect(prompts[1]).toContain("根拠になった数字や条件とともに書く");
		expect(prompts[1]).toContain("会話の中では述べられていません");
	});
});
