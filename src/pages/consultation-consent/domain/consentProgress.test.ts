import { describe, expect, it } from "vitest";
import {
	consentProgressOf,
	type ParticipantConsentView,
} from "./consentProgress";

const person = (
	decision: ParticipantConsentView["consent"]["decision"],
	position: number,
): ParticipantConsentView => ({
	id: `p${position}`,
	displayName: `人${position}`,
	position,
	consent: { decision },
});

describe("consentProgressOf", () => {
	it.each([
		{
			name: "all granted allows start",
			participants: [person("granted", 1), person("granted", 2)],
			granted: 2,
			canStart: true,
			hasDeclined: false,
		},
		{
			name: "one pending blocks start",
			participants: [person("granted", 1), person("pending", 2)],
			granted: 1,
			canStart: false,
			hasDeclined: false,
		},
		{
			name: "one declined blocks start and is reported",
			participants: [person("granted", 1), person("declined", 2)],
			granted: 1,
			canStart: false,
			hasDeclined: true,
		},
		{
			name: "no participant never allows start",
			participants: [],
			granted: 0,
			canStart: false,
			hasDeclined: false,
		},
	])("$name", ({ participants, granted, canStart, hasDeclined }) => {
		expect(consentProgressOf(participants)).toEqual({
			granted,
			total: participants.length,
			hasDeclined,
			canStart,
		});
	});
});
