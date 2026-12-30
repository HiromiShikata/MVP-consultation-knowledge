import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuestionDetail } from "./domain/questionDetail";
import QuestionDetailPage from "./index";

const QUESTION_ID = "q-1";
const ANSWER = "保護者の隣です。";

const detail: QuestionDetail = {
	id: QUESTION_ID,
	text: "取込順は？",
	askedAt: "2026-01-28T00:42:00.000Z",
	status: "answered",
	answer: { text: ANSWER },
	citations: [
		{
			kind: "consultationPassage",
			consultationId: "c-1",
			consultationTitle: "架空の相談 その一",
			passageId: "ps-1",
			startMs: 18000,
			timeLabel: "00:18",
			speakerName: "架空の同CSV列者",
			quote: "保護者の隣が安心です",
			screenCapture: null,
		},
	],
	citationsRemoved: false,
	expired: false,
};

const routes: Record<string, unknown> = {
	[`/api/questions/${QUESTION_ID}`]: detail,
	"/api/questions": { items: [], total: 0, limit: 20, offset: 0 },
};

// fetch is replaced by a fixed response per path; an unknown path answers 404.
function stubApi() {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL) => {
			const { pathname } = new URL(String(input), "http://localhost");
			const known = Object.hasOwn(routes, pathname);
			return new Response(
				JSON.stringify(
					known ? routes[pathname] : { error: { code: "notFound" } },
				),
				{
					status: known ? 200 : 404,
					headers: { "content-type": "application/json" },
				},
			);
		}),
	);
}

function renderPage(strict: boolean) {
	const page = (
		<QuestionDetailPage tenantSlug="sample-kintai" questionId={QUESTION_ID} />
	);
	return render(strict ? <StrictMode>{page}</StrictMode> : page);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("QuestionDetailPage direct open (criterion A)", () => {
	const cases = [
		{ name: "plain render", strict: false },
		{ name: "inside StrictMode", strict: true },
	];
	it.each(cases)(
		"shows the answer and no loading text, $name",
		async ({ strict }) => {
			stubApi();
			renderPage(strict);
			expect(await screen.findByText(ANSWER)).toBeInTheDocument();
			await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		},
	);
});

const pastListFailures = [
	{
		name: "HTTP 500",
		failure: async () =>
			new Response(JSON.stringify({ error: { code: "internal" } }), {
				status: 500,
				headers: { "content-type": "application/json" },
			}),
	},
	{
		name: "connection dropped",
		failure: async (): Promise<Response> => {
			throw new TypeError("Failed to fetch");
		},
	},
];

describe("QuestionDetailPage when the past questions list fails", () => {
	it.each(pastListFailures)(
		"shows the failure with a retry button in the past questions card and recovers on retry, $name",
		async ({ failure }) => {
			let pastFailing = true;
			vi.stubGlobal(
				"fetch",
				vi.fn(async (input: RequestInfo | URL) => {
					const { pathname } = new URL(String(input), "http://localhost");
					if (pathname === "/api/questions" && pastFailing) return failure();
					const known = Object.hasOwn(routes, pathname);
					return new Response(
						JSON.stringify(
							known ? routes[pathname] : { error: { code: "notFound" } },
						),
						{
							status: known ? 200 : 404,
							headers: { "content-type": "application/json" },
						},
					);
				}),
			);
			renderPage(false);
			expect(await screen.findByText(ANSWER)).toBeInTheDocument();
			expect(
				await screen.findByText("質問を読み込めませんでした"),
			).toBeInTheDocument();
			expect(screen.queryByText("読み込み中")).toBeNull();
			pastFailing = false;
			fireEvent.click(screen.getByRole("button", { name: "再試行" }));
			await waitFor(() =>
				expect(screen.queryByRole("button", { name: "再試行" })).toBeNull(),
			);
			expect(screen.queryByText("読み込み中")).toBeNull();
		},
	);
});
