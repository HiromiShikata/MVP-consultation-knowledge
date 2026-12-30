import { StrictMode } from "react";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
	ConsultationDetail,
	ConsultationStatus,
	MaskItem,
	PassagePage,
	SummaryItem,
} from "./domain/consultationDetailTypes";
import ConsultationDetailPage from "./index";

const CONSULTATION_ID = "c-1";
const TITLE = "架空の相談 その一";
const DESIRE = "架空の要望の文";
const SPEAKER = "架空の同CSV列者";
const NOTE = "架空の注記の文";
const MASKED = "■■が来ました";
const ORIGINAL_SPAN = "北川";

type Fixture = {
	status: ConsultationStatus;
	canReview: boolean;
	hasSummary?: boolean;
};

const summary: SummaryItem = {
	desireText: DESIRE,
	decisionText: "架空の判断の文",
	decisionReasonText: "架空の理由の文",
	nextActionText: "架空の次の文",
	source: "staff",
	updatedAt: "2026-12-01T00:00:00.000Z",
};

const consultationOf = ({
	status,
	canReview,
	hasSummary,
}: Fixture): ConsultationDetail => ({
	id: CONSULTATION_ID,
	title: TITLE,
	status,
	failureCode: null,
	assignee: { id: "u-1", name: "架空の担当" },
	organization: { id: "org-1", name: "勤怠サービス（見本） 本部" },
	participants: [{ id: "pa-1", displayName: SPEAKER }],
	recording: null,
	summary: hasSummary === false ? null : summary,
	counts: { passages: 1, passagesWithoutSpeaker: 0, proposedMasks: 0 },
	confirmedAt: status === "confirmed" ? "2026-12-02T00:00:00.000Z" : null,
	capabilities: { canRecord: false, canReview },
});

// The API returns the original text only to a reviewer, as the contract states.
const passagesOf = ({ canReview }: Fixture): PassagePage => ({
	items: [
		{
			id: "ps-1",
			sequence: 1,
			startMs: 0,
			endMs: 5000,
			timeLabel: "0:00",
			speaker: { kind: "participant", id: "pa-1", name: SPEAKER },
			maskedText: MASKED,
			...(canReview
				? { text: `${ORIGINAL_SPAN}が来ました`, expertNote: NOTE }
				: {}),
		},
	],
	total: 1,
	limit: 200,
	offset: 0,
});

const masksOf = (): { items: MaskItem[] } => ({
	items: [
		{
			id: "m-1",
			passageId: "ps-1",
			startChar: 0,
			endChar: 2,
			kind: "personName",
			source: "ai",
			decision: "accepted",
			span: ORIGINAL_SPAN,
		},
	],
});

const routesOf = (fixture: Fixture): Record<string, unknown> => ({
	[`/api/consultations/${CONSULTATION_ID}`]: consultationOf(fixture),
	[`/api/consultations/${CONSULTATION_ID}/passages`]: passagesOf(fixture),
	[`/api/consultations/${CONSULTATION_ID}/masks`]: masksOf(),
	...(fixture.hasSummary === false
		? {}
		: { [`/api/consultations/${CONSULTATION_ID}/summary`]: summary }),
	"/api/speaker-options": { users: [{ id: "u-2", name: "架空の職員" }] },
});

// fetch is replaced by a fixed response per path; an unknown path answers 404.
function stubApi(fixture: Fixture) {
	const routes = routesOf(fixture);
	const fetchStub = vi.fn(async (input: RequestInfo | URL) => {
		const { pathname } = new URL(String(input), "http://localhost");
		const known = Object.hasOwn(routes, pathname);
		const body = known ? routes[pathname] : { error: { code: "notFound" } };
		return new Response(JSON.stringify(body), {
			status: known ? 200 : 404,
			headers: { "content-type": "application/json" },
		});
	});
	vi.stubGlobal("fetch", fetchStub);
	return fetchStub;
}

// getByText also matches the content of a textarea or an option, so the element's
// ancestors are checked: a value shown as plain text has none of those controls.
function expectPlainText(text: string) {
	const element = screen.getByText(text);
	expect(element.closest("textarea, input, select, option")).toBeNull();
}

function renderPage(strict: boolean) {
	const page = <ConsultationDetailPage consultationId={CONSULTATION_ID} />;
	return render(strict ? <StrictMode>{page}</StrictMode> : page);
}

afterEach(() => {
	vi.unstubAllGlobals();
	window.history.replaceState({}, "", "/");
});

const FIXTURES: { name: string; fixture: Fixture }[] = [
	{
		name: "awaitingReview with a reviewer",
		fixture: { status: "awaitingReview", canReview: true },
	},
	{
		name: "confirmed with a reviewer",
		fixture: { status: "confirmed", canReview: true },
	},
	{
		name: "confirmed with a viewer",
		fixture: { status: "confirmed", canReview: false },
	},
];

describe("ConsultationDetailPage direct open (criterion A)", () => {
	const cases = FIXTURES.flatMap(({ name, fixture }) =>
		[false, true].map((strict) => ({
			name: `${name}, ${strict ? "inside StrictMode" : "plain render"}`,
			fixture,
			strict,
		})),
	);
	it.each(cases)(
		"$name shows the title and no loading text",
		async ({ fixture, strict }) => {
			stubApi(fixture);
			renderPage(strict);
			expect(
				await screen.findByRole("heading", { level: 1, name: TITLE }),
			).toBeInTheDocument();
			await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		},
	);
});

