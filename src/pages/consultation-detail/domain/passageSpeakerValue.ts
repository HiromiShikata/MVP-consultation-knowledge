import type { SpeakerRef, SpeakerView } from "./consultationDetailTypes";

export function speakerValueOf(speaker: SpeakerView | null): string {
	if (speaker === null) return "";
	return `${speaker.kind}:${speaker.id}`;
}

export function speakerRefOf(value: string): SpeakerRef | null {
	if (value === "") return null;
	const separator = value.indexOf(":");
	const kind = value.slice(0, separator);
	const id = value.slice(separator + 1);
	return kind === "participant"
		? { kind: "participant", participantId: id }
		: { kind: "staff", userId: id };
}
