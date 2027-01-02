import { describe, expect, it } from "vitest";
import type { MaskDecision, MaskKind } from "../consultation/types";
import {
	addManualMask,
	decideConsultationMask,
	listConsultationMasks,
	type MaskReviewDeps,
} from "./ConsultationMaskReview";
import {
	InMemoryMasks,
	InMemoryPassages,
} from "./testing/inMemoryConsultationReview";
import {
	consultationOf,
	maskOf,
	passageOf,
} from "./testing/consultationReviewFixtures";

function setup(
	masks: ReturnType<typeof maskOf>[],
	text = "北川さんと小林さん",
) {
	const passages = new InMemoryPassages([
		passageOf({ id: "passage-1", text, maskedText: text }),
	]);
	const maskRows = new InMemoryMasks(masks);
	let nextId = 0;
	const deps: MaskReviewDeps = {
		repositories: { masks: maskRows, passages },
		newId: () => {
			nextId += 1;
			return `new-mask-${nextId}`;
		},
	};
	return { deps, passages, maskRows };
}

describe("listConsultationMasks", () => {
	it("gives each mask the span it covers in the passage", async () => {
		const { deps } = setup([
			maskOf({ id: "m1", startChar: 0, endChar: 2 }),
			maskOf({ id: "m2", startChar: 5, endChar: 7 }),
		]);
		const views = await listConsultationMasks(deps, consultationOf());
		expect(views.map((view) => view.span)).toEqual(["北川", "小林"]);
	});
});

describe("decideConsultationMask", () => {
	const cases: {
		name: string;
		mask: ReturnType<typeof maskOf>;
		decision: MaskDecision;
		status?: "awaitingReview" | "confirmed";
		expectedFailure?: string;
		expectedMaskedText?: string;
	}[] = [
		{
			name: "accepting an AI candidate masks its characters",
			mask: maskOf({
				id: "m1",
				decision: "proposed",
				startChar: 0,
				endChar: 2,
			}),
			decision: "accepted",
			expectedMaskedText: "■■さんと小林さん",
		},
		{
			name: "rejecting an accepted candidate restores the text",
			mask: maskOf({
				id: "m1",
				decision: "accepted",
				startChar: 0,
				endChar: 2,
			}),
			decision: "rejected",
			expectedMaskedText: "北川さんと小林さん",
		},
		{
			name: "a manual mask cannot go back to proposed",
			mask: maskOf({
				id: "m1",
				source: "manual",
				decision: "accepted",
				startChar: 0,
				endChar: 2,
			}),
			decision: "proposed",
			expectedFailure: "stateConflict",
		},
		{
			name: "a confirmed consultation is a state conflict",
			mask: maskOf({ id: "m1", decision: "proposed" }),
			decision: "accepted",
			status: "confirmed",
			expectedFailure: "stateConflict",
		},
	];
	it.each(cases)(
		"$name",
		async ({ mask, decision, status, expectedFailure, expectedMaskedText }) => {
			const { deps, passages } = setup([mask]);
			const result = await decideConsultationMask(deps, {
				consultation: consultationOf({ status: status ?? "awaitingReview" }),
				maskId: mask.id,
				decision,
			});
			if (expectedFailure !== undefined) {
				expect(result).toEqual({
					ok: false,
					failure: { status: expectedFailure },
				});
				return;
			}
			expect(result).toEqual({
				ok: true,
				value: { id: mask.id, decision, maskedText: expectedMaskedText },
			});
			expect(passages.rows.get("passage-1")?.maskedText).toBe(
				expectedMaskedText,
			);
		},
	);

	it("reports notFound for a mask of another consultation", async () => {
		const { deps } = setup([]);
		const result = await decideConsultationMask(deps, {
			consultation: consultationOf(),
			maskId: "missing",
			decision: "accepted",
		});
		expect(result).toEqual({ ok: false, failure: { status: "notFound" } });
	});
});

