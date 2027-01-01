import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// Speech is a 50 ms block whose RMS is at least 300 on the 16-bit scale (about -41 dBFS).
// Speech must start within 200 ms of the turn's timing_ms: the recording's first
// syllables are quiet for up to about 150 ms in some turns.
export const SPEECH_BLOCK_MS = 50;
export const SPEECH_RMS_MIN = 300;
export const SPEECH_ONSET_WINDOW_MS = 200;
// A gap is silent when its peak is at most 4 on the 16-bit scale (about -78 dBFS).
// The recording's gaps hold 0 to 2 of rounding noise, not exact zeros.
export const SILENCE_PEAK_MAX = 4;

const fourCharacters = (bytes, offset) =>
	String.fromCharCode(...bytes.subarray(offset, offset + 4));

export const parseWav = (wav) => {
	if (
		wav.length < 12 ||
		fourCharacters(wav, 0) !== "RIFF" ||
		fourCharacters(wav, 8) !== "WAVE"
	)
		throw new Error("the file is not a RIFF/WAVE file");
	let format = null;
	let data = null;
	let offset = 12;
	while (offset + 8 <= wav.length) {
		const id = fourCharacters(wav, offset);
		const size = wav.readUInt32LE(offset + 4);
		const body = offset + 8;
		if (id === "fmt ") {
			format = {
				formatTag: wav.readUInt16LE(body),
				channels: wav.readUInt16LE(body + 2),
				sampleRate: wav.readUInt32LE(body + 4),
				bits: wav.readUInt16LE(body + 14),
			};
		} else if (id === "data") {
			data = wav.subarray(body, Math.min(body + size, wav.length));
		}
		offset = body + size + (size % 2);
	}
	if (format === null || data === null)
		throw new Error("the file has no fmt or data chunk");
	if (format.formatTag !== 1 || format.bits !== 16)
		throw new Error("the file is not 16-bit PCM");
	const samples = new Int16Array(Math.floor(data.length / 2));
	for (let i = 0; i < samples.length; i += 1)
		samples[i] = data.readInt16LE(i * 2);
	const frames = Math.floor(samples.length / format.channels);
	return {
		sampleRate: format.sampleRate,
		channels: format.channels,
		samples,
		frames,
	};
};

const sampleRange = ({ sampleRate, channels, samples }, startMs, endMs) => {
	const firstFrame = Math.max(0, Math.round((startMs * sampleRate) / 1000));
	const endFrame = Math.min(
		Math.round((endMs * sampleRate) / 1000),
		Math.floor(samples.length / channels),
	);
	return samples.subarray(
		firstFrame * channels,
		Math.max(firstFrame, endFrame) * channels,
	);
};

export const rmsBetween = (wav, startMs, endMs) => {
	const range = sampleRange(wav, startMs, endMs);
	if (range.length === 0) return 0;
	let sum = 0;
	for (const value of range) sum += value * value;
	return Math.sqrt(sum / range.length);
};

export const peakBetween = (wav, startMs, endMs) => {
	let peak = 0;
	for (const value of sampleRange(wav, startMs, endMs))
		peak = Math.max(peak, Math.abs(value));
	return peak;
};

// Offset in ms of the first speech block that starts inside the onset window, or null.
export const speechOnsetOffsetMs = (recording, timingMs) => {
	for (
		let offset = 0;
		offset < SPEECH_ONSET_WINDOW_MS;
		offset += SPEECH_BLOCK_MS
	)
		if (
			rmsBetween(
				recording,
				timingMs + offset,
				timingMs + offset + SPEECH_BLOCK_MS,
			) >= SPEECH_RMS_MIN
		)
			return offset;
	return null;
};

// turns: [{ timing_ms, end_timing_ms }] in order, as in scripts/sample.json.
export const checkSampleRecording = ({ wav, durationMs, turns }) => {
	const recording = parseWav(wav);
	const wavDurationMs = Math.round(
		(recording.frames * 1000) / recording.sampleRate,
	);
	const failures = [];
	const measured = { wavDurationMs, turns: [] };
	if (wavDurationMs !== durationMs)
		failures.push(
			`duration: the WAV is ${wavDurationMs} ms but the sample duration_ms is ${durationMs}`,
		);
	turns.forEach((turn, index) => {
		const number = index + 1;
		const gapStart = index === 0 ? 0 : turns[index - 1].end_timing_ms;
		const gapPeak = peakBetween(recording, gapStart, turn.timing_ms);
		const onsetOffset = speechOnsetOffsetMs(recording, turn.timing_ms);
		measured.turns.push({
			number,
			timingMs: turn.timing_ms,
			gapPeak,
			onsetOffset,
		});
		if (gapPeak > SILENCE_PEAK_MAX)
			failures.push(
				`gap: turn ${number} is preceded by sound (peak ${gapPeak}) between ${gapStart} and ${turn.timing_ms} ms`,
			);
		if (onsetOffset === null)
			failures.push(
				`onset: turn ${number} has no speech within ${SPEECH_ONSET_WINDOW_MS} ms of ${turn.timing_ms} ms`,
			);
	});
	return { ok: failures.length === 0, failures, measured };
};

const main = async () => {
	const wavPath = process.argv[2];
	if (!wavPath) {
		console.error(
			"usage: npm run check:sample-recording -- <consultation-1.wav>",
		);
		process.exitCode = 2;
		return;
	}
	const sample = JSON.parse(
		await readFile(new URL("./sample.json", import.meta.url), "utf8"),
	);
	const consultation = sample.scripts.find(
		(script) => script.id === "consultation-1",
	);
	let wav;
	try {
		wav = await readFile(wavPath);
	} catch {
		console.error("cannot read the WAV file given as the argument");
		process.exitCode = 2;
		return;
	}
	let result;
	try {
		result = checkSampleRecording({
			wav,
			durationMs: consultation.duration_ms,
			turns: consultation.timing_ms.map((timing, index) => ({
				timing_ms: timing,
				end_timing_ms: consultation.end_timing_ms[index],
			})),
		});
	} catch (error) {
		console.error(`FAIL: ${error.message}`);
		process.exitCode = 1;
		return;
	}
	console.log(
		`WAV duration: ${result.measured.wavDurationMs} ms (duration_ms ${consultation.duration_ms})`,
	);
	for (const turn of result.measured.turns)
		console.log(
			`turn ${turn.number} at ${turn.timingMs} ms: speech starts at +${turn.onsetOffset ?? "none"} ms, gap peak ${turn.gapPeak}`,
		);
	if (result.ok) {
		console.log(`PASS: ${result.measured.turns.length} turns checked`);
		return;
	}
	for (const failure of result.failures) console.log(`FAIL ${failure}`);
	process.exitCode = 1;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await main();
