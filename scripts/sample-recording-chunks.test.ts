import { describe, expect, it } from "vitest";
import { inspectWavChunk } from "../src/domain/usecase/consultationRecordingAudio";
import {
	CHUNK_DATA_BYTES,
	splitWavIntoChunks,
} from "./sample-recording-chunks.mjs";

const wavOf = (
	pcm: Buffer,
	format: { sampleRate?: number; channels?: number; bits?: number } = {},
): Buffer => {
	const sampleRate = format.sampleRate ?? 16000;
	const channels = format.channels ?? 1;
	const bits = format.bits ?? 16;
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + pcm.length, 4);
	header.write("WAVE", 8);
	header.write("fmt ", 12);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(channels, 22);
	header.writeUInt32LE(sampleRate, 24);
	header.writeUInt32LE((sampleRate * channels * bits) / 8, 28);
	header.writeUInt16LE((channels * bits) / 8, 32);
	header.writeUInt16LE(bits, 34);
	header.write("data", 36);
	header.writeUInt32LE(pcm.length, 40);
	return Buffer.concat([header, pcm]);
};

const pcmOf = (bytes: number): Buffer => {
	return Buffer.alloc(bytes, 0x5a);
};

describe("splitWavIntoChunks", () => {
	it.each([
		{
			name: "splits a 173.8 second recording into three chunks of 60 seconds and a last chunk of 53.8 seconds",
			pcmBytes: 5561400,
			expectedDataBytes: [CHUNK_DATA_BYTES, CHUNK_DATA_BYTES, 1721400],
		},
		{
			name: "keeps a recording of exactly 60 seconds in one chunk",
			pcmBytes: CHUNK_DATA_BYTES,
			expectedDataBytes: [CHUNK_DATA_BYTES],
		},
	])("$name", ({ pcmBytes, expectedDataBytes }) => {
		const pcm = pcmOf(pcmBytes);
		const chunks: Buffer[] = splitWavIntoChunks(wavOf(pcm));
		expect(chunks.map((chunk) => inspectWavChunk(chunk))).toEqual(
			expectedDataBytes.map((dataBytes) => ({ status: "valid", dataBytes })),
		);
		expect(
			Buffer.concat(chunks.map((chunk) => chunk.subarray(44))).equals(pcm),
		).toBe(true);
	});

	it.each([
		{ name: "a sample rate other than 16 kHz", format: { sampleRate: 8000 } },
		{ name: "two channels", format: { channels: 2 } },
		{ name: "8-bit samples", format: { bits: 8 } },
	])("rejects $name", ({ format }) => {
		expect(() => splitWavIntoChunks(wavOf(pcmOf(3200), format))).toThrow(
			/16 kHz mono 16-bit/,
		);
	});

	it("rejects an odd number of data bytes", () => {
		expect(() => splitWavIntoChunks(wavOf(pcmOf(3201)))).toThrow(
			/whole 16-bit samples/,
		);
	});
});
