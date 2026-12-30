import {
	resampleLinear,
	SAMPLE_RATE,
	floatToPcm16,
} from "../../../consultation-recording/domain/recordingAudio";

export type DecodedRecording = { samples: Int16Array; durationMs: number };

export async function decodeRecordingFile(
	file: File,
): Promise<DecodedRecording> {
	const context = new AudioContext();
	try {
		const decoded = await context.decodeAudioData(await file.arrayBuffer());
		const mono = new Float32Array(decoded.length);
		for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
			const data = decoded.getChannelData(channel);
			for (let index = 0; index < data.length; index += 1)
				mono[index] =
					(mono[index] ?? 0) + (data[index] ?? 0) / decoded.numberOfChannels;
		}
		const resampled = resampleLinear(mono, decoded.sampleRate, SAMPLE_RATE);
		return {
			samples: floatToPcm16(resampled),
			durationMs: Math.floor((resampled.length * 1000) / SAMPLE_RATE),
		};
	} finally {
		await context.close();
	}
}
