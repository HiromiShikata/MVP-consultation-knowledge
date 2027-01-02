import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../../adapter/repository/http/apiRequest";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import {
	fetchConsultation,
	fetchPassages,
	finishRecordingRequest,
	runTranscriptionStepsRequest,
	sendAudioChunkRequest,
	sendScreenCaptureRequest,
	startRecordingRequest,
	type ConsultationDetail,
	type PassageItem,
} from "../../../../ui/api/consultationRecordingApi";
import { formatElapsed } from "../../domain/recordingAudio";
import {
	allParticipantsConsented,
	consultationPath,
	tenantSlugFromPath,
	type RecordingPhase,
	type RecordingViewModel,
} from "../../domain/recordingView";
import {
	flushQueue,
	retryDelayMs,
	type QueuedItem,
} from "../../domain/sendQueue";
import { createRecordingOutbox } from "./recordingOutbox";
import { LiveRecorder } from "./liveRecorder";

const TRANSCRIPTION_POLL_LIMIT = 200;
const FLUSH_ATTEMPT_LIMIT = 60;

const toPassageRow = (passage: PassageItem) => ({
	id: passage.id,
	timeLabel: passage.timeLabel,
	speakerName: passage.speaker?.name ?? null,
	text: passage.maskedText,
});

const errorText = (error: unknown) =>
	error instanceof ApiError
		? `送信できませんでした（${error.code ?? error.status}）`
		: error instanceof Error
			? error.message
			: "処理できませんでした";

