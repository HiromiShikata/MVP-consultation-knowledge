export const RECORDING_SAMPLE_RATE = 16000;
export const RECORDING_BYTES_PER_SECOND = 32000;
export const RECORDING_CHUNK_MS = 60000;
export const WAV_HEADER_BYTES = 44;
export const WAV_DATA_MAX_BYTES = 1920000;
export const WAV_CHUNK_MAX_BYTES = WAV_HEADER_BYTES + WAV_DATA_MAX_BYTES;
export const MAX_CHUNK_SEQUENCE = 2000;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_SCREEN_CAPTURE_BYTES = 1048576;
export const MAX_SCREEN_CAPTURES_PER_RECORDING = 2000;
export const MAX_SCREEN_CAPTURE_TOTAL_BYTES = 1024 * 1024 * 1024;

export type WavInspection =
	{ status: "valid"; dataBytes: number } | { status: "invalid" };

const ascii = (bytes: Uint8Array, offset: number, length: number) =>
	String.fromCharCode(...bytes.subarray(offset, offset + length));

const uint16 = (view: DataView, offset: number) => view.getUint16(offset, true);
const uint32 = (view: DataView, offset: number) => view.getUint32(offset, true);

export function inspectWavChunk(bytes: Uint8Array): WavInspection {
	const invalid: WavInspection = { status: "invalid" };
	if (bytes.byteLength < WAV_HEADER_BYTES) return invalid;
	if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WAVE")
		return invalid;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let offset = 12;
	let formatValid = false;
	while (offset + 8 <= bytes.byteLength) {
		const id = ascii(bytes, offset, 4);
		const size = uint32(view, offset + 4);
		const body = offset + 8;
		if (id === "fmt ") {
			if (size < 16 || body + 16 > bytes.byteLength) return invalid;
			formatValid =
				uint16(view, body) === 1 &&
				uint16(view, body + 2) === 1 &&
				uint32(view, body + 4) === RECORDING_SAMPLE_RATE &&
				uint16(view, body + 14) === 16;
			if (!formatValid) return invalid;
		} else if (id === "data") {
			if (!formatValid) return invalid;
			const remaining = bytes.byteLength - body;
			if (size !== remaining) return invalid;
			if (size > WAV_DATA_MAX_BYTES) return invalid;
			return { status: "valid", dataBytes: size };
		}
		offset = body + size + (size % 2);
	}
	return invalid;
}

export function recordingDurationMs(
	chunkCount: number,
	lastChunkByteSize: number,
): number {
	const lastDataBytes = lastChunkByteSize - WAV_HEADER_BYTES;
	return (
		(chunkCount - 1) * RECORDING_CHUNK_MS +
		Math.floor(lastDataBytes / (RECORDING_BYTES_PER_SECOND / 1000))
	);
}

export function chunkStartMs(sequence: number): number {
	return (sequence - 1) * RECORDING_CHUNK_MS;
}
