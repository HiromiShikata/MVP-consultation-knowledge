import { describe, expect, it } from "vitest";
import type { SpeakerRef } from "../consultation/types";
import {
	assignPassageSpeaker,
	listConsultationPassages,
	saveExpertNote,
	type PassageReviewDeps,
} from "./ConsultationPassageReview";
import {
	InMemoryParticipants,
	InMemoryPassages,
} from "./testing/inMemoryConsultationReview";
import {
	consultationOf,
	participantOf,
	passageOf,
} from "./testing/consultationReviewFixtures";

function depsWith(
	passages: InMemoryPassages,
	options: { staffAllowed?: boolean } = {},
): PassageReviewDeps {
	return {
		repositories: {
			passages,
			participants: new InMemoryParticipants([participantOf("p-1")]),
		},
		staffNameOf: async (userId) => `職員 ${userId}`,
		addresseeAllowed: async () => true,
		staffSpeakerAllowed: async () => options.staffAllowed ?? true,
	};
}

describe("listConsultationPassages", () => {
	const speakerCases: {
		name: string;
		speaker: SpeakerRef | null;
		expected: unknown;
	}[] = [
		{ name: "no speaker", speaker: null, expected: null },
		{
			name: "participant speaker carries the display name",
			speaker: { kind: "participant", participantId: "p-1" },
			expected: { kind: "participant", id: "p-1", name: "同CSV列者 p-1" },
		},
		{
			name: "staff speaker carries the user name",
			speaker: { kind: "staff", userId: "u-9" },
			expected: { kind: "staff", id: "u-9", name: "職員 u-9" },
		},
	];
	it.each(speakerCases)(
		"speaker view: $name",
		async ({ speaker, expected }) => {
			const passages = new InMemoryPassages([
				passageOf({ id: "passage-1", speaker, expertNote: "注記" }),
			]);
			const page = await listConsultationPassages(depsWith(passages), {
				consultation: consultationOf(),
				reviewer: true,
				limit: 100,
				offset: 0,
			});
			expect(page.items[0]).toMatchObject({
				speaker: expected,
				timeLabel: "18:42",
			});
		},
	);

	it("gives the reviewer the original text and note", async () => {
		const passages = new InMemoryPassages([
			passageOf({
				id: "passage-1",
				text: "北川です",
				maskedText: "■■です",
				expertNote: "注記",
			}),
		]);
		const page = await listConsultationPassages(depsWith(passages), {
			consultation: consultationOf(),
			reviewer: true,
			limit: 100,
			offset: 0,
		});
		expect(page.items[0]).toMatchObject({
			text: "北川です",
			expertNote: "注記",
			maskedText: "■■です",
		});
	});

	it("leaves the text and note out for a recorder without review permission", async () => {
		const passages = new InMemoryPassages([
			passageOf({
				id: "passage-1",
				text: "北川です",
				maskedText: "■■です",
				expertNote: "注記",
			}),
		]);
		const page = await listConsultationPassages(depsWith(passages), {
			consultation: consultationOf(),
			reviewer: false,
			limit: 100,
			offset: 0,
		});
		expect(page.items[0]).not.toHaveProperty("text");
		expect(page.items[0]).not.toHaveProperty("expertNote");
		expect(page.items[0]).toMatchObject({ maskedText: "■■です" });
	});

	it("passes limit and offset through and reports the total", async () => {
		const rows = [1, 2, 3].map((sequence) =>
			passageOf({ id: `passage-${sequence}`, sequence }),
		);
		const page = await listConsultationPassages(
			depsWith(new InMemoryPassages(rows)),
			{ consultation: consultationOf(), reviewer: false, limit: 2, offset: 1 },
		);
		expect(page).toMatchObject({ total: 3, limit: 2, offset: 1 });
		expect(page.items.map((item) => item.id)).toEqual([
			"passage-2",
			"passage-3",
		]);
	});
});

