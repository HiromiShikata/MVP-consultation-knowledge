import type { UploadViewModel } from "../../domain/uploadView";
import UploadView from "./UploadView";

const noop = () => undefined;

const base: UploadViewModel = {
	title: "顧客 担当A 相談のご相談",
	phase: "selected",
	fileName: "相談記録_0128.wav",
	fileSizeText: "1.2 GB",
	progressPercent: 0,
	progressText: "",
	errorMessage: null,
	consentHref: "/t/sample-kintai/consultations/c1/consent",
	detailHref: "/t/sample-kintai/consultations/c1",
	onSelectFile: noop,
	onCancel: noop,
	onSubmit: noop,
};

export default { component: UploadView, args: base };

export const Selected = { args: base };
export const Uploading = {
	args: {
		...base,
		phase: "uploading",
		progressPercent: 68,
		progressText: "41 / 60",
	},
};
export const Transcribing = {
	args: { ...base, phase: "transcribing", progressPercent: 100 },
};
export const Failed = {
	args: {
		...base,
		phase: "failed",
		errorMessage: "送信できませんでした（aiUnavailable）",
	},
};
export const Ready = {
	args: { ...base, phase: "ready", fileName: null, fileSizeText: null },
};
export const Forbidden = { args: { ...base, phase: "forbidden" } };
