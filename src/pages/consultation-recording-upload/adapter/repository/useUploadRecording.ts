import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../../adapter/repository/http/apiRequest";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import {
	fetchConsultation,
	finishRecordingRequest,
	runTranscriptionStepsRequest,
	sendAudioChunkRequest,
	startRecordingRequest,
} from "../../../../ui/api/consultationRecordingApi";
import {
	encodeWav16kMono,
	splitPcmChunks,
} from "../../../consultation-recording/domain/recordingAudio";
import {
	consultationPath,
	tenantSlugFromPath,
} from "../../../consultation-recording/domain/recordingView";
import { checkUploadFile } from "../../domain/uploadFile";
import {
	formatFileSize,
	uploadRejectionMessage,
	type UploadPhase,
	type UploadViewModel,
} from "../../domain/uploadView";
import {
	decodeRecordingFile,
	type DecodedRecording,
} from "./decodeRecordingFile";

const SEND_ATTEMPTS = 3;
const TRANSCRIPTION_POLL_LIMIT = 200;

const messageOf = (error: unknown) =>
	error instanceof ApiError
		? `送信できませんでした（${error.code ?? error.status}）`
		: error instanceof Error
			? error.message
			: "処理できませんでした";

export function useUploadRecording(consultationId: string): UploadViewModel {
	const tenantSlug = tenantSlugFromPath(location.pathname);
	const [phase, setPhase] = useState<UploadPhase>("loading");
	const [title, setTitle] = useState("");
	const [consentOk, setConsentOk] = useState(false);
	const [fileName, setFileName] = useState<string | null>(null);
	const [fileSize, setFileSize] = useState<number | null>(null);
	const [decoded, setDecoded] = useState<DecodedRecording | null>(null);
	const [progress, setProgress] = useState({ sent: 0, total: 0 });
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const recordingIdRef = useRef<string | null>(null);
	const cancelRef = useRef(false);

	useEffect(() => {
		let active = true;
		fetchConsultation(consultationId)
			.then((detail) => {
				if (!active) return;
				setTitle(detail.title);
				const granted =
					detail.participants.length > 0 &&
					detail.participants.every(
						(participant) => participant.consent.decision === "granted",
					);
				setConsentOk(granted);
				if (detail.capabilities.canRecord === false) setPhase("forbidden");
				else if (detail.status !== "registered") setPhase("notRecording");
				else setPhase(granted ? "ready" : "consentMissing");
			})
			.catch((error: unknown) => {
				if (!active) return;
				if (error instanceof ApiError && error.status === 403)
					setPhase("forbidden");
				else if (error instanceof ApiError && error.status === 404)
					setPhase("notFound");
				else setErrorMessage(messageOf(error));
			});
		return () => {
			active = false;
		};
	}, [consultationId]);

	const onSelectFile = useCallback(async (file: File) => {
		setErrorMessage(null);
		const check = checkUploadFile(file.name, file.size);
		if (check.status === "rejected") {
			setErrorMessage(uploadRejectionMessage(check.reason));
			return;
		}
		try {
			const result = await decodeRecordingFile(file);
			if (result.samples.length === 0) {
				setErrorMessage(uploadRejectionMessage("empty"));
				return;
			}
			setDecoded(result);
			setFileName(file.name);
			setFileSize(file.size);
			setPhase("selected");
		} catch {
			setErrorMessage(
				"この音声は取り出せませんでした（この形相談には対応していません）",
			);
		}
	}, []);

	const onCancel = useCallback(() => {
		if (phase === "uploading") {
			cancelRef.current = true;
			return;
		}
		setDecoded(null);
		setFileName(null);
		setFileSize(null);
		setErrorMessage(null);
		setPhase(consentOk ? "ready" : "consentMissing");
	}, [phase, consentOk]);

	const onSubmit = useCallback(async () => {
		if (!decoded) return;
		cancelRef.current = false;
		setErrorMessage(null);
		try {
			if (recordingIdRef.current === null) {
				recordingIdRef.current = crypto.randomUUID();
				await startRecordingRequest(consultationId, recordingIdRef.current, {
					source: "upload",
				});
			}
			const recordingId = recordingIdRef.current;
			const chunks = splitPcmChunks(decoded.samples);
			setPhase("uploading");
			setProgress({ sent: 0, total: chunks.length });
			for (let index = 0; index < chunks.length; index += 1) {
				if (cancelRef.current) {
					setPhase("selected");
					return;
				}
				const bytes = encodeWav16kMono(chunks[index] ?? new Int16Array(0));
				const sequence = index + 1;
				let lastError: unknown = null;
				for (let attempt = 0; attempt < SEND_ATTEMPTS; attempt += 1) {
					try {
						await sendAudioChunkRequest(
							consultationId,
							recordingId,
							sequence,
							bytes,
						);
						lastError = null;
						break;
					} catch (error) {
						lastError = error;
					}
				}
				if (lastError !== null) throw lastError;
				setProgress({ sent: sequence, total: chunks.length });
			}
			await finishRecordingRequest(consultationId, recordingId, {});
			setPhase("transcribing");
			let transcriptionCompleted = false;
			for (let attempt = 0; attempt < TRANSCRIPTION_POLL_LIMIT; attempt += 1) {
				const steps = await runTranscriptionStepsRequest(consultationId);
				if (steps.status === "failed") throw new Error("transcriptionFailed");
				if (steps.status !== "transcribing" && steps.status !== "recording") {
					transcriptionCompleted =
						steps.status === "awaitingReview" || steps.status === "confirmed";
					break;
				}
			}
			if (!transcriptionCompleted)
				throw new Error("文字起こしが完了しませんでした。再試行してください");
			setPhase("done");
			navigateInApp(consultationPath(tenantSlug, consultationId));
		} catch (error) {
			setErrorMessage(messageOf(error));
			setPhase("failed");
		}
	}, [consultationId, decoded, tenantSlug]);

	const progressPercent =
		progress.total === 0
			? 0
			: Math.round((progress.sent / progress.total) * 100);

	return {
		title,
		phase,
		fileName,
		fileSizeText: fileSize === null ? null : formatFileSize(fileSize),
		progressPercent,
		progressText:
			progress.total === 0 ? "" : `${progress.sent} / ${progress.total}`,
		errorMessage,
		consentHref: consultationPath(tenantSlug, consultationId, "/consent"),
		detailHref: consultationPath(tenantSlug, consultationId),
		onSelectFile: (file) => void onSelectFile(file),
		onCancel,
		onSubmit: () => void onSubmit(),
	};
}