describe("assignPassageSpeaker", () => {
	const cases: {
		name: string;
		status: "awaitingReview" | "transcribing";
		initial: SpeakerRef | null;
		speaker: SpeakerRef | null;
		staffAllowed?: boolean;
		expectedFailure?: string;
		expectWrite: boolean;
	}[] = [
		{
			name: "not awaiting review is a state conflict",
			status: "transcribing",
			initial: null,
			speaker: null,
			expectedFailure: "stateConflict",
			expectWrite: false,
		},
		{
			name: "a participant of another consultation is an invalid reference",
			status: "awaitingReview",
			initial: null,
			speaker: { kind: "participant", participantId: "p-other" },
			expectedFailure: "invalidReference",
			expectWrite: false,
		},
		{
			name: "a staff user without record or review permission is an invalid reference",
			status: "awaitingReview",
			initial: null,
			speaker: { kind: "staff", userId: "u-1" },
			staffAllowed: false,
			expectedFailure: "invalidReference",
			expectWrite: false,
		},
		{
			name: "a participant is written",
			status: "awaitingReview",
			initial: null,
			speaker: { kind: "participant", participantId: "p-1" },
			expectWrite: true,
		},
		{
			name: "a staff user is written",
			status: "awaitingReview",
			initial: null,
			speaker: { kind: "staff", userId: "u-1" },
			expectWrite: true,
		},
		{
			name: "clearing the speaker is written",
			status: "awaitingReview",
			initial: { kind: "participant", participantId: "p-1" },
			speaker: null,
			expectWrite: true,
		},
	];
	it.each(cases)(
		"$name",
		async ({
			status,
			initial,
			speaker,
			staffAllowed,
			expectedFailure,
			expectWrite,
		}) => {
			const passages = new InMemoryPassages([
				passageOf({ id: "passage-1", speaker: initial }),
			]);
			const result = await assignPassageSpeaker(
				depsWith(passages, { staffAllowed }),
				{
					consultation: consultationOf({ status }),
					passageId: "passage-1",
					speaker,
				},
			);
			if (expectedFailure !== undefined)
				expect(result).toEqual({
					ok: false,
					failure: { status: expectedFailure },
				});
			else
				expect(result).toEqual({
					ok: true,
					value: { id: "passage-1", speaker },
				});
			expect(passages.updatedSpeakers.length > 0).toBe(expectWrite);
		},
	);

	it("reports notFound for a passage in another consultation", async () => {
		const passages = new InMemoryPassages([
			passageOf({ id: "passage-1", consultationId: "consultation-2" }),
		]);
		const result = await assignPassageSpeaker(depsWith(passages), {
			consultation: consultationOf(),
			passageId: "passage-1",
			speaker: null,
		});
		expect(result).toEqual({ ok: false, failure: { status: "notFound" } });
	});

	it("does not write when the same speaker is sent again", async () => {
		const passages = new InMemoryPassages([
			passageOf({ id: "passage-1", speaker: { kind: "staff", userId: "u-1" } }),
		]);
		const result = await assignPassageSpeaker(depsWith(passages), {
			consultation: consultationOf(),
			passageId: "passage-1",
			speaker: { kind: "staff", userId: "u-1" },
		});
		expect(result.ok).toBe(true);
		expect(passages.updatedSpeakers).toEqual([]);
	});
});

describe("saveExpertNote", () => {
	const cases: {
		name: string;
		note: string | null;
		expectedStored: string | null;
		expectedFailure?: string;
	}[] = [
		{ name: "a note is stored", note: "次回確認", expectedStored: "次回確認" },
		{ name: "an empty string clears the note", note: "", expectedStored: null },
		{ name: "null clears the note", note: null, expectedStored: null },
		{
			name: "500 characters is accepted",
			note: "あ".repeat(500),
			expectedStored: "あ".repeat(500),
		},
		{
			name: "501 characters is an invalid request",
			note: "あ".repeat(501),
			expectedStored: null,
			expectedFailure: "invalidRequest",
		},
	];
	it.each(cases)("$name", async ({ note, expectedStored, expectedFailure }) => {
		const passages = new InMemoryPassages([
			passageOf({ id: "passage-1", expertNote: "旧い注記" }),
		]);
		const result = await saveExpertNote(depsWith(passages), {
			consultation: consultationOf(),
			passageId: "passage-1",
			note,
		});
		if (expectedFailure !== undefined) {
			expect(result).toEqual({
				ok: false,
				failure: { status: expectedFailure },
			});
			expect(passages.updatedNotes).toEqual([]);
			return;
		}
		expect(result).toEqual({
			ok: true,
			value: { id: "passage-1", expertNote: expectedStored },
		});
		expect(passages.updatedNotes).toEqual([
			{ passageId: "passage-1", note: expectedStored },
		]);
	});

	it("is a state conflict unless the consultation is awaiting review", async () => {
		const passages = new InMemoryPassages([passageOf({ id: "passage-1" })]);
		const result = await saveExpertNote(depsWith(passages), {
			consultation: consultationOf({ status: "confirmed" }),
			passageId: "passage-1",
			note: "x",
		});
		expect(result).toEqual({ ok: false, failure: { status: "stateConflict" } });
	});
});
