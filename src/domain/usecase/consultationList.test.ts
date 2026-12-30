import { describe, expect, it } from "vitest";
import type { Consultation, ConsultationStatus } from "../consultation/types";
import { ConsultationList, type ConsultationListRow } from "./consultationList";

const NOW = "2026-12-28T00:00:00.000Z";

const row = (
	id: string,
	status: ConsultationStatus,
	overrides: Partial<Consultation> = {},
): ConsultationListRow => ({
	consultation: {
		id,
		tenantId: "t",
		organizationId: "head",
		assigneeUserId: "user-a",
		title: `相談 ${id}`,
		scheduledAt: "2026-12-20T01:00:00.000Z",
		plannedMicrophone: "builtin",
		plannedCaptureSource: "fullScreen",
		status,
		failureCode: null,
		createdByUserId: "user-a",
		createdAt: "2026-12-19T00:00:00.000Z",
		retentionUntilAt: "2029-12-19T00:00:00.000Z",
		confirmedAt: null,
		confirmedByUserId: null,
		purgedAt: null,
		...overrides,
	},
	assigneeName: "例 担当",
	organizationName: "本社",
	durationMs: null,
});

const base = {
	viewer: { userId: "user-viewer" },
	scope: { kind: "organizations", organizationIds: ["head"] } as const,
	nowIso: NOW,
	tab: "all" as const,
	query: "",
	limit: 20,
	offset: 0,
};

describe("ConsultationList", () => {
	it.each([
		{
			name: "all tab returns every visible consultation",
			rows: [row("a", "registered"), row("b", "confirmed")],
			overrides: {},
			ids: ["a", "b"],
		},
		{
			name: "awaitingReview tab filters by status",
			rows: [row("a", "registered"), row("b", "awaitingReview")],
			overrides: { tab: "awaitingReview" as const },
			ids: ["b"],
		},
		{
			name: "confirmed tab filters by status",
			rows: [row("a", "confirmed"), row("b", "awaitingReview")],
			overrides: { tab: "confirmed" as const },
			ids: ["a"],
		},
		{
			name: "query matches the title substring",
			rows: [row("a", "registered"), row("b", "registered")],
			overrides: { query: "相談 b" },
			ids: ["b"],
		},
		{
			name: "a consultation outside the scope is excluded",
			rows: [row("a", "registered", { organizationId: "west" })],
			overrides: {},
			ids: [],
		},
		{
			name: "an expired consultation is excluded",
			rows: [
				row("a", "registered", {
					retentionUntilAt: "2025-01-01T00:00:00.000Z",
				}),
			],
			overrides: {},
			ids: [],
		},
		{
			name: "a purged consultation is excluded",
			rows: [row("a", "registered", { purgedAt: "2026-12-01T00:00:00.000Z" })],
			overrides: {},
			ids: [],
		},
	])("$name", ({ rows, overrides, ids }) => {
		const result = ConsultationList({ ...base, rows, ...overrides });
		expect(result.items.map((item) => item.id)).toEqual(ids);
		expect(result.total).toBe(ids.length);
	});

	it("counts ignore tab and query, and pages with limit and offset", () => {
		const rows = [
			row("a", "registered"),
			row("b", "awaitingReview"),
			row("c", "confirmed"),
			row("d", "confirmed"),
		];
		const result = ConsultationList({
			...base,
			rows,
			tab: "confirmed",
			query: "zzz",
			limit: 1,
			offset: 1,
		});
		expect(result.counts).toEqual({ all: 4, awaitingReview: 1, confirmed: 2 });
		expect(result.total).toBe(0);
		const paged = ConsultationList({ ...base, rows, limit: 2, offset: 2 });
		expect(paged.items.map((item) => item.id)).toEqual(["c", "d"]);
		expect(paged.items).toHaveLength(2);
		expect(paged.total).toBe(4);
	});
});
