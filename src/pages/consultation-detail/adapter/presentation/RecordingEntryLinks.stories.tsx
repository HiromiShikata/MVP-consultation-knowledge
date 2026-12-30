import type { Meta, StoryObj } from "@storybook/react-vite";
import RecordingEntryLinks from "./RecordingEntryLinks";

const meta: Meta<typeof RecordingEntryLinks> = {
	title: "ConsultationDetail/RecordingEntryLinks",
	component: RecordingEntryLinks,
	args: {
		entry: {
			kind: "record",
			recordHref: "/t/sample-kintai/consultations/c1/recording",
			uploadHref: "/t/sample-kintai/consultations/c1/recording/upload",
		},
	},
};

export default meta;

export const StartAndUpload: StoryObj<typeof RecordingEntryLinks> = {};
export const ConsentFirst: StoryObj<typeof RecordingEntryLinks> = {
	args: {
		entry: {
			kind: "consent",
			consentHref: "/t/sample-kintai/consultations/c1/consent",
		},
	},
};
export const None: StoryObj<typeof RecordingEntryLinks> = {
	args: { entry: null },
};
