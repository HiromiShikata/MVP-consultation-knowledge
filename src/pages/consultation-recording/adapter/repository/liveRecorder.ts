import {
	CHUNK_SAMPLES,
	encodeWav16kMono,
	floatToPcm16,
	sampleCountToMs,
	SAMPLE_RATE,
} from "../../domain/recordingAudio";
import { decideScreenCapture } from "../../domain/screenCaptureTrigger";

const WORKLET_SOURCE = `
class PcmCapture extends AudioWorkletProcessor {
	process(inputs) {
		const channel = inputs[0] && inputs[0][0];
		if (channel) this.port.postMessage(channel.slice(0));
		return true;
	}
}
registerProcessor("pcm-capture", PcmCapture);
`;

const PREVIEW_WIDTH = 160;
const PREVIEW_HEIGHT = 90;
const CAPTURE_MAX_WIDTH = 1280;
const CAPTURE_QUALITY = 0.7;
const SCREEN_POLL_MS = 1000;

export type LiveRecorderHandlers = {
	onAudioChunk(sequence: number, wav: Uint8Array): void;
	onScreenCapture(
		sequence: number,
		offsetMs: number,
		jpeg: Uint8Array,
		previewUrl: string,
	): void;
	onEnded(): void;
};

export class LiveRecorder {
	private context: AudioContext | null = null;
	private microphone: MediaStream | null = null;
	private screen: MediaStream | null = null;
	private video: HTMLVideoElement | null = null;
	private timer: ReturnType<typeof setInterval> | null = null;
	private pending: Float32Array[] = [];
	private pendingSamples = 0;
	private capturedSamples = 0;
	private nextAudioSequence = 1;
	private nextScreenSequence = 1;
	private paused = false;
	private previousFrame: Uint8Array | null = null;
	private lastCaptureMs: number | null = null;

	constructor(private readonly handlers: LiveRecorderHandlers) {}

	async start(): Promise<void> {
		this.microphone = await navigator.mediaDevices.getUserMedia({
			audio: { channelCount: 1 },
		});
		if (this.microphone.getAudioTracks().length === 0)
			throw new Error("microphoneNotFound");
		this.screen = await navigator.mediaDevices.getDisplayMedia({
			video: true,
			audio: false,
		});
		for (const track of this.screen.getVideoTracks())
			track.addEventListener("ended", () => this.handlers.onEnded());

		const context = new AudioContext({ sampleRate: SAMPLE_RATE });
		this.context = context;
		const moduleUrl = URL.createObjectURL(
			new Blob([WORKLET_SOURCE], { type: "text/javascript" }),
		);
		await context.audioWorklet.addModule(moduleUrl);
		URL.revokeObjectURL(moduleUrl);
		const node = new AudioWorkletNode(context, "pcm-capture");
		node.port.onmessage = (event: MessageEvent<Float32Array>) =>
			this.receive(event.data);
		context.createMediaStreamSource(this.microphone).connect(node);
		const silentOutput = context.createGain();
		silentOutput.gain.value = 0;
		node.connect(silentOutput).connect(context.destination);

		this.video = document.createElement("video");
		this.video.muted = true;
		this.video.srcObject = this.screen;
		try {
			await this.video.play();
		} catch (error) {
			this.stop();
			throw error;
		}
		this.timer = setInterval(() => this.captureScreenIfDue(), SCREEN_POLL_MS);
	}

	pause(): void {
		this.paused = true;
	}

	resume(): void {
		this.paused = false;
	}

	elapsedMs(): number {
		return sampleCountToMs(this.capturedSamples);
	}

	private receive(samples: Float32Array): void {
		if (this.paused) return;
		this.pending.push(samples);
		this.pendingSamples += samples.length;
		this.capturedSamples += samples.length;
		while (this.pendingSamples >= CHUNK_SAMPLES) this.emit(CHUNK_SAMPLES);
	}

	private emit(count: number): void {
		const merged = new Float32Array(count);
		let filled = 0;
		while (filled < count && this.pending.length > 0) {
			const head = this.pending[0] ?? new Float32Array(0);
			const take = Math.min(head.length, count - filled);
			merged.set(head.subarray(0, take), filled);
			filled += take;
			if (take === head.length) this.pending.shift();
			else this.pending[0] = head.subarray(take);
		}
		this.pendingSamples -= count;
		const sequence = this.nextAudioSequence;
		this.nextAudioSequence += 1;
		this.handlers.onAudioChunk(
			sequence,
			encodeWav16kMono(floatToPcm16(merged)),
		);
	}

	finish(): void {
		if (this.pendingSamples > 0) this.emit(this.pendingSamples);
		this.stop();
	}

	stop(): void {
		if (this.timer !== null) clearInterval(this.timer);
		this.timer = null;
		this.context?.close().catch(() => undefined);
		this.context = null;
		for (const track of this.microphone?.getTracks() ?? []) track.stop();
		for (const track of this.screen?.getTracks() ?? []) track.stop();
		this.video = null;
	}

	private captureScreenIfDue(): void {
		if (this.paused || this.video === null || this.video.videoWidth === 0)
			return;
		const preview = document.createElement("canvas");
		preview.width = PREVIEW_WIDTH;
		preview.height = PREVIEW_HEIGHT;
		const previewContext = preview.getContext("2d");
		if (!previewContext) return;
		previewContext.drawImage(this.video, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
		const pixels = previewContext.getImageData(
			0,
			0,
			PREVIEW_WIDTH,
			PREVIEW_HEIGHT,
		).data;
		const gray = new Uint8Array(PREVIEW_WIDTH * PREVIEW_HEIGHT);
		for (let index = 0; index < gray.length; index += 1)
			gray[index] = pixels[index * 4] ?? 0;
		const elapsed = this.elapsedMs();
		const msSince =
			this.lastCaptureMs === null ? null : elapsed - this.lastCaptureMs;
		const previous = this.previousFrame;
		this.previousFrame = gray;
		const decision = decideScreenCapture({
			previous,
			next: gray,
			msSinceLastCapture: msSince,
		});
		if (!decision.capture) return;
		this.lastCaptureMs = elapsed;
		const scale = Math.min(1, CAPTURE_MAX_WIDTH / this.video.videoWidth);
		const full = document.createElement("canvas");
		full.width = Math.round(this.video.videoWidth * scale);
		full.height = Math.round(this.video.videoHeight * scale);
		full.getContext("2d")?.drawImage(this.video, 0, 0, full.width, full.height);
		full.toBlob(
			async (blob) => {
				if (!blob) return;
				const jpeg = new Uint8Array(await blob.arrayBuffer());
				const sequence = this.nextScreenSequence;
				this.nextScreenSequence += 1;
				this.handlers.onScreenCapture(
					sequence,
					elapsed,
					jpeg,
					URL.createObjectURL(blob),
				);
			},
			"image/jpeg",
			CAPTURE_QUALITY,
		);
	}
}
