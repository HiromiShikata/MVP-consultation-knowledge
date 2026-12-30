import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConsultationDetailPage from "./index";

const CONSULTATION_ID = "c-1";
const TENANT_PATH = "/t/sample-kintai/consultations/c-1";

type Decision = "pending" | "granted";

function detailOf(input: {
	status: string;
	canRecord: boolean;
	decisions: Decision[];
}) {
	return {
		id: CONSULTATION_ID,
		title: "架空の相談",
		status: input.status,
		failureCode: null,
		assignee: { id: "u-1", name: "架空の担当" },
		organization: { id: "org-1", name: "架空の組織" },
		participants: input.decisions.map((decision, index) => ({
			id: `pa-${index}`,
			displayName: `架空の同CSV列者${index}`,
			position: index + 1,
			consent: { decision },
		})),
		recording: null,
		summary: null,
		counts: { passages: 0, passagesWithoutSpeaker: 0, proposedMasks: 0 },
		confirmedAt: null,
		retentionUntilAt: "2029-01-01T00:00:00.000Z",
		capabilities: { canRecord: input.canRecord, canReview: false },
	};
}

function stubApi(detail: unknown) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL) => {
			const { pathname } = new URL(String(input), "http://localhost");
			const body =
				pathname === `/api/consultations/${CONSULTATION_ID}`
					? detail
					: { items: [], total: 0, limit: 200, offset: 0 };
			return new Response(JSON.stringify(body), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		}),
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
});

describe("ConsultationDetailPage recording entry", () => {
	it.each([
		{
			name: "a recorder with every participant granted sees start and upload",
			input: { status: "registered", canRecord: true, decisions: ["granted"] },
			expected: {
				記録を始める: `${TENANT_PATH}/recording`,
				ファイルを登録: `${TENANT_PATH}/recording/upload`,
			},
			absent: ["同意の確認へ"],
		},
		{
			name: "a recorder with a pending participant sees the consent link",
			input: {
				status: "registered",
				canRecord: true,
				decisions: ["granted", "pending"],
			},
			expected: { 同意の確認へ: `${TENANT_PATH}/consent` },
			absent: ["記録を始める", "ファイルを登録"],
		},
		{
			name: "a viewer sees no recording entry",
			input: { status: "registered", canRecord: false, decisions: ["granted"] },
			expected: {},
			absent: ["記録を始める", "ファイルを登録", "同意の確認へ"],
		},
		{
			name: "a registered consultation with no participants sees the consent link, not start",
			input: { status: "registered", canRecord: true, decisions: [] },
			expected: { 同意の確認へ: `${TENANT_PATH}/consent` },
			absent: ["記録を始める", "ファイルを登録"],
		},
		{
			name: "a consultation past registration sees no recording entry",
			input: {
				status: "awaitingReview",
				canRecord: true,
				decisions: ["granted"],
			},
			expected: {},
			absent: ["記録を始める", "ファイルを登録", "同意の確認へ"],
		},
	])("$name", async ({ input, expected, absent }) => {
		window.history.replaceState({}, "", TENANT_PATH);
		stubApi(detailOf(input));
		render(<ConsultationDetailPage consultationId={CONSULTATION_ID} />);
		await waitFor(() =>
			expect(screen.getByRole("heading", { name: "架空の相談" })).toBeVisible(),
		);
		for (const [label, href] of Object.entries(expected))
			expect(screen.getByRole("link", { name: label })).toHaveAttribute(
				"href",
				href,
			);
		for (const label of absent)
			expect(screen.queryByRole("link", { name: label })).toBeNull();
	});
});
