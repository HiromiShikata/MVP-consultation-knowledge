export const SAMPLE_RATE = 16000;
export const CHUNK_SAMPLES = SAMPLE_RATE * 60;
const WAV_HEADER_BYTES = 44;

export function floatToPcm16(samples: Float32Array): Int16Array {
	const out = new Int16Array(samples.length);
	for (let index = 0; index < samples.length; index += 1) {
		const clamped = Math.max(-1, Math.min(1, samples[index] ?? 0));
		out[index] =
			clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
	}
	return out;
}

export function resampleLinear(
	input: Float32Array,
	fromRate: number,
	toRate: number = SAMPLE_RATE,
): Float32Array {
	if (fromRate === toRate) return input;
	const length = Math.floor((input.length * toRate) / fromRate);
	const out = new Float32Array(length);
	const ratio = fromRate / toRate;
	for (let index = 0; index < length; index += 1) {
		const position = index * ratio;
		const base = Math.floor(position);
		const next = Math.min(base + 1, input.length - 1);
		const fraction = position - base;
		out[index] =
			(input[base] ?? 0) * (1 - fraction) + (input[next] ?? 0) * fraction;
	}
	return out;
}

export function encodeWav16kMono(samples: Int16Array): Uint8Array {
	const dataBytes = samples.length * 2;
	const out = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
	const view = new DataView(out.buffer);
	const writeText = (offset: number, text: string) => {
		for (let index = 0; index < text.length; index += 1)
			view.setUint8(offset + index, text.charCodeAt(index));
	};
	writeText(0, "RIFF");
	view.setUint32(4, 36 + dataBytes, true);
	writeText(8, "WAVE");
	writeText(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, SAMPLE_RATE, true);
	view.setUint32(28, SAMPLE_RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeText(36, "data");
	view.setUint32(40, dataBytes, true);
	for (let index = 0; index < samples.length; index += 1)
		view.setInt16(WAV_HEADER_BYTES + index * 2, samples[index] ?? 0, true);
	return out;
}

export function sampleCountToMs(samples: number): number {
	return Math.floor((samples * 1000) / SAMPLE_RATE);
}

export function formatElapsed(milliseconds: number): string {
	const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return [hours, minutes, seconds]
		.map((value) => String(value).padStart(2, "0"))
		.join(":");
}

export function splitPcmChunks(
	samples: Int16Array,
	chunkSamples: number = CHUNK_SAMPLES,
): Int16Array[] {
	const chunks: Int16Array[] = [];
	for (let start = 0; start < samples.length; start += chunkSamples)
		chunks.push(
			samples.subarray(start, Math.min(start + chunkSamples, samples.length)),
		);
	return chunks;
}
