import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
const { navigate, transcription } = vi.hoisted(() => ({
	navigate: vi.fn(),
	transcription: vi.fn(),
}));
vi.mock("../../../../adapter/presentation/navigateInApp", () => ({
	navigateInApp: navigate,
}));
vi.mock("../../../../ui/api/consultationRecordingApi", () => ({
	fetchConsultation: async () => ({
		title: "相談",
		status: "registered",
		participants: [{ consent: { decision: "granted" } }],
		capabilities: { canRecord: true },
	}),
	startRecordingRequest: vi.fn(),
	sendAudioChunkRequest: vi.fn(),
	finishRecordingRequest: vi.fn(),
	runTranscriptionStepsRequest: transcription,
}));
vi.mock("./decodeRecordingFile", () => ({
	decodeRecordingFile: async () => ({
		samples: new Int16Array([1]),
		durationMs: 1,
	}),
}));
import { useUploadRecording } from "./useUploadRecording";

describe("useUploadRecording transcription limit", () => {
	it("fails instead of completing or navigating when transcription never finishes", async () => {
		transcription.mockResolvedValue({ status: "transcribing" });
		const { result } = renderHook(() => useUploadRecording("c-1"));
		await waitFor(() => expect(result.current.phase).toBe("ready"));
		await act(async () => {
			result.current.onSelectFile(
				new File([new Uint8Array([1])], "recording.wav"),
			);
		});
		await waitFor(() => expect(result.current.phase).toBe("selected"));
		await act(async () => {
			result.current.onSubmit();
		});
		await waitFor(() => expect(result.current.phase).toBe("failed"));
		expect(result.current.phase).not.toBe("done");
		expect(navigate).not.toHaveBeenCalled();
		expect(result.current.errorMessage).toBeTruthy();
	});
});
