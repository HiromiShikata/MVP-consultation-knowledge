import { describe, expect, it } from "vitest";
import { loadFailureMessage } from "./questionLoadFailure";
import { questionIdForSubmission } from "./questionSummary";

describe("questionIdForSubmission", () => {
	const cases: {
		name: string;
		pending: { id: string; text: string } | null;
		text: string;
		expectedId: string;
		newIdCalls: number;
	}[] = [
		{
			name: "a first submission gets a new ID",
			pending: null,
			text: "取込順は？",
			expectedId: "new-1",
			newIdCalls: 1,
		},
		{
			name: "a retry of the same text keeps the ID",
			pending: { id: "old", text: "取込順は？" },
			text: "取込順は？",
			expectedId: "old",
			newIdCalls: 0,
		},
		{
			name: "a changed text gets a new ID",
			pending: { id: "old", text: "取込順は？" },
			text: "期限は？",
			expectedId: "new-1",
			newIdCalls: 1,
		},
	];
	it.each(cases)("$name", ({ pending, text, expectedId, newIdCalls }) => {
		let calls = 0;
		const result = questionIdForSubmission(pending, text, () => {
			calls += 1;
			return "new-1";
		});
		expect(result.id).toBe(expectedId);
		expect(result.text).toBe(text);
		expect(calls).toBe(newIdCalls);
	});
});

describe("loadFailureMessage", () => {
	const cases: { name: string; status: number; message: string }[] = [
		{
			name: "a forbidden screen",
			status: 403,
			message: "この画面を見る権限がありません",
		},
		{
			name: "a server error",
			status: 500,
			message: "質問を読み込めませんでした",
		},
		{
			name: "a network failure",
			status: 0,
			message: "質問を読み込めませんでした",
		},
	];
	it.each(cases)("$name", ({ status, message }) => {
		expect(loadFailureMessage(status)).toBe(message);
	});
});
