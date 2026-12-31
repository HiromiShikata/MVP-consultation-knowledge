import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS } from "./consultationAiModelIds";
import { FixtureConsultationAi } from "./FixtureConsultationAi";

const ai = new FixtureConsultationAi();
const question = "翌月5日までの申請でよい？";
const policy =
	"立替経費は、利用月の翌月第3営業日までに申請する。期限後は理由を添え、直属上長と経理主任の確認を受ける。";
const statement =
	"たしか翌月5日までで大丈夫だよ。前のチームでそう聞いた気がする。";

describe("FixtureConsultationAi", () => {
	it("returns transcript offsets relative to the recording window", async () => {
		const result = await ai.transcribe({
			window: { sequence: 2, startMs: 60000, wav: new Uint8Array(0) },
			language: "ja",
			consultationTitle: "開始時期・勤怠データ移行・価格相談",
		});
		if (result.status !== "ok") throw new Error("transcription failed");
		const { default: sample } = await import("../../../scripts/sample.json");
		const script = sample.scripts[0];
		const index = script.timing_ms.findIndex((ms) => ms >= 60000);
		expect(result.segments[0]).toEqual({
			startMs: script.timing_ms[index] - 60000,
			endMs: script.end_timing_ms[index] - 60000,
			text: script.turns[index].text,
		});
	});
	it("preserves every sample start and end across chunk boundaries", async () => {
		const { default: sample } = await import("../../../scripts/sample.json");
		for (const script of sample.scripts) {
			const segments = [];
			for (let startMs = 0; startMs < script.duration_ms; startMs += 60000) {
				const result = await ai.transcribe({
					window: {
						sequence: startMs / 60000 + 1,
						startMs,
						wav: new Uint8Array(0),
					},
					language: "ja",
					consultationTitle: script.title,
				});
				if (result.status !== "ok") throw new Error("transcription failed");
				segments.push(
					...result.segments.map((segment) => ({
						...segment,
						startMs: segment.startMs + startMs,
						endMs: segment.endMs + startMs,
					})),
				);
			}
			expect(segments).toEqual(
				script.turns.map((turn, index) => ({
					text: turn.text,
					startMs: script.timing_ms[index],
					endMs: script.end_timing_ms[index],
				})),
			);
		}
	});
	it("rejects unknown transcript and summary titles", async () => {
		expect(
			await ai.transcribe({
				window: { sequence: 1, startMs: 0, wav: new Uint8Array(0) },
				language: "ja",
				consultationTitle: "未知",
			}),
		).toEqual({ status: "failed", reason: "unavailable" });
		expect(await ai.summarize({ title: "未知", passages: [] })).toEqual({
			status: "failed",
			reason: "unavailable",
		});
	});
	it("finds sample customer names at each UTF-16 offset", async () => {
		expect(
			await ai.proposeMasks({
				passages: [{ id: "p", text: "顧客担当Aと顧客担当A" }],
			}),
		).toEqual({
			status: "ok",
			candidates: [
				{ passageId: "p", startChar: 0, endChar: 5, kind: "personName" },
				{ passageId: "p", startChar: 6, endChar: 11, kind: "personName" },
			],
		});
	});
	it("reports the two conflicting passages and cites the policy", async () => {
		const result = await ai.answer({
			question,
			evidence: [
				{ id: "policy", kind: "referenceDocumentPassage", text: policy },
				{ id: "statement", kind: "consultationPassage", text: statement },
			],
		});
		expect(result).toMatchObject({
			status: "ok",
			answerable: true,
			citedEvidenceIds: ["policy"],
			conflictingEvidenceIds: [["policy", "statement"]],
		});
	});
	it("does not invent a conflict when one side is missing", async () => {
		const result = await ai.answer({
			question,
			evidence: [
				{ id: "policy", kind: "referenceDocumentPassage", text: policy },
			],
		});
		expect(result).toMatchObject({
			status: "ok",
			citedEvidenceIds: ["policy"],
		});
		expect(result).not.toHaveProperty("conflictingEvidenceIds");
	});
	it("does not answer an unknown question", async () => {
		expect(
			await ai.answer({ question: "明日の天気は？", evidence: [] }),
		).toEqual({
			status: "ok",
			answerable: false,
			answerText: null,
			citedEvidenceIds: [],
		});
	});
	it("retrieves the statement for the differently worded sample question", async () => {
		const result = await ai.embed({
			texts: ["小野寺は申請締切について何と案内した？", statement],
		});
		if (result.status !== "ok") throw new Error("embedding failed");
		const [q, evidence] = result.vectors;
		const dot = q.reduce(
			(sum, value, index) => sum + value * evidence[index],
			0,
		);
		const norm = (v: number[]) =>
			Math.sqrt(v.reduce((sum, value) => sum + value * value, 0));
		expect(dot / (norm(q) * norm(evidence))).toBeGreaterThanOrEqual(0.3);
	});
	it("embeds the sample question and both conflicting passages", async () => {
		const result = await ai.embed({ texts: [question, policy, statement] });
		if (result.status !== "ok") throw new Error("embedding failed");
		expect(result.vectors).toHaveLength(3);
		for (const vector of result.vectors) {
			expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
			expect(vector.some(Boolean)).toBe(true);
		}
	});
});

describe("sample content", () => {
	it("keeps all sample answers and the walkthrough expectations in sync", async () => {
		const { readFileSync } = await import("node:fs");
		const { FIXTURE_ANSWERS, FIXTURE_SUMMARIES } = await import(
			"./fixtureData"
		);
		const sample = JSON.parse(readFileSync("scripts/sample.json", "utf8")) as {
			qa: { q: string; a: string }[];
			consultation_summaries: { reason: string }[];
		};
		expect(sample.qa).toHaveLength(15);
		for (const item of sample.qa) {
			expect(FIXTURE_ANSWERS.get(item.q)?.answerText).toBe(item.a);
			expect(item.a).toMatch(/。$/);
		}
		expect(
			[...FIXTURE_SUMMARIES.values()].map((item) => item.decisionReasonText),
		).toEqual(sample.consultation_summaries.map((item) => item.reason));
	});
});

describe("fixture texts assembled from scripts/sample.json", () => {
	it("assembles each consultation summary from the sample entry that shares its script", async () => {
		const { default: sample } = await import("../../../scripts/sample.json");
		const { FIXTURE_SUMMARIES } = await import("./fixtureData");
		expect(FIXTURE_SUMMARIES.size).toBe(sample.scripts.length);
		for (const script of sample.scripts) {
			const entry = sample.consultation_summaries.find(
				(summary) => summary.script === script.id,
			);
			expect(FIXTURE_SUMMARIES.get(script.title)).toEqual({
				desireText: entry?.request,
				decisionText: entry?.judgment,
				decisionReasonText: entry?.reason,
				nextActionText: entry?.next,
			});
		}
	});
	it("takes every evidence text verbatim from scripts/sample.json", async () => {
		const { FIXTURE_EVIDENCE_TEXTS } = await import("./fixtureData");
		const sampleText = readFileSync("scripts/sample.json", "utf8");
		expect(FIXTURE_EVIDENCE_TEXTS.size).toBe(16);
		for (const text of FIXTURE_EVIDENCE_TEXTS.values()) {
			expect(sampleText).toContain(JSON.stringify(text).slice(1, -1));
		}
	});
});
