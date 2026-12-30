/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveRecorder } from "./liveRecorder";

describe("LiveRecorder.start", () => {
	afterEach(() => vi.restoreAllMocks());
	it("fails when screen video playback fails and releases already opened tracks", async () => {
		const microphoneTrack = { stop: vi.fn() };
		const screenTrack = { stop: vi.fn(), addEventListener: vi.fn() };
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				getUserMedia: vi.fn().mockResolvedValue({
					getAudioTracks: () => [microphoneTrack],
					getTracks: () => [microphoneTrack],
				}),
				getDisplayMedia: vi.fn().mockResolvedValue({
					getVideoTracks: () => [screenTrack],
					getTracks: () => [screenTrack],
				}),
			},
		});
		vi.spyOn(document, "createElement").mockImplementation(
			(tagName: string) => {
				if (tagName === "video")
					return {
						muted: false,
						srcObject: null,
						play: () => Promise.reject(new Error("play failed")),
					} as unknown as HTMLVideoElement;
				return document.createElementNS(
					"http://www.w3.org/1999/xhtml",
					tagName,
				) as HTMLElement;
			},
		);
		class MockAudioContext {
			audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) };
			createMediaStreamSource = () => ({ connect: vi.fn() });
			createGain = () => {
				const gain = { gain: { value: 1 }, connect: vi.fn() };
				gain.connect.mockReturnValue(gain);
				return gain;
			};
			destination = {};
			close = vi.fn().mockResolvedValue(undefined);
		}
		vi.stubGlobal("AudioContext", MockAudioContext);
		vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:worklet");
		vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
		vi.stubGlobal(
			"AudioWorkletNode",
			class {
				port = { onmessage: null };
				connect() {
					return this;
				}
			},
		);
		const recorder = new LiveRecorder({
			onAudioChunk: vi.fn(),
			onScreenCapture: vi.fn(),
			onEnded: vi.fn(),
		});
		await expect(recorder.start()).rejects.toThrow("play failed");
		expect(microphoneTrack.stop).toHaveBeenCalledOnce();
		expect(screenTrack.stop).toHaveBeenCalledOnce();
	});
});