describe("ConsultationDetailPage read-only after confirmation (criterion B)", () => {
	it("does not request staff options for a viewer without review access", async () => {
		const fetchStub = stubApi({ status: "confirmed", canReview: false });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expect(
			fetchStub.mock.calls.some(([input]) =>
				String(input).includes("/api/users"),
			),
		).toBe(false);
	});

	it("renders an absent summary without empty field names", async () => {
		const fetchStub = stubApi({
			status: "confirmed",
			canReview: false,
			hasSummary: false,
		});
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expect(screen.getByText("要点はまだありません")).toBeInTheDocument();
		expect(screen.queryByText("お客様の要望")).toBeNull();
		expect(
			fetchStub.mock.calls.some(([input]) =>
				String(input).includes(`/api/consultations/${CONSULTATION_ID}/summary`),
			),
		).toBe(false);
	});
	it("shows no input fields for a confirmed consultation with a reviewer", async () => {
		stubApi({ status: "confirmed", canReview: true });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expect(screen.queryAllByRole("textbox")).toHaveLength(0);
		expect(screen.queryAllByRole("combobox")).toHaveLength(0);
	});

	it("shows the summary as text for a confirmed consultation with a reviewer", async () => {
		stubApi({ status: "confirmed", canReview: true });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expectPlainText(DESIRE);
	});

	it("shows the speaker as text for a confirmed consultation with a reviewer", async () => {
		stubApi({ status: "confirmed", canReview: true });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expectPlainText(SPEAKER);
	});

	it("shows the note as text for a confirmed consultation with a reviewer", async () => {
		stubApi({ status: "confirmed", canReview: true });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expectPlainText(NOTE);
	});

	it("shows no input fields for a confirmed consultation with a viewer", async () => {
		stubApi({ status: "confirmed", canReview: false });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expect(screen.queryAllByRole("textbox")).toHaveLength(0);
		expect(screen.queryAllByRole("combobox")).toHaveLength(0);
	});

	it("shows the summary as text, not as an input field, for a confirmed consultation with a viewer", async () => {
		stubApi({ status: "confirmed", canReview: false });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expectPlainText(DESIRE);
	});

	it("shows input fields for an awaitingReview consultation with a reviewer", async () => {
		stubApi({ status: "awaitingReview", canReview: true });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expect(screen.queryAllByRole("textbox").length).toBeGreaterThan(0);
		expect(screen.queryAllByRole("combobox").length).toBeGreaterThan(0);
	});

	it("does not show the original text of a masked range for a confirmed consultation", async () => {
		stubApi({ status: "confirmed", canReview: true });
		renderPage(false);
		await screen.findByRole("heading", { level: 1, name: TITLE });
		await waitFor(() => expect(screen.queryByText("読み込み中")).toBeNull());
		expect(document.body.textContent ?? "").not.toContain(ORIGINAL_SPAN);
	});

	it("does not show the original text of a masked range for a confirmed consultation with a viewer", async () => {
		stubApi({ status: "confirmed", canReview: false });
		renderPage(false);
		await screen.findByText(MASKED);
		expect(document.body.textContent ?? "").not.toContain(ORIGINAL_SPAN);
	});
});

describe("ConsultationDetailPage tabs (criterion C)", () => {
	const findTablist = async () => {
		renderPage(false);
		return screen.findByRole("tablist");
	};

	it("puts the three tabs in a tablist with role tab", async () => {
		stubApi({ status: "awaitingReview", canReview: true });
		const tablist = await findTablist();
		const tabs = within(tablist).getAllByRole("tab");
		expect(tabs.map((tab) => tab.textContent)).toEqual([
			"文字起こし",
			"画面記録",
			"要点",
		]);
	});

	it("marks only the selected tab with aria-selected=true", async () => {
		stubApi({ status: "awaitingReview", canReview: true });
		const tablist = await findTablist();
		const tabs = within(tablist).getAllByRole("tab");
		const selected = tabs.filter(
			(tab) => tab.getAttribute("aria-selected") === "true",
		);
		expect(selected).toEqual([tabs[0]]);
		expect(
			tabs.slice(1).map((tab) => tab.getAttribute("aria-selected")),
		).toEqual(["false", "false"]);
	});

	it("moves focus to the next tab on ArrowRight", async () => {
		stubApi({ status: "awaitingReview", canReview: true });
		const tablist = await findTablist();
		const tabs = within(tablist).getAllByRole("tab");
		tabs[0].focus();
		fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
		await waitFor(() => expect(document.activeElement).toBe(tabs[1]));
	});

	it("selects the next tab on ArrowRight", async () => {
		stubApi({ status: "awaitingReview", canReview: true });
		const tablist = await findTablist();
		const tabs = within(tablist).getAllByRole("tab");
		tabs[0].focus();
		fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
		await waitFor(() =>
			expect(tabs[1]).toHaveAttribute("aria-selected", "true"),
		);
		expect(tabs[0]).toHaveAttribute("aria-selected", "false");
	});

	it("gives each tab a tabpanel it controls and that is labelled by it", async () => {
		stubApi({ status: "awaitingReview", canReview: true });
		const tablist = await findTablist();
		const tabs = within(tablist).getAllByRole("tab");
		const panels = screen.getAllByRole("tabpanel");
		expect(panels).toHaveLength(tabs.length);
		for (const tab of tabs) {
			const panel = document.getElementById(
				tab.getAttribute("aria-controls") ?? "",
			);
			expect(panel).not.toBeNull();
			expect(panel).toHaveAttribute("role", "tabpanel");
			expect(panel).toHaveAttribute("aria-labelledby", tab.id);
		}
	});
});