export function useConsultationRecording(
	consultationId: string,
): RecordingViewModel {
	const tenantSlug = tenantSlugFromPath(location.pathname);
	const [detail, setDetail] = useState<ConsultationDetail | null>(null);
	const [loadPhase, setLoadPhase] = useState<
		"loading" | "forbidden" | "notFound" | "ready"
	>("loading");
	const [phase, setPhase] = useState<RecordingPhase>("loading");
	const [elapsedMs, setElapsedMs] = useState(0);
	const [pendingCount, setPendingCount] = useState(0);
	const [failedCount, setFailedCount] = useState(0);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [passages, setPassages] = useState<PassageItem[]>([]);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const pendingItems = useRef<QueuedItem[]>([]);
	const session = useRef<{
		recordingId: string;
		recorder: LiveRecorder;
		outbox: ReturnType<typeof createRecordingOutbox>;
		flushing: Promise<void> | null;
		writes: Promise<void>;
		consecutiveFailures: number;
		retryTimer: ReturnType<typeof setTimeout> | null;
	} | null>(null);

	const refreshPassages = useCallback(async () => {
		const first = await fetchPassages(consultationId, 0);
		const offset = Math.max(0, first.total - 100);
		const page =
			offset === 0 ? first : await fetchPassages(consultationId, offset);
		setPassages(page.items);
	}, [consultationId]);

	const sendItem = useCallback(
		async (recordingId: string, item: QueuedItem) => {
			if (item.kind === "audio") {
				await sendAudioChunkRequest(
					consultationId,
					recordingId,
					item.sequence,
					item.bytes,
				);
				const steps = await runTranscriptionStepsRequest(consultationId);
				if (steps.status === "failed") throw new Error("transcriptionFailed");
				await refreshPassages();
				return;
			}
			await sendScreenCaptureRequest(
				consultationId,
				recordingId,
				item.sequence,
				item.offsetMs,
				item.bytes,
			);
		},
		[consultationId, refreshPassages],
	);

	const flushNow = useCallback((): Promise<void> => {
		const current = session.current;
		if (!current) return Promise.resolve();
		if (current.flushing) return current.flushing;
		if (current.retryTimer !== null) clearTimeout(current.retryTimer);
		current.retryTimer = null;
		current.flushing = (async () => {
			const recordingId = current.recordingId;
			const result = await flushQueue(current.outbox, (item) =>
				sendItem(recordingId, item),
			);
			setPendingCount(await current.outbox.count());
			setFailedCount(result.failed.length);
			if (result.failed.length > 0) {
				setErrorMessage("送信できていません");
				current.consecutiveFailures += 1;
				current.retryTimer = setTimeout(
					() => void flushNow(),
					retryDelayMs(current.consecutiveFailures),
				);
			} else {
				current.consecutiveFailures = 0;
				setErrorMessage(null);
			}
		})().finally(() => {
			if (session.current) session.current.flushing = null;
		});
		return current.flushing;
	}, [sendItem]);

	const enqueue = useCallback(
		(item: QueuedItem) => {
			const current = session.current;
			if (!current) {
				pendingItems.current.push(item);
				return;
			}
			current.writes = current.writes
				.then(() => current.outbox.put(item))
				.then(() => flushNow())
				.catch((error: unknown) => setErrorMessage(errorText(error)));
		},
		[flushNow],
	);

	useEffect(() => {
		let active = true;
		fetchConsultation(consultationId)
			.then((loaded) => {
				if (!active) return;
				setDetail(loaded);
				setLoadPhase("ready");
			})
			.catch((error: unknown) => {
				if (!active) return;
				if (error instanceof ApiError && error.status === 403)
					setLoadPhase("forbidden");
				else if (error instanceof ApiError && error.status === 404)
					setLoadPhase("notFound");
				else setErrorMessage(errorText(error));
			});
		return () => {
			active = false;
		};
	}, [consultationId]);

	useEffect(() => {
		if (loadPhase === "forbidden") setPhase("forbidden");
		else if (loadPhase === "notFound") setPhase("notFound");
		else if (loadPhase === "ready" && detail) {
			if (detail.capabilities.canRecord === false) setPhase("forbidden");
			else if (detail.status === "registered")
				setPhase(
					allParticipantsConsented(detail.participants)
						? "ready"
						: "consentMissing",
				);
			else if (detail.status === "recording") setPhase("interrupted");
			else setPhase("notRecording");
		}
	}, [loadPhase, detail]);

	useEffect(() => {
		if (!detail?.recording || detail.status !== "recording") return;
		let active = true;
		void createRecordingOutbox(detail.recording.id)
			.count()
			.then((count) => {
				if (active) setPendingCount(count);
			});
		return () => {
			active = false;
		};
	}, [detail]);

	useEffect(() => {
		if (phase !== "recording" && phase !== "paused") return;
		const timer = setInterval(
			() => setElapsedMs(session.current?.recorder.elapsedMs() ?? 0),
			500,
		);
		return () => clearInterval(timer);
	}, [phase]);

	useEffect(() => {
		return () => {
			session.current?.recorder.stop();
			if (session.current?.retryTimer) clearTimeout(session.current.retryTimer);
			session.current = null;
		};
	}, []);

	const onStart = useCallback(async () => {
		setPhase("starting");
		setErrorMessage(null);
		pendingItems.current = [];
		const recordingId = crypto.randomUUID();
		const recorder = new LiveRecorder({
			onAudioChunk: (sequence, wav) =>
				enqueue({
					key: `audio:${sequence}`,
					kind: "audio",
					sequence,
					offsetMs: 0,
					bytes: wav,
				}),
			onScreenCapture: (sequence, offsetMs, jpeg, url) => {
				setPreviewUrl((previous) => {
					if (previous) URL.revokeObjectURL(previous);
					return url;
				});
				enqueue({
					key: `screen:${sequence}`,
					kind: "screen",
					sequence,
					offsetMs,
					bytes: jpeg,
				});
			},
			onEnded: () =>
				setErrorMessage("画面の共有が止まりました。記録は続いています。"),
		});
		try {
			await recorder.start();
			await startRecordingRequest(consultationId, recordingId, {
				source: "live",
				startedAt: new Date().toISOString(),
			});
		} catch (error) {
			pendingItems.current = [];
			recorder.stop();
			setErrorMessage(errorText(error));
			setPhase("failed");
			return;
		}
		const current = {
			recordingId,
			recorder,
			outbox: createRecordingOutbox(recordingId),
			flushing: null,
			writes: Promise.resolve(),
			consecutiveFailures: 0,
			retryTimer: null,
		};
		session.current = current;
		const pending = pendingItems.current;
		pendingItems.current = [];
		current.writes = current.writes
			.then(async () => {
				for (const item of pending) await current.outbox.put(item);
			})
			.then(() => flushNow())
			.catch((error: unknown) => setErrorMessage(errorText(error)));
		setPhase("recording");
	}, [consultationId, enqueue, flushNow]);

	const onPause = useCallback(() => {
		session.current?.recorder.pause();
		setPhase("paused");
	}, []);

	const onResume = useCallback(() => {
		session.current?.recorder.resume();
		setPhase("recording");
	}, []);

	const onFinish = useCallback(async () => {
		setPhase("finishing");
		const current = session.current;
		try {
			if (current) {
				current.recorder.finish();
				await current.writes;
				for (let attempt = 0; attempt < FLUSH_ATTEMPT_LIMIT; attempt += 1) {
					await flushNow();
					if ((await current.outbox.count()) === 0) break;
				}
				if ((await current.outbox.count()) > 0) throw new Error("unsentChunks");
				const endedAt = new Date().toISOString();
				await finishRecordingRequest(consultationId, current.recordingId, {
					endedAt,
				});
			} else if (detail?.recording) {
				const recordingId = detail.recording.id;
				const outbox = createRecordingOutbox(recordingId);
				const result = await flushQueue(outbox, (item) =>
					sendItem(recordingId, item),
				);
				const remaining = await outbox.count();
				setPendingCount(remaining);
				setFailedCount(result.failed.length);
				if (remaining > 0) {
					throw new Error("未送信の分割が残っているため、記録を終えられません");
				}
				await finishRecordingRequest(consultationId, recordingId, {
					endedAt: new Date().toISOString(),
				});
			}
			setPhase("transcribing");
			await new Promise<void>((resolve) => {
				requestAnimationFrame(() => resolve());
			});
			await new Promise<void>((resolve) => setTimeout(resolve, 150));
			for (let attempt = 0; attempt < TRANSCRIPTION_POLL_LIMIT; attempt += 1) {
				const steps = await runTranscriptionStepsRequest(consultationId);
				if (steps.status !== "transcribing") break;
			}
			session.current = null;
			setPhase("finished");
			navigateInApp(consultationPath(tenantSlug, consultationId));
		} catch (error) {
			setErrorMessage(errorText(error));
			setPhase("failed");
		}
	}, [consultationId, detail, flushNow, sendItem, tenantSlug]);

	const onRetry = useCallback(() => {
		if (session.current) void flushNow();
		else if (detail?.recording) void onFinish();
	}, [detail, flushNow, onFinish]);

	return {
		title: detail?.title ?? "",
		participants:
			detail?.participants.map((participant) => participant.displayName) ?? [],
		phase,
		elapsedText: formatElapsed(elapsedMs),
		pendingCount,
		failedCount,
		previewUrl,
		passages: passages.map(toPassageRow),
		errorMessage,
		consentHref: consultationPath(tenantSlug, consultationId, "/consent"),
		detailHref: consultationPath(tenantSlug, consultationId),
		onStart: () => void onStart(),
		onPause,
		onResume,
		onFinish: () => void onFinish(),
		onRetry,
	};
}
