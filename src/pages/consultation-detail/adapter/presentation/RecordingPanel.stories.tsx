import type { Meta, StoryObj } from "@storybook/react-vite";
import RecordingPanel from "./RecordingPanel";

const meta: Meta<typeof RecordingPanel> = {
	title: "ConsultationDetail/RecordingPanel",
	component: RecordingPanel,
	args: {
		audioSrcs: [
			"/api/consultations/c1/recordings/r1/audio/1",
			"/api/consultations/c1/recordings/r1/audio/2",
		],
		captionTextOf: () => "WEBVTT",
		seekSeconds: 18,
		screenSrc: "/api/consultations/c1/recordings/r1/screen-captures/1",
	},
};

export default meta;

export const Default: StoryObj<typeof RecordingPanel> = {};
export const WithoutScreen: StoryObj<typeof RecordingPanel> = {
	args: { screenSrc: null },
};
