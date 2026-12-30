import { describe, expect, it } from "vitest";
import type { OrganizationViewScope } from "../consultation/consultationVisibility";
import { ConsultationHome, tokyoDateOf } from "./consultationHome";

describe("tokyoDateOf", () => {
	it.each([
		{ iso: "2026-12-28T14:59:59.000Z", date: "2026-12-28" },
		{ iso: "2026-12-28T15:00:00.000Z", date: "2026-12-29" },
		{ iso: "2026-12-31T16:00:00.000Z", date: "2027-01-01" },
	])("maps $iso to the Tokyo date $date", ({ iso, date }) => {
		expect(tokyoDateOf(iso)).toBe(date);
	});
});

describe("ConsultationHome permission gating", () => {
	const allScope: OrganizationViewScope = { kind: "all" };
	it.each([
		{
			name: "record scope only",
			recordScope: allScope,
			reviewScope: null,
			canRecord: true,
			hasToday: true,
		},
		{
			name: "review scope only",
			recordScope: null,
			reviewScope: allScope,
			canRecord: false,
			hasToday: true,
		},
		{
			name: "no consultation scope",
			recordScope: null,
			reviewScope: null,
			canRecord: false,
			hasToday: false,
		},
	])(
		"sets canRecord and today from scopes: $name",
		({ recordScope, reviewScope, canRecord, hasToday }) => {
			const result = ConsultationHome({
				rows: [],
				viewer: { userId: "user-1" },
				recordScope,
				reviewScope,
				askQuestion: false,
				recentQuestions: [],
				nowIso: "2026-12-28T00:00:00.000Z",
			});
			expect({
				canRecord: result.canRecord,
				hasToday: result.today !== undefined,
			}).toEqual({ canRecord, hasToday });
		},
	);
});
