import sampleData from "../../../scripts/sample.json";

export const FIXTURE_TRANSCRIPTS = new Map(
	sampleData.scripts.map((script) => [
		script.title,
		script.turns.map((turn, index) => ({
			startMs: script.timing_ms[index],
			endMs: script.end_timing_ms[index],
			text: turn.text,
		})),
	]),
);

type SampleConsultationSummary =
	(typeof sampleData.consultation_summaries)[number];

const sampleSummaryOf = (script: string): SampleConsultationSummary => {
	const summary = sampleData.consultation_summaries.find(
		(entry) => entry.script === script,
	);
	if (summary === undefined)
		throw new Error(`no consultation summary for script ${script}`);
	return summary;
};

export const FIXTURE_SUMMARIES: ReadonlyMap<
	string,
	{
		desireText: string;
		decisionText: string;
		decisionReasonText: string;
		nextActionText: string;
	}
> = new Map(
	sampleData.scripts.map((script) => {
		const summary = sampleSummaryOf(script.id);
		return [
			script.title,
			{
				desireText: summary.request,
				decisionText: summary.judgment,
				decisionReasonText: summary.reason,
				nextActionText: summary.next,
			},
		];
	}),
);

export const FIXTURE_MASK_PERSON_NAMES: readonly string[] = ["顧客担当A"];

const FIXTURE_ANSWER_CITATION_ROWS: readonly (readonly [
	number,
	readonly string[],
])[] = [
	[0, ["qa-1"]],
	[1, ["qa-2"]],
	[2, ["qa-3"]],
	[3, ["qa-4"]],
	[4, ["qa-5"]],
	[5, ["qa-6"]],
	[6, ["qa-7", "qa-16"]],
	[7, ["qa-8"]],
	[8, ["qa-9"]],
	[9, ["qa-15"]],
	[10, ["qa-10"]],
	[11, ["qa-12"]],
	[12, ["qa-13"]],
	[13, ["qa-14"]],
	[14, ["qa-15"]],
];

const FIXTURE_ANSWER_CITATIONS: ReadonlyMap<string, readonly string[]> =
	new Map(
		FIXTURE_ANSWER_CITATION_ROWS.map(
			([questionIndex, ids]) => [sampleData.qa[questionIndex].q, ids] as const,
		),
	);

export const FIXTURE_ANSWERS: ReadonlyMap<
	string,
	{ answerText: string; citedEvidenceIds: readonly string[] }
> = new Map(
	sampleData.qa.map((entry) => [
		entry.q,
		{
			answerText: entry.a,
			citedEvidenceIds: FIXTURE_ANSWER_CITATIONS.get(entry.q) ?? [],
		},
	]),
);

const FIXTURE_EVIDENCE_LOCATIONS: readonly (readonly [string, () => string])[] =
	[
		["qa-1", () => sampleData.scripts[0].turns[1].text],
		["qa-2", () => sampleData.scripts[0].turns[4].text],
		["qa-3", () => sampleData.scripts[0].turns[10].text],
		["qa-4", () => sampleData.scripts[0].turns[12].text],
		["qa-5", () => sampleData.documents[1].sections[1].body],
		["qa-6", () => sampleData.documents[0].sections[1].body],
		["qa-7", () => sampleData.scripts[1].turns[7].text],
		["qa-8", () => sampleData.scripts[1].turns[9].text],
		["qa-9", () => sampleData.scripts[1].turns[13].text],
		["qa-10", () => sampleData.scripts[2].turns[1].text],
		["qa-11", () => sampleData.scripts[2].turns[3].text],
		["qa-12", () => sampleData.scripts[0].turns[6].text],
		["qa-13", () => sampleData.scripts[0].turns[6].text],
		["qa-14", () => sampleData.scripts[0].turns[10].text],
		["qa-15", () => sampleData.documents[0].sections[0].body],
		["qa-16", () => sampleData.documents[0].sections[2].body],
	];

export const FIXTURE_EVIDENCE_TEXTS: ReadonlyMap<string, string> = new Map(
	FIXTURE_EVIDENCE_LOCATIONS.map(([id, locate]) => [id, locate()]),
);

const questionEvidencePairs = [...FIXTURE_ANSWERS.entries()].flatMap(
	([question, answer]) =>
		answer.citedEvidenceIds.flatMap((id) => {
			const evidence = FIXTURE_EVIDENCE_TEXTS.get(id);
			return evidence ? [{ question, evidence }] : [];
		}),
);
questionEvidencePairs.push({
	question: sampleData.qa[9].q,
	evidence: FIXTURE_EVIDENCE_TEXTS.get("qa-10") ?? "",
});
const characterPairs = (value: string): Set<string> => {
	const pairs = new Set<string>();
	for (let index = 0; index < value.length - 1; index += 1)
		pairs.add(value.slice(index, index + 2));
	for (const character of value) pairs.add(character);
	return pairs;
};
export const FIXTURE_EMBEDDING_KEYWORDS: readonly string[] = [
	...new Set(
		questionEvidencePairs.flatMap(({ question, evidence }) => {
			const evidencePairs = characterPairs(evidence);
			return [...characterPairs(question)].filter((pair) =>
				evidencePairs.has(pair),
			);
		}),
	),
];
