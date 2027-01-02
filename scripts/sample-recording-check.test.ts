import { describe, expect, it } from "vitest";
import { checkSampleRecording, parseWav } from "./sample-recording-check.mjs";

const RATE = 16000;

const wavOf = (samples: Int16Array, sampleRate = RATE): Buffer => {
	const pcm = Buffer.from(samples.buffer);
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + pcm.length, 4);
	header.write("WAVE", 8);
	header.write("fmt ", 12);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(sampleRate, 24);
	header.writeUInt32LE(sampleRate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(pcm.length, 40);
	return Buffer.concat([header, pcm]);
};

const recordingOf = ({
	totalMs,
	speech,
	noiseAtMs,
	noise = 1,
}: {
	totalMs: number;
	speech: Array<[number, number]>;
	noiseAtMs?: number;
	noise?: number;
}): Buffer => {
	const samples = new Int16Array((totalMs * RATE) / 1000);
	for (const [startMs, endMs] of speech)
		for (let i = (startMs * RATE) / 1000; i < (endMs * RATE) / 1000; i += 1)
			samples[i] = Math.round(6000 * Math.sin((2 * Math.PI * 440 * i) / RATE));
	if (noiseAtMs !== undefined) samples[(noiseAtMs * RATE) / 1000] = noise;
	return wavOf(samples);
};

const turns = [
	{ timing_ms: 100, end_timing_ms: 400 },
	{ timing_ms: 600, end_timing_ms: 900 },
];

const check = (wav: Buffer, durationMs = 1000) =>
	checkSampleRecording({ wav, durationMs, turns });

describe("checkSampleRecording", () => {
	it("passes when the duration matches, speech starts at each timing and every gap is silent", () => {
		const result = check(
			recordingOf({
				totalMs: 1000,
				speech: [
					[100, 400],
					[600, 900],
				],
			}),
		);
		expect(result.failures).toEqual([]);
		expect(result.ok).toBe(true);
	});

	it("fails when the WAV duration differs from duration_ms", () => {
		const result = check(
			recordingOf({
				totalMs: 1100,
				speech: [
					[100, 400],
					[600, 900],
				],
			}),
		);
		expect(result.ok).toBe(false);
		expect(result.failures).toEqual([
			"duration: the WAV is 1100 ms but the sample duration_ms is 1000",
		]);
	});

	it("accepts speech that starts up to 200 ms after timing_ms", () => {
		const result = check(
			recordingOf({
				totalMs: 1000,
				speech: [
					[100, 400],
					[650, 900],
				],
			}),
		);
		expect(result.failures).toEqual([]);
	});

	it("fails when speech does not start within 200 ms of a turn's timing_ms", () => {
		const result = check(
			recordingOf({
				totalMs: 1000,
				speech: [
					[100, 400],
					[850, 900],
				],
			}),
		);
		expect(result.ok).toBe(false);
		expect(result.failures).toEqual([
			"onset: turn 2 has no speech within 200 ms of 600 ms",
		]);
	});

	it("accepts rounding noise of up to 4 in a gap", () => {
		const result = check(
			recordingOf({
				totalMs: 1000,
				speech: [
					[100, 400],
					[600, 900],
				],
				noiseAtMs: 500,
				noise: 4,
			}),
		);
		expect(result.failures).toEqual([]);
	});

	it("fails when the gap before a turn is not silent", () => {
		const result = check(
			recordingOf({
				totalMs: 1000,
				speech: [
					[100, 400],
					[600, 900],
				],
				noiseAtMs: 500,
				noise: 5,
			}),
		);
		expect(result.ok).toBe(false);
		expect(result.failures).toEqual([
			"gap: turn 2 is preceded by sound (peak 5) between 400 and 600 ms",
		]);
	});

	it("rejects a file that is not 16-bit PCM", () => {
		const wav = recordingOf({ totalMs: 100, speech: [] });
		wav.writeUInt16LE(8, 34);
		expect(() => parseWav(wav)).toThrow("the file is not 16-bit PCM");
	});

	it("rejects malformed WAV containers", () => {
		const validHeader = Buffer.alloc(12);
		validHeader.write("RIFF", 0);
		validHeader.write("WAVE", 8);
		const cases = [
			{
				name: "a truncated header",
				wav: Buffer.alloc(11),
				error: "the file is not a RIFF/WAVE file",
			},
			{
				name: "an invalid RIFF signature",
				wav: Buffer.from("RIFX0000WAVE"),
				error: "the file is not a RIFF/WAVE file",
			},
			{
				name: "a container without fmt or data chunks",
				wav: validHeader,
				error: "the file has no fmt or data chunk",
			},
		];

		for (const testCase of cases)
			expect(() => parseWav(testCase.wav), testCase.name).toThrow(
				testCase.error,
			);
	});
});
