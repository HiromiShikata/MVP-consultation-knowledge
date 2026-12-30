import { describe, expect, it } from "vitest";
import {
	chunkStartMs,
	inspectWavChunk,
	recordingDurationMs,
} from "./consultationRecordingAudio";

type WavOptions = {
	riff?: string;
	wave?: string;
	formatCode?: number;
	channels?: number;
	sampleRate?: number;
	bits?: number;
	dataSize?: number;
	dataBytes?: number;
	dataFirst?: boolean;
	omitData?: boolean;
};

function makeWav(options: WavOptions = {}): Uint8Array {
	const dataBytes = options.dataBytes ?? 320;
	const declared = options.dataSize ?? dataBytes;
	const fmt = new DataView(new ArrayBuffer(24));
	fmt.setUint8(0, 0x66);
	fmt.setUint8(1, 0x6d);
	fmt.setUint8(2, 0x74);
	fmt.setUint8(3, 0x20);
	fmt.setUint32(4, 16, true);
	fmt.setUint16(8, options.formatCode ?? 1, true);
	fmt.setUint16(10, options.channels ?? 1, true);
	fmt.setUint32(12, options.sampleRate ?? 16000, true);
	fmt.setUint32(16, 32000, true);
	fmt.setUint16(20, 2, true);
	fmt.setUint16(22, options.bits ?? 16, true);
	const dataHeader = new DataView(new ArrayBuffer(8));
	dataHeader.setUint8(0, 0x64);
	dataHeader.setUint8(1, 0x61);
	dataHeader.setUint8(2, 0x74);
	dataHeader.setUint8(3, 0x61);
	dataHeader.setUint32(4, declared, true);
	const head = new Uint8Array(12);
	head.set(new TextEncoder().encode(options.riff ?? "RIFF"), 0);
	head.set(new TextEncoder().encode(options.wave ?? "WAVE"), 8);
	const parts = options.omitData
		? [head, new Uint8Array(fmt.buffer)]
		: options.dataFirst
			? [
					head,
					new Uint8Array(dataHeader.buffer),
					new Uint8Array(dataBytes),
					new Uint8Array(fmt.buffer),
				]
			: [
					head,
					new Uint8Array(fmt.buffer),
					new Uint8Array(dataHeader.buffer),
					new Uint8Array(dataBytes),
				];
	const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
	const out = new Uint8Array(total);
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.byteLength;
	}
	return out;
}

describe("inspectWavChunk", () => {
	it.each([
		{
			name: "a 16 kHz mono 16-bit WAV",
			bytes: () => makeWav(),
			status: "valid",
		},
		{
			name: "a too short buffer",
			bytes: () => new Uint8Array(20),
			status: "invalid",
		},
		{
			name: "a non RIFF header",
			bytes: () => makeWav({ riff: "RIFX" }),
			status: "invalid",
		},
		{
			name: "a non WAVE form",
			bytes: () => makeWav({ wave: "AVI " }),
			status: "invalid",
		},
		{
			name: "a non PCM format code",
			bytes: () => makeWav({ formatCode: 3 }),
			status: "invalid",
		},
		{
			name: "stereo",
			bytes: () => makeWav({ channels: 2 }),
			status: "invalid",
		},
		{
			name: "8 kHz",
			bytes: () => makeWav({ sampleRate: 8000 }),
			status: "invalid",
		},
		{ name: "8-bit", bytes: () => makeWav({ bits: 8 }), status: "invalid" },
		{
			name: "declared data size longer than the body",
			bytes: () => makeWav({ dataSize: 400 }),
			status: "invalid",
		},
		{
			name: "declared data size shorter than the body",
			bytes: () => makeWav({ dataSize: 100 }),
			status: "invalid",
		},
		{
			name: "data larger than one chunk allows",
			bytes: () => makeWav({ dataBytes: 1920002 }),
			status: "invalid",
		},
		{
			name: "data before the format chunk",
			bytes: () => makeWav({ dataFirst: true }),
			status: "invalid",
		},
		{
			name: "no data chunk",
			bytes: () => makeWav({ omitData: true }),
			status: "invalid",
		},
	])("reports $name as $status", ({ bytes, status }) => {
		const result = inspectWavChunk(bytes());
		expect(result.status).toBe(status);
	});

	it("returns the data byte count for a valid chunk", () => {
		expect(inspectWavChunk(makeWav({ dataBytes: 1920000 }))).toEqual({
			status: "valid",
			dataBytes: 1920000,
		});
	});
});

describe("recordingDurationMs", () => {
	it.each([
		{ chunkCount: 1, lastChunkByteSize: 44 + 32000, expected: 1000 },
		{ chunkCount: 3, lastChunkByteSize: 44 + 1600, expected: 120050 },
		{ chunkCount: 2, lastChunkByteSize: 1920044, expected: 120000 },
		{ chunkCount: 2, lastChunkByteSize: 44 + 31, expected: 60000 },
	])(
		"counts $chunkCount chunks with the last chunk at $lastChunkByteSize bytes",
		({ chunkCount, lastChunkByteSize, expected }) => {
			expect(recordingDurationMs(chunkCount, lastChunkByteSize)).toBe(expected);
		},
	);
});

describe("chunkStartMs", () => {
	it.each([
		{ sequence: 1, expected: 0 },
		{ sequence: 2, expected: 60000 },
		{ sequence: 3, expected: 120000 },
	])("starts sequence $sequence at $expected ms", ({ sequence, expected }) => {
		expect(chunkStartMs(sequence)).toBe(expected);
	});
});
