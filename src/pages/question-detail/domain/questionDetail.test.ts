import { describe, expect, it } from "vitest";
import {
	answerStateOf,
	citationHrefOf,
	displayedCitationsOf,
	type QuestionCitation,
	type QuestionDetail,
} from "./questionDetail";

const detail = (overrides: Partial<QuestionDetail>): QuestionDetail => ({
	id: "q-1",
	text: "取込順は？",
	askedAt: "2026-12-29T01:00:00.000Z",
	status: "answered",
	answer: { text: "保護者の隣です。" },
	citations: [],
	citationsRemoved: false,
	expired: false,
	...overrides,
});

const consultationCitation: QuestionCitation = {
	kind: "consultationPassage",
	consultationId: "c-1",
	consultationTitle: "開始時期・勤怠データ移行・価格相談",
	passageId: "cp-1",
	startMs: 18000,
	timeLabel: "00:18",
	speakerName: "青木",
	quote: "保護者の隣が安心です",
	screenCapture: null,
};

const referenceCitation: QuestionCitation = {
	kind: "referenceDocumentPassage",
	referenceDocumentId: "doc-1",
	name: "勤怠クラウド料金案内",
	sequence: 2,
	quote: "変更期限は三日前の正午です",
};

describe("answerStateOf", () => {
	const cases: {
		name: string;
		detail: QuestionDetail;
		expected: ReturnType<typeof answerStateOf>;
	}[] = [
		{ name: "an answer is shown", detail: detail({}), expected: "answered" },
		{
			name: "no answer and not expired means no evidence",
			detail: detail({ status: "noEvidence", answer: null }),
			expected: "noEvidence",
		},
		{
			name: "a removed citation leaves no answer text and says so",
			detail: detail({ answer: null, citationsRemoved: true }),
			expected: "evidenceRemoved",
		},
		{
			name: "a removed citation hides an answer text that is still present",
			detail: detail({ citationsRemoved: true }),
			expected: "evidenceRemoved",
		},
		{
			name: "an expired answer",
			detail: detail({ answer: null, expired: true }),
			expected: "expired",
		},
	];
	it.each(cases)("$name", ({ detail: value, expected }) => {
		expect(answerStateOf(value)).toBe(expected);
	});
});

describe("citationHrefOf", () => {
	const cases: { name: string; citation: QuestionCitation; href: string }[] = [
		{
			name: "a consultation passage opens its transcript at the passage",
			citation: consultationCitation,
			href: "/t/sample-kintai/consultations/c-1?tab=transcript&passage=cp-1",
		},
		{
			name: "a reference passage opens its document at the paragraph",
			citation: referenceCitation,
			href: "/t/sample-kintai/reference-documents/doc-1?passage=2",
		},
	];
	it.each(cases)("$name", ({ citation, href }) => {
		expect(citationHrefOf(citation, "sample-kintai")).toBe(href);
	});
});

describe("displayedCitationsOf", () => {
	const cases: { name: string; count: number; shown: number }[] = [
		{ name: "none", count: 0, shown: 0 },
		{ name: "two are all shown", count: 2, shown: 2 },
		{ name: "more than three are all shown", count: 5, shown: 5 },
	];
	it.each(cases)("$name", ({ count, shown }) => {
		const citations = Array.from({ length: count }, () => consultationCitation);
		expect(displayedCitationsOf(citations)).toHaveLength(shown);
	});
});
