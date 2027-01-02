import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueuedItem } from "../../domain/sendQueue";
import { useConsultationRecording } from "./useConsultationRecording";

const recorder = vi.hoisted(() => ({
	handlers: null as {
		onScreenCapture: (
			sequence: number,
			offsetMs: number,
			jpeg: Uint8Array,
			previewUrl: string,
		) => void;
	} | null,
	start: null as (() => void) | null,
}));

const shared = vi.hoisted(() => ({
	outbox: new Map<string, Map<string, QueuedItem>>(),
	calls: [] as string[],
	failAudioSequence: null as number | null,
}));

vi.mock("./liveRecorder", () => ({
	LiveRecorder: class {
		constructor(handlers: typeof recorder.handlers) {
			recorder.handlers = handlers;
		}
		start() {
			return new Promise<void>((resolve) => {
				recorder.start = resolve;
			});
		}
		stop() {}
		finish() {}
		elapsedMs() {
			return 0;
		}
		pause() {}
		resume() {}
	},
}));

vi.mock("./recordingOutbox", () => ({
	createRecordingOutbox: (recordingId: string) => {
		const rows = () => {
			let map = shared.outbox.get(recordingId);
			if (!map) {
				map = new Map();
				shared.outbox.set(recordingId, map);
			}
			return map;
		};
		return {
			put: async (item: QueuedItem) => {
				rows().set(item.key, item);
			},
			list: async () => [...rows().values()],
			remove: async (key: string) => {
				rows().delete(key);
			},
			count: async () => rows().size,
		};
	},
}));

vi.mock("../../../../adapter/presentation/navigateInApp", () => ({
	navigateInApp: vi.fn(),
}));

vi.mock("../../../../ui/api/consultationRecordingApi", () => ({
	fetchConsultation: async () => ({
		id: "c-1",
		title: "相談",
		status: "recording",
		failureCode: null,
		participants: [
			{
				id: "p-1",
				displayName: "同席者",
				position: 1,
				consent: { decision: "granted" },
			},
		],
		recording: {
			id: "rec-1",
			source: "live",
			status: "recording",
			startedAt: "2026-01-01T00:00:00.000Z",
			endedAt: null,
			durationMs: null,
		},
		plannedMicrophone: "builtin",
		plannedCaptureSource: "window",
		capabilities: { canRecord: true, canReview: true },
	}),
	fetchPassages: async () => ({
		items: [],
		total: 0,
		limit: 100,
		offset: 0,
	}),
	finishRecordingRequest: async (
		consultationId: string,
		recordingId: string,
	) => {
		shared.calls.push(`finish:${consultationId}:${recordingId}`);
		return { status: "saved", chunkCount: 2, durationMs: 1000 };
	},
	runTranscriptionStepsRequest: async () => {
		shared.calls.push("transcription");
		return { status: "done" };
	},
	sendAudioChunkRequest: async (
		_consultationId: string,
		recordingId: string,
		sequence: number,
	) => {
		if (sequence === shared.failAudioSequence) {
			shared.calls.push(`audio-failed:${recordingId}:${sequence}`);
			throw new Error("network down");
		}
		shared.calls.push(`audio:${recordingId}:${sequence}`);
	},
	sendScreenCaptureRequest: async (
		_consultationId: string,
		recordingId: string,
		sequence: number,
	) => {
		shared.calls.push(`screen:${recordingId}:${sequence}`);
	},
	startRecordingRequest: async () => undefined,
}));

const audioItem = (sequence: number): QueuedItem => ({
	key: `audio:${sequence}`,
	kind: "audio",
	sequence,
	offsetMs: 0,
	bytes: new Uint8Array([sequence]),
});

describe("useConsultationRecording after a reload with unsent chunks", () => {
	beforeEach(() => {
		shared.outbox.clear();
		shared.calls.length = 0;
		shared.failAudioSequence = null;
		shared.outbox.set(
			"rec-1",
			new Map([
				["audio:1", audioItem(1)],
				["audio:2", audioItem(2)],
			]),
		);
	});

	it("sends the unsent chunks of the recording before asking the server to finish it", async () => {
		const { result } = renderHook(() => useConsultationRecording("c-1"));
		await waitFor(() => expect(result.current.phase).toBe("interrupted"));
		await act(async () => {
			result.current.onFinish();
		});
		await waitFor(() => expect(result.current.phase).toBe("finished"));
		expect(shared.calls.filter((call) => call.startsWith("audio:"))).toEqual([
			"audio:rec-1:1",
			"audio:rec-1:2",
		]);
		expect(shared.calls).toContain("finish:c-1:rec-1");
		expect(shared.calls.indexOf("finish:c-1:rec-1")).toBeGreaterThan(
			shared.calls.indexOf("audio:rec-1:2"),
		);
		expect(shared.outbox.get("rec-1")?.size).toBe(0);
	});

	it("does not ask the server to finish while a chunk is unsent, and retries from the failed screen", async () => {
		shared.failAudioSequence = 2;
		const { result } = renderHook(() => useConsultationRecording("c-1"));
		await waitFor(() => expect(result.current.phase).toBe("interrupted"));
		await act(async () => {
			result.current.onFinish();
		});
		await waitFor(() => expect(result.current.phase).toBe("failed"));
		expect(result.current.failedCount).toBe(1);
		expect(result.current.pendingCount).toBe(1);
		expect(shared.calls.some((call) => call.startsWith("finish:"))).toBe(false);

		shared.failAudioSequence = null;
		await act(async () => {
			result.current.onRetry();
		});
		await waitFor(() => expect(result.current.phase).toBe("finished"));
		expect(shared.calls).toContain("finish:c-1:rec-1");
		expect(shared.outbox.get("rec-1")?.size).toBe(0);
	});
	it("retains a screen capture produced while start recording is pending", async () => {
		const { result } = renderHook(() => useConsultationRecording("c-1"));
		await waitFor(() => expect(result.current.phase).toBe("interrupted"));
		await act(async () => {
			result.current.onStart();
		});
		await waitFor(() => expect(recorder.handlers).not.toBeNull());
		recorder.handlers?.onScreenCapture(1, 100, new Uint8Array([9]), "preview");
		await act(async () => {
			recorder.start?.();
		});
		await waitFor(() => expect(result.current.phase).toBe("recording"));
		await act(async () => {
			result.current.onFinish();
		});
		await waitFor(() => expect(result.current.phase).toBe("finished"));
		expect(shared.calls.some((call) => call.startsWith("screen:"))).toBe(true);
	});
});
