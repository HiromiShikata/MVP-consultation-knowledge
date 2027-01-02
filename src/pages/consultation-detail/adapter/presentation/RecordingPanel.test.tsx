import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecordingPanel from "./RecordingPanel";

const audioSrcs = [
	"/api/consultations/c1/recordings/r1/audio/1",
	"/api/consultations/c1/recordings/r1/audio/2",
];

describe("RecordingPanel", () => {
	it("loads the metadata of the audio before play and draws no native controls", () => {
		const { container } = render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		const audio = container.querySelector("audio");
		expect(audio?.getAttribute("preload")).toBe("metadata");
		expect(audio?.hasAttribute("controls")).toBe(false);
		expect(audio?.getAttribute("src")).toBe(audioSrcs[0]);
	});

	it("reports playback position as audio advances and across chunks", () => {
		const onPositionChange = vi.fn();
		const { container } = render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
				onPositionChange={onPositionChange}
			/>,
		);
		const audio = container.querySelector("audio");
		if (!audio) throw new Error("audio missing");
		audio.currentTime = 31;
		fireEvent.timeUpdate(audio);
		expect(onPositionChange).toHaveBeenLastCalledWith(31);
		fireEvent.ended(audio);
		audio.currentTime = 2;
		fireEvent.timeUpdate(audio);
		expect(onPositionChange).toHaveBeenLastCalledWith(62);
	});

	it("offers one play button and one position slider for the whole recording", () => {
		render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		expect(screen.getByRole("button", { name: "再生" })).toBeTruthy();
		const slider = screen.getByRole("slider", { name: "録音全体の位置" });
		expect(slider.getAttribute("min")).toBe("0");
	});

	it("toggles the button label between play and pause", () => {
		render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "再生" }));
		expect(screen.getByRole("button", { name: "停止" })).toBeTruthy();
	});
});

class FakeAudio {
	static created: FakeAudio[] = [];
	preload = "";
	src = "";
	duration = Number.NaN;
	onloadedmetadata: (() => void) | null = null;
	onerror: (() => void) | null = null;
	constructor() {
		FakeAudio.created.push(this);
	}
}

describe("RecordingPanel when the audio cannot be read", () => {
	beforeEach(() => {
		FakeAudio.created = [];
		vi.stubGlobal("Audio", FakeAudio);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("shows a loading label for the length until every chunk's metadata has loaded", () => {
		render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		expect(screen.getByText("長さを読み込み中")).toBeTruthy();
		expect(screen.queryByText("--:--")).toBeNull();
	});

	it("tells the reviewer when a length probe fails and offers a retry", () => {
		render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		const probe = FakeAudio.created[0];
		act(() => probe.onerror?.());
		expect(screen.getByText("音声を読み込めませんでした")).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "もう一度読み込む" }),
		).toBeTruthy();
		expect(screen.queryByText("長さを読み込み中")).toBeNull();
	});

	it("tells the reviewer when the playing audio element fails", () => {
		const { container } = render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		const audio = container.querySelector("audio");
		if (audio === null) throw new Error("audio element is missing");
		fireEvent.error(audio);
		expect(screen.getByText("音声を読み込めませんでした")).toBeTruthy();
	});

	it("loads the audio again when the retry button is pressed", () => {
		render(
			<RecordingPanel
				audioSrcs={audioSrcs}
				captionTextOf={() => "WEBVTT"}
				seekSeconds={null}
				screenSrc={null}
			/>,
		);
		const createdBefore = FakeAudio.created.length;
		act(() => FakeAudio.created[0].onerror?.());
		fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
		expect(screen.queryByText("音声を読み込めませんでした")).toBeNull();
		expect(FakeAudio.created.length).toBeGreaterThan(createdBefore);
		expect(screen.getByText("長さを読み込み中")).toBeTruthy();
	});
});
