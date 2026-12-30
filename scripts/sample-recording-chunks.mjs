// Splits a 16 kHz mono 16-bit WAV recording into the upload chunks the server accepts.
// Each chunk is a complete WAV file of at most one minute, as the recording chunk
// upload expects (see src/domain/usecase/consultationRecordingAudio.ts).

export const CHUNK_DATA_BYTES = 1920000;
const WAV_HEADER_BYTES = 44;
const PCM_BYTES_PER_SAMPLE = 2;

const fourCharacters = (bytes, offset) =>
	String.fromCharCode(...bytes.subarray(offset, offset + 4));

const pcmOf = (wav) => {
	if (
		wav.length < 12 ||
		fourCharacters(wav, 0) !== "RIFF" ||
		fourCharacters(wav, 8) !== "WAVE"
	)
		throw new Error("the sample recording is not a RIFF/WAVE file");
	let format = null;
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
			if (
				format === null ||
				format.formatTag !== 1 ||
				format.channels !== 1 ||
				format.sampleRate !== 16000 ||
				format.bits !== 16
			)
				throw new Error(
					"the sample recording must be 16 kHz mono 16-bit PCM WAV",
				);
			if (size % PCM_BYTES_PER_SAMPLE !== 0)
				throw new Error("the sample recording must hold whole 16-bit samples");
			return wav.subarray(body, body + size);
		}
		offset = body + size + (size % 2);
	}
	throw new Error("the sample recording has no data chunk");
};

const wavChunkOf = (pcm) => {
	const header = Buffer.alloc(WAV_HEADER_BYTES);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + pcm.length, 4);
	header.write("WAVE", 8);
	header.write("fmt ", 12);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(16000, 24);
	header.writeUInt32LE(32000, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(pcm.length, 40);
	return Buffer.concat([header, pcm]);
};

export const splitWavIntoChunks = (wav, chunkDataBytes = CHUNK_DATA_BYTES) => {
	const pcm = pcmOf(wav);
	const chunks = [];
	for (let start = 0; start < pcm.length; start += chunkDataBytes)
		chunks.push(wavChunkOf(pcm.subarray(start, start + chunkDataBytes)));
	return chunks;
};
