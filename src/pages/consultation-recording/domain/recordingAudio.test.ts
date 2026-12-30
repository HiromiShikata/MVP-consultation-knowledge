import { describe, expect, it } from "vitest";
import { inspectWavChunk } from "../../../domain/usecase/consultationRecordingAudio";
import {
	CHUNK_SAMPLES,
	encodeWav16kMono,
	floatToPcm16,
	formatElapsed,
	resampleLinear,
	sampleCountToMs,
	splitPcmChunks,
} from "./recordingAudio";

describe("encodeWav16kMono", () => {
	it("writes a chunk that the server accepts as 16 kHz mono 16-bit WAV", () => {
		const bytes = encodeWav16kMono(new Int16Array(320));
		expect(bytes.byteLength).toBe(684);
		expect(inspectWavChunk(bytes)).toEqual({ status: "valid", dataBytes: 640 });
	});

	it("writes the full-length chunk at the server's maximum size", () => {
		const bytes = encodeWav16kMono(new Int16Array(CHUNK_SAMPLES));
		expect(bytes.byteLength).toBe(1920044);
		expect(inspectWavChunk(bytes).status).toBe("valid");
	});
});

describe("floatToPcm16", () => {
	it.each([
		{ name: "silence", input: [0], expected: [0] },
		{ name: "full positive", input: [1], expected: [32767] },
		{ name: "full negative", input: [-1], expected: [-32768] },
		{ name: "overshoot is clamped", input: [2, -2], expected: [32767, -32768] },
	])("converts $name", ({ input, expected }) => {
		expect(Array.from(floatToPcm16(new Float32Array(input)))).toEqual(expected);
	});
});

describe("resampleLinear", () => {
	it.each([
		{
			name: "the same rate is returned unchanged",
			input: [0.5, 0.25],
			from: 16000,
			expected: [0.5, 0.25],
		},
		{
			name: "48 kHz to 16 kHz keeps one sample in three",
			input: [0, 0.3, 0.6, 0.9, 0.3, 0.6],
			from: 48000,
			expected: [0, 0.9],
		},
		{
			name: "8 kHz to 16 kHz doubles the length by interpolating",
			input: [0, 1],
			from: 8000,
			expected: [0, 0.5, 1, 1],
		},
	])("resamples when $name", ({ input, from, expected }) => {
		const out = resampleLinear(new Float32Array(input), from, 16000);
		expect(out.length).toBe(expected.length);
		for (const [index, value] of expected.entries())
			expect(out[index]).toBeCloseTo(value, 5);
	});
});

describe("sampleCountToMs", () => {
	it.each([
		{ samples: 16000, expected: 1000 },
		{ samples: 8, expected: 0 },
		{ samples: 960000, expected: 60000 },
	])("converts $samples samples to $expected ms", ({ samples, expected }) => {
		expect(sampleCountToMs(samples)).toBe(expected);
	});
});

describe("formatElapsed", () => {
	it.each([
		{ ms: 0, expected: "00:00:00" },
		{ ms: 1500, expected: "00:00:01" },
		{ ms: 24 * 60 * 1000 + 18000, expected: "00:24:18" },
		{ ms: 3723000, expected: "01:02:03" },
		{ ms: -5, expected: "00:00:00" },
	])("formats $ms ms as $expected", ({ ms, expected }) => {
		expect(formatElapsed(ms)).toBe(expected);
	});
});

describe("splitPcmChunks", () => {
	it.each([
		{ name: "an empty input", length: 0, lengths: [] },
		{ name: "a short input", length: 10, lengths: [10] },
		{
			name: "exactly one chunk",
			length: CHUNK_SAMPLES,
			lengths: [CHUNK_SAMPLES],
		},
		{
			name: "one chunk and a tail",
			length: CHUNK_SAMPLES + 5,
			lengths: [CHUNK_SAMPLES, 5],
		},
	])("splits $name into 60 second pieces", ({ length, lengths }) => {
		expect(
			splitPcmChunks(new Int16Array(length)).map((chunk) => chunk.length),
		).toEqual(lengths);
	});
});
