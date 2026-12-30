import { describe, expect, it } from "vitest";
import { loadQuestionDetail } from "./questionDetail";
import {
	callerOf,
	inMemoryQuestionPorts,
	stubConsultationAi,
} from "./questionTestDoubles";

const question = {
	id: "question-1",
	tenantId: "tenant-minato",
	askedByUserId: "user-aoki",
	text: "経費の精算期限はいつですか",
	askedAt: "2026-12-29T01:00:00.000Z",
};

const speech = {
	passageId: "sales-passage",
	consultationId: "sales-consultation",
	consultationTitle: "勤怠サービスの営業相談",
	organizationId: "sales",
	assigneeUserId: "seller",
	startMs: 12000,
	speakerName: "営業担当",
	speakerDepartment: "営業部",
	speakerPosition: "担当者",
	experienceYears: 4,
	addresseeName: "経理担当",
	recordedAt: "2026-12-01T10:00:00.000Z",
	confirmedByName: "経理担当",
	confirmedAt: "2026-12-02T10:00:00.000Z",
	trustSource: {
		kind: "statement" as const,
		experienceYears: 4,
		speakerUserId: "seller",
		confirmedByUserId: "accountant",
	},
	quote: "■■への精算は月末までです。",
	screenCapture: { recordingId: "recording-1", sequence: 2, offsetMs: 10000 },
};

const document = {
	passageId: "document-passage",
	referenceDocumentId: "document-1",
	name: "経費精算規程",
	organizationId: "sales",
	sharedToChildOrganizations: false,
	sequence: 1,
	quote: "経費は月末までに精算します。",
	version: "2",
	issuingDepartment: "経理部",
	lastUpdatedAt: "2026-12-01",
	url: "https://example.test/expenses",
	heading: "精算期限",
	trustSource: {
		kind: "document" as const,
		isCurrentVersion: true,
		isOfficial: true,
	},
};

function setup() {
	const { ai } = stubConsultationAi();
	const { ports, state } = inMemoryQuestionPorts({ ai });
	state.answers.set(question.id, {
		answer: {
			questionId: question.id,
			status: "answered",
			answerText: "月末までです。",
			modelId: "answer",
			answeredAt: question.askedAt,
		},
		citations: [
			{
				kind: "consultationPassage",
				passageId: speech.passageId,
				rank: 1,
				score: 1,
			},
			{
				kind: "referenceDocumentPassage",
				passageId: document.passageId,
				rank: 2,
				score: 0.9,
			},
		],
	});
	state.consultationSources.set(speech.passageId, speech);
	state.referenceSources.set(document.passageId, document);
	return { ports, state };
}

describe("question citation provenance", () => {
	it("returns source metadata, trust assessment, masked quote and capture for visible citations", async () => {
		const { ports } = setup();
		const result = await loadQuestionDetail(
			ports,
			{ ...callerOf(), minimumExperienceYears: 3 },
			question,
		);
		expect(result.citations).toHaveLength(2);
		expect(result.citations[0]).toMatchObject({
			kind: "consultationPassage",
			consultationId: speech.consultationId,
			passageId: speech.passageId,
			speakerName: speech.speakerName,
			speakerDepartment: speech.speakerDepartment,
			speakerPosition: speech.speakerPosition,
			experienceYears: 4,
			addresseeName: speech.addresseeName,
			recordedAt: speech.recordedAt,
			confirmedByName: speech.confirmedByName,
			confirmedAt: speech.confirmedAt,
			quote: speech.quote,
			trust: { level: "high", reason: expect.any(String) },
			screenCapture: {
				...speech.screenCapture,
				url: "/api/consultations/sales-consultation/recordings/recording-1/screen-captures/2",
			},
		});
		expect(result.citations[1]).toMatchObject({
			kind: "referenceDocumentPassage",
			referenceDocumentId: document.referenceDocumentId,
			name: document.name,
			version: document.version,
			issuingDepartment: document.issuingDepartment,
			lastUpdatedAt: document.lastUpdatedAt,
			url: document.url,
			heading: document.heading,
			quote: document.quote,
			trust: { level: "high", reason: expect.any(String) },
		});
	});

	it("uses the tenant threshold and returns null for missing source metadata", async () => {
		const { ports, state } = setup();
		state.referenceSources.set(document.passageId, {
			passageId: document.passageId,
			referenceDocumentId: document.referenceDocumentId,
			name: document.name,
			organizationId: document.organizationId,
			sharedToChildOrganizations: false,
			sequence: document.sequence,
			quote: document.quote,
		});
		const result = await loadQuestionDetail(
			ports,
			{ ...callerOf(), minimumExperienceYears: 5 },
			question,
		);
		expect(result.citations[0]).toMatchObject({
			trust: { level: "low", reason: expect.any(String) },
		});
		expect(result.citations[1]).toMatchObject({
			version: null,
			issuingDepartment: null,
			lastUpdatedAt: null,
			url: null,
			heading: null,
			trust: { level: "low", reason: expect.any(String) },
		});
	});

	it("does not return hidden provenance or the answer and omits captures without capture permission", async () => {
		const { ports } = setup();
		const result = await loadQuestionDetail(
			ports,
			callerOf({
				askScope: { kind: "organizations", organizationIds: ["sales"] },
				documentScope: {
					kind: "organizations",
					organizationIds: ["accounting"],
				},
				canViewScreenCaptures: false,
			}),
			question,
		);
		expect(result.answer).toBeNull();
		expect(result.citationsRemoved).toBe(true);
		expect(result.citations).toHaveLength(1);
		expect(result.citations[0]).toMatchObject({
			passageId: speech.passageId,
			screenCapture: null,
		});
		expect(JSON.stringify(result)).not.toContain(document.url);
	});
});
