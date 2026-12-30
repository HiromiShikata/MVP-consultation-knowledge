import { describe, expect, it } from "vitest";
import { speakerRefOf, speakerValueOf } from "./passageSpeakerValue";

describe("speaker select values", () => {
	const cases: {
		name: string;
		value: string;
		ref: ReturnType<typeof speakerRefOf>;
		view: Parameters<typeof speakerValueOf>[0];
	}[] = [
		{ name: "empty value is no speaker", value: "", ref: null, view: null },
		{
			name: "participant value",
			value: "participant:pt-1",
			ref: { kind: "participant", participantId: "pt-1" },
			view: { kind: "participant", id: "pt-1", name: "担当A" },
		},
		{
			name: "staff value",
			value: "staff:u-aoki",
			ref: { kind: "staff", userId: "u-aoki" },
			view: { kind: "staff", id: "u-aoki", name: "青木" },
		},
	];
	it.each(cases)("$name", ({ value, ref, view }) => {
		expect(speakerRefOf(value)).toEqual(ref);
		expect(speakerValueOf(view)).toBe(value);
	});
});
