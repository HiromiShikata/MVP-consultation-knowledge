import { describe, expect, it } from "vitest";
import {
	consultationFormRequest,
	validateConsultationForm,
	type ConsultationForm,
} from "./consultationForm";

const valid: ConsultationForm = {
	title: "開始時期・勤怠データ移行・価格相談",
	assigneeUserId: "u1",
	organizationId: "o1",
	referenceDocumentIds: ["d1"],
	plannedMicrophone: "builtin",
	plannedCaptureSource: "fullScreen",
	participantNames: ["顧客 担当A"],
};

describe("validateConsultationForm", () => {
	it.each([
		{ name: "a valid form has no errors", patch: {}, errorKeys: [] },
		{
			name: "a blank title is refused",
			patch: { title: "   " },
			errorKeys: ["title"],
		},
		{
			name: "a title of 101 characters is refused",
			patch: { title: "あ".repeat(101) },
			errorKeys: ["title"],
		},
		{
			name: "a missing assignee is refused",
			patch: { assigneeUserId: "" },
			errorKeys: ["assigneeUserId"],
		},
		{
			name: "a missing organization is refused",
			patch: { organizationId: "" },
			errorKeys: ["organizationId"],
		},
		{
			name: "no participant is refused",
			patch: { participantNames: [] },
			errorKeys: ["participants"],
		},
		{
			name: "duplicate names are refused",
			patch: { participantNames: ["A", " A "] },
			errorKeys: ["participants"],
		},
		{
			name: "eleven participants are refused",
			patch: {
				participantNames: Array.from({ length: 11 }, (_, i) => `人${i}`),
			},
			errorKeys: ["participants"],
		},
	])("$name", ({ patch, errorKeys }) => {
		expect(
			Object.keys(validateConsultationForm({ ...valid, ...patch })).sort(),
		).toEqual([...errorKeys].sort());
	});
});

describe("validateConsultationForm participant messages", () => {
	it("words the participant errors with the 同席者 label", () => {
		expect(
			validateConsultationForm({ ...valid, participantNames: [] }).participants,
		).toBe(
			"同席者は 1 人以上 10 人以内で、名前は 1 字以上 50 字以内で入力してください",
		);
		expect(
			validateConsultationForm({ ...valid, participantNames: ["A", " A "] })
				.participants,
		).toBe("同席者の名前が重なっています");
	});
});

describe("consultationFormRequest", () => {
	it("trims the title and names and sends them as participant objects", () => {
		expect(
			consultationFormRequest({
				...valid,
				title: " 相談 ",
				participantNames: [" 太郎 "],
			}),
		).toMatchObject({
			title: "相談",
			participants: [{ displayName: "太郎" }],
			plannedMicrophone: "builtin",
		});
	});
});
