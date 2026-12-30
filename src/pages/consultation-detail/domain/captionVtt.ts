export type CaptionCue = {
	startSeconds: number;
	endSeconds: number;
	text: string;
};

function timestampOf(seconds: number): string {
	const milliseconds = Math.round(seconds * 1000);
	const hours = Math.floor(milliseconds / 3_600_000);
	const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
	const secs = Math.floor((milliseconds % 60_000) / 1000);
	const millis = milliseconds % 1000;
	const pad = (value: number, width: number) =>
		String(value).padStart(width, "0");
	return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(secs, 2)}.${pad(millis, 3)}`;
}

export function captionVttOf(cues: CaptionCue[]): string {
	const blocks = cues.map(
		(cue) =>
			`${timestampOf(cue.startSeconds)} --> ${timestampOf(cue.endSeconds)}\n${cue.text}\n\n`,
	);
	return `WEBVTT\n\n${blocks.join("")}`;
}
