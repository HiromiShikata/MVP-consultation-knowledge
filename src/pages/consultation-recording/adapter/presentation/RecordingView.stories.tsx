import type { RecordingViewModel } from "../../domain/recordingView";
import RecordingView from "./RecordingView";

const noop = () => undefined;

const base: RecordingViewModel = {
	title: "顧客 担当A 相談のご相談",
	participants: ["顧客 担当A", "顧客 担当B"],
	phase: "recording",
	elapsedText: "00:24:18",
	pendingCount: 2,
	failedCount: 0,
	previewUrl: null,
	passages: [
		{
			id: "p1",
			timeLabel: "23:02",
			speakerName: "青木",
			text: "勤怠設定は白を基調にした案をご用意しました。",
		},
		{
			id: "p2",
			timeLabel: "23:15",
			speakerName: "担当A",
			text: "この花の色は少し変えられますか。",
		},
	],
	errorMessage: null,
	consentHref: "/t/sample-kintai/consultations/c1/consent",
	detailHref: "/t/sample-kintai/consultations/c1",
	onStart: noop,
	onPause: noop,
	onResume: noop,
	onFinish: noop,
	onRetry: noop,
};

export default { component: RecordingView, args: base };

export const Recording = { args: base };
export const Paused = { args: { ...base, phase: "paused" } };
export const ReadyToStart = { args: { ...base, phase: "ready", passages: [] } };
export const ConsentMissing = { args: { ...base, phase: "consentMissing" } };
export const Loading = {
	args: {
		...base,
		phase: "loading",
		title: "",
		participants: [],
		passages: [],
	},
};
export const SendFailed = {
	args: { ...base, failedCount: 3, errorMessage: "送信できていません" },
};
export const Forbidden = { args: { ...base, phase: "forbidden" } };