describe("decideConsultationMask under a concurrent decision", () => {
	class ListingBeforeHook extends InMemoryMasks {
		hook: (() => Promise<void>) | null = null;
		async listByConsultation(consultationId: string) {
			const snapshot = await super.listByConsultation(consultationId);
			const hook = this.hook;
			this.hook = null;
			if (hook !== null) await hook();
			return snapshot;
		}
	}

	it("keeps the masked text that reflects every decision when another decision lands during a refresh", async () => {
		const text = "北川さんと小林さん";
		const passages = new InMemoryPassages([
			passageOf({ id: "passage-1", text, maskedText: text }),
		]);
		const masks = new ListingBeforeHook([
			maskOf({ id: "m1", decision: "proposed", startChar: 0, endChar: 2 }),
			maskOf({ id: "m2", decision: "proposed", startChar: 5, endChar: 7 }),
		]);
		const deps: MaskReviewDeps = {
			repositories: { masks, passages },
			newId: () => "unused",
		};
		const consultation = consultationOf();
		masks.hook = async () => {
			await decideConsultationMask(deps, {
				consultation,
				maskId: "m2",
				decision: "accepted",
			});
		};
		const result = await decideConsultationMask(deps, {
			consultation,
			maskId: "m1",
			decision: "accepted",
		});
		expect(result).toEqual({
			ok: true,
			value: {
				id: "m1",
				decision: "accepted",
				maskedText: "■■さんと■■さん",
			},
		});
		expect(passages.rows.get("passage-1")?.maskedText).toBe(
			"■■さんと■■さん",
		);
	});

	it("returns stateConflict when the masked text keeps changing under the refresh", async () => {
		const text = "北川さんと小林さん";
		class NeverSwapping extends InMemoryPassages {
			async compareAndSetMaskedText() {
				return false;
			}
		}
		const passages = new NeverSwapping([
			passageOf({ id: "passage-1", text, maskedText: text }),
		]);
		const deps: MaskReviewDeps = {
			repositories: {
				masks: new InMemoryMasks([
					maskOf({ id: "m1", decision: "proposed", startChar: 0, endChar: 2 }),
				]),
				passages,
			},
			newId: () => "unused",
		};
		const result = await decideConsultationMask(deps, {
			consultation: consultationOf(),
			maskId: "m1",
			decision: "accepted",
		});
		expect(result).toEqual({
			ok: false,
			failure: { status: "stateConflict" },
		});
	});
});

describe("addManualMask", () => {
	const kinds: MaskKind[] = ["personName", "address", "phone", "other"];
	it.each(kinds.map((kind) => ({ kind })))(
		"stores a manual accepted mask of kind $kind",
		async ({ kind }) => {
			const { deps, maskRows } = setup([]);
			const result = await addManualMask(deps, {
				consultation: consultationOf(),
				passageId: "passage-1",
				startChar: 5,
				endChar: 7,
				kind,
			});
			expect(result).toEqual({
				ok: true,
				value: {
					id: "new-mask-1",
					passageId: "passage-1",
					startChar: 5,
					endChar: 7,
					kind,
					source: "manual",
					decision: "accepted",
					maskedText: "北川さんと■■さん",
				},
			});
			expect(maskRows.rows.get("new-mask-1")).toMatchObject({
				source: "manual",
				decision: "accepted",
			});
		},
	);

	const invalidRanges: { name: string; startChar: number; endChar: number }[] =
		[
			{ name: "empty range", startChar: 2, endChar: 2 },
			{ name: "reversed range", startChar: 4, endChar: 1 },
			{ name: "negative start", startChar: -1, endChar: 2 },
			{ name: "past the end of the text", startChar: 0, endChar: 99 },
			{ name: "fractional offset", startChar: 0.5, endChar: 2 },
		];
	it.each(invalidRanges)("rejects an $name", async ({ startChar, endChar }) => {
		const { deps } = setup([]);
		const result = await addManualMask(deps, {
			consultation: consultationOf(),
			passageId: "passage-1",
			startChar,
			endChar,
			kind: "other",
		});
		expect(result).toEqual({
			ok: false,
			failure: { status: "invalidRequest" },
		});
	});

	const conflicts: {
		name: string;
		existing: ReturnType<typeof maskOf>;
		startChar: number;
		endChar: number;
	}[] = [
		{
			name: "overlapping an accepted mask",
			existing: maskOf({
				id: "m1",
				decision: "accepted",
				startChar: 0,
				endChar: 3,
			}),
			startChar: 2,
			endChar: 4,
		},
		{
			name: "the same range as a rejected mask",
			existing: maskOf({
				id: "m1",
				decision: "rejected",
				startChar: 0,
				endChar: 2,
			}),
			startChar: 0,
			endChar: 2,
		},
	];
	it.each(conflicts)(
		"is a mask conflict when $name",
		async ({ existing, startChar, endChar }) => {
			const { deps } = setup([existing]);
			const result = await addManualMask(deps, {
				consultation: consultationOf(),
				passageId: "passage-1",
				startChar,
				endChar,
				kind: "other",
			});
			expect(result).toEqual({
				ok: false,
				failure: { status: "maskConflict" },
			});
		},
	);

	it("allows overlapping a rejected mask", async () => {
		const { deps } = setup([
			maskOf({ id: "m1", decision: "rejected", startChar: 0, endChar: 3 }),
		]);
		const result = await addManualMask(deps, {
			consultation: consultationOf(),
			passageId: "passage-1",
			startChar: 2,
			endChar: 4,
			kind: "other",
		});
		expect(result.ok).toBe(true);
	});

	it("reports notFound for a passage of another consultation", async () => {
		const { deps } = setup([]);
		const result = await addManualMask(deps, {
			consultation: consultationOf(),
			passageId: "passage-x",
			startChar: 0,
			endChar: 1,
			kind: "other",
		});
		expect(result).toEqual({ ok: false, failure: { status: "notFound" } });
	});
});
