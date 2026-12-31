import type { Meta, StoryObj } from "@storybook/react-vite";
import EvidenceCard from "./EvidenceCard";
import "./QuestionDetail.css";

const statement = {
	kind: "consultationPassage" as const,
	consultationId: "consultation-1",
	consultationTitle: "経費の相談",
	passageId: "passage-1",
	startMs: 18000,
	timeLabel: "00:18",
	speakerName: "水野 里奈",
	speakerDepartment: "経理部",
	speakerPosition: "経理主任",
	experienceYears: 18,
	addresseeName: "小野寺 透",
	recordedAt: "2026-12-01T10:00:00Z",
	confirmedByName: "宮本 亮",
	confirmedAt: "2026-12-02T10:00:00Z",
	trust: {
		level: "high" as const,
		reason: "経験年数が基準以上の社員の発言。別の社員が確認済み",
	},
	quote: "申請は月末までです。",
	screenCapture: null,
};
const document = {
	kind: "referenceDocumentPassage" as const,
	referenceDocumentId: "document-1",
	name: "申請規程",
	sequence: 2,
	version: "第2版",
	issuingDepartment: "総務部",
	lastUpdatedAt: "2026-11-15",
	heading: "申請期限",
	url: "https://example.test/policy",
	trust: { level: "medium" as const, reason: "新しい版があります。" },
	quote: "申請期限は月末です。",
};
const meta: Meta<typeof EvidenceCard> = {
	title: "QuestionDetail/EvidenceCard",
	component: EvidenceCard,
	args: { tenantSlug: "sample", citations: [statement, document] },
};
export default meta;
export const Default: StoryObj<typeof EvidenceCard> = {};
export const Missing: StoryObj<typeof EvidenceCard> = {
	args: {
		tenantSlug: "sample-kintai",
		citations: [
			{
				...statement,
				speakerName: null,
				speakerDepartment: null,
				speakerPosition: null,
				experienceYears: null,
				addresseeName: null,
				recordedAt: null,
				confirmedByName: null,
				confirmedAt: null,
				trust: { level: "low", reason: "発言者と確認の記録がありません。" },
			},
			{
				...document,
				version: null,
				issuingDepartment: null,
				lastUpdatedAt: null,
				heading: null,
				url: null,
				trust: { level: "low", reason: "版や更新日の記録がありません。" },
			},
		],
	},
};
export const None: StoryObj<typeof EvidenceCard> = { args: { citations: [] } };

export const High: StoryObj<typeof EvidenceCard> = {
	args: { citations: [statement] },
};
export const Medium: StoryObj<typeof EvidenceCard> = {
	args: { citations: [document] },
};
export const Low: StoryObj<typeof EvidenceCard> = {
	args: {
		citations: [
			{
				...statement,
				confirmedByName: null,
				confirmedAt: null,
				trust: { level: "low", reason: "内容の確認がありません。" },
			},
		],
	},
};
