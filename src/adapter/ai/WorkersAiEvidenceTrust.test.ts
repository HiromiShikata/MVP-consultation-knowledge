import { describe, expect, it } from "vitest";
import {
	WorkersAiConsultationAi,
	type WorkersAiRun,
} from "./WorkersAiConsultationAi";

const question = "経費の精算期限はいつですか";
const subject = { kind: "question" as const, id: "question-1" };
const evidence = [
	{
		id: "policy",
		kind: "referenceDocumentPassage" as const,
		text: "経費は月末までに精算します。",
		trustLevel: "high" as const,
	},
	{
		id: "sales",
		kind: "consultationPassage" as const,
		text: "経費は翌月までに精算します。",
		trustLevel: "low" as const,
	},
];

function createAi(run: WorkersAiRun): WorkersAiConsultationAi {
	return new WorkersAiConsultationAi({
		run,
		reserveNeurons: async () => true,
		logError: () => {},
	});
}

function modelReply(conflictingEvidenceIds?: unknown) {
	return {
		choices: [
			{
				message: {
					content: JSON.stringify({
						answerable: true,
						answerText: "経費は月末までに精算します。",
						citedEvidenceIds: ["policy", "sales"],
						...(conflictingEvidenceIds === undefined
							? {}
							: { conflictingEvidenceIds }),
					}),
				},
			},
		],
	};
}

describe("WorkersAiConsultationAi evidence trust", () => {
	it("sends trust levels and instructs the model to prioritize high-trust evidence", async () => {
		const calls: Record<string, unknown>[] = [];
		const ai = createAi(async (_model, input) => {
			calls.push(input);
			return modelReply([["policy", "sales"]]);
		});
		await ai.answer({ question, evidence, subject });
		expect(calls).toHaveLength(1);
		const messages = calls[0].messages;
		expect(Array.isArray(messages)).toBe(true);
		if (!Array.isArray(messages)) throw new Error("Missing messages");
		const system = messages.find(
			(message: { role: string }) => message.role === "system",
		);
		const user = messages.find(
			(message: { role: string }) => message.role === "user",
		);
		expect(system.content).toMatch(/(?:高|信頼).{0,30}優先/);
		expect(system.content).toContain("conflictingEvidenceIds");
		expect(JSON.parse(user.content)).toMatchObject({ question, evidence });
	});

	it("keeps valid conflict pairs and discards malformed, unknown, self and duplicate pairs", async () => {
		const ai = createAi(async () =>
			modelReply([
				["policy", "sales"],
				["sales", "policy"],
				["policy", "missing"],
				["policy", "policy"],
				["sales"],
				["sales", 4],
				null,
			]),
		);
		const result = await ai.answer({ question, evidence, subject });
		expect(result).toMatchObject({
			status: "ok",
			answerable: true,
			conflictingEvidenceIds: [["policy", "sales"]],
		});
	});

	it.each([null, "invalid", {}, ["policy", "sales"]])(
		"does not expose malformed conflict data %s",
		async (invalid) => {
			const ai = createAi(async () => modelReply(invalid));
			const result = await ai.answer({ question, evidence, subject });
			expect(result).toMatchObject({
				status: "ok",
				conflictingEvidenceIds: [],
			});
		},
	);

	it("accepts legacy input and replies that omit conflict pairs", async () => {
		const ai = createAi(async () => modelReply());
		const result = await ai.answer({
			question,
			evidence: [
				{
					id: "policy",
					kind: "referenceDocumentPassage",
					text: "経費は月末までに精算します。",
				},
			],
			subject,
		});
		expect(result).toMatchObject({
			status: "ok",
			answerable: true,
			answerText: "経費は月末までに精算します。",
			citedEvidenceIds: ["policy", "sales"],
		});
	});
});
