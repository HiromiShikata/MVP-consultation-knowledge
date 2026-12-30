import { useEffect, useMemo, useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import { Alert, Button } from "../../components/ui";
import ConsultationDetailHeader from "./adapter/presentation/ConsultationDetailHeader";
import ConsultationDetailTabs, {
	ConsultationDetailTabPanel,
	ConsultationDetailTabsRoot,
} from "./adapter/presentation/ConsultationDetailTabs";
import MaskPanel, {
	type PendingMaskRange,
} from "./adapter/presentation/MaskPanel";
import PassageList from "./adapter/presentation/PassageList";
import RecordingEntryLinks from "./adapter/presentation/RecordingEntryLinks";
import RecordingPanel from "./adapter/presentation/RecordingPanel";
import SummaryForm from "./adapter/presentation/SummaryForm";
import {
	addManualMask,
	assignPassageSpeaker,
	assignPassageAddressee,
	audioUrl,
	changeConsultationStatus,
	decideMask,
	runTranscriptionStep,
	saveConsultationSummary,
	saveExpertNote,
	useConsultationDetail,
	useMaskList,
	usePassagePage,
	useStaffOptions,
	useScreenCaptureList,
	useSummary,
} from "./adapter/repository/useConsultationDetail";
import {
	consultationDetailHref,
	parseConsultationDetailTab,
	type ConsultationDetailTab,
} from "./domain/consultationDetailTab";
import {
	CONFIRMATION_GAP_LABELS,
	type ConfirmationGap,
	type ConsultationStatus,
	type MaskKind,
	type PassageItem,
} from "./domain/consultationDetailTypes";
import { captionVttOf } from "./domain/captionVtt";
import { recordingEntryOf } from "./domain/recordingEntry";
import { speakerRefOf } from "./domain/passageSpeakerValue";
import { screenCaptureAt } from "./domain/screenCaptureAt";
import "./index.css";

const STATUS_LABELS: Record<ConsultationStatus, string> = {
	registered: "登録済み",
	recording: "記録中",
	transcribing: "文字起こし中",
	awaitingReview: "確認待ち",
	confirmed: "確認済み",
	failed: "失敗",
};

const CHUNK_MS = 60_000;

const KNOWN_GAPS = Object.keys(CONFIRMATION_GAP_LABELS) as ConfirmationGap[];

function captionCuesFor(passages: PassageItem[], chunkStartMs: number) {
	return passages
		.filter(
			(passage) =>
				passage.startMs >= chunkStartMs &&
				passage.startMs < chunkStartMs + CHUNK_MS,
		)
		.map((passage) => ({
			startSeconds: (passage.startMs - chunkStartMs) / 1000,
			endSeconds: (passage.endMs - chunkStartMs) / 1000,
			text: passage.text ?? passage.maskedText,
		}));
}

function unresolvedOf(error: unknown): ConfirmationGap[] {
	if (
		!(error instanceof ApiError) ||
		typeof error.body !== "object" ||
		error.body === null
	)
		return [];
	const body = error.body as { error?: { unresolved?: unknown } };
	const unresolved = body.error?.unresolved;
	if (!Array.isArray(unresolved)) return [];
	return unresolved.filter((gap): gap is ConfirmationGap =>
		KNOWN_GAPS.some((known) => known === gap),
	);
}

export default function ConsultationDetailPage({
	consultationId,
}: {
	consultationId: string;
}) {
	const [search, setSearch] = useState(() => window.location.search);
	useEffect(() => {
		const onChange = () => setSearch(window.location.search);
		window.addEventListener("popstate", onChange);
		return () => window.removeEventListener("popstate", onChange);
	}, []);
	const params = new URLSearchParams(search);
	const tab: ConsultationDetailTab = parseConsultationDetailTab(
		params.get("tab"),
	);
	const selectedPassageId = params.get("passage");

	const detail = useConsultationDetail(consultationId);
	const canReview = detail.value?.capabilities.canReview ?? false;
	const passages = usePassagePage(consultationId);
	const masks = useMaskList(consultationId, canReview);
	const summary = useSummary(
		consultationId,
		detail.value !== null && detail.value.summary !== null,
	);
	const staff = useStaffOptions(canReview);
	const captures = useScreenCaptureList(
		consultationId,
		canReview ? (detail.value?.recording?.id ?? null) : null,
	);

	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [gaps, setGaps] = useState<ConfirmationGap[]>([]);
	const [pendingRange, setPendingRange] = useState<PendingMaskRange | null>(
		null,
	);

	const reloadAll = () => {
		detail.reload();
		passages.reload();
		masks.reload();
		summary.reload();
	};
	const goTo = (state: {
		tab: ConsultationDetailTab;
		passageId: string | null;
	}) => navigateInApp(consultationDetailHref(window.location.pathname, state));
	const run = (
		action: () => Promise<unknown>,
		after: () => void = reloadAll,
	) => {
		setBusy(true);
		setMessage(null);
		action()
			.then(after)
			.catch((error: unknown) => setMessage(apiFailureMessage(error)))
			.finally(() => setBusy(false));
	};

	const recording = detail.value?.recording ?? null;
	const passageItems = passages.value?.items ?? [];
	const selectedPassage =
		passageItems.find((passage) => passage.id === selectedPassageId) ?? null;
	const recordingId = recording?.id ?? null;
	const recordingDurationMs = recording?.durationMs ?? null;
	const lastPassageStartMs = passageItems.reduce(
		(latest, passage) => Math.max(latest, passage.startMs),
		0,
	);
	// Every chunk of the recording, in order; the player plays them as one recording.
	const audioSrcs = useMemo(() => {
		if (!canReview || recordingId === null) return [];
		const count = Math.max(
			1,
			Math.ceil((recordingDurationMs ?? 0) / CHUNK_MS),
			Math.floor(lastPassageStartMs / CHUNK_MS) + 1,
		);
		return Array.from({ length: count }, (_, index) =>
			audioUrl(consultationId, recordingId, index + 1),
		);
	}, [
		canReview,
		recordingId,
		recordingDurationMs,
		lastPassageStartMs,
		consultationId,
	]);
	const seekSeconds = (selectedPassage?.startMs ?? 0) / 1000;
	const captionTextOf = (chunkIndex: number) =>
		captionVttOf(captionCuesFor(passageItems, chunkIndex * CHUNK_MS));
	if (!detail.loaded) return <p>読み込み中</p>;
	if (detail.loadError !== null)
		return (
			<>
				<Alert>
					{detail.loadError.status === 403
						? "この画面を見る権限がありません"
						: detail.loadError.status === 404
							? "相談が見つかりません"
							: "相談を読み込めませんでした"}
				</Alert>
				{detail.loadError.status === 403 ||
				detail.loadError.status === 404 ? null : (
					<Button type="button" variant="secondary" onClick={detail.reload}>
						再試行
					</Button>
				)}
			</>
		);
	const current = detail.value;
	if (current === null) return <p>読み込み中</p>;
	const status = current.status;
	const canRecord = current.capabilities.canRecord;
	const transcriptionFailed =
		status === "failed" &&
		(current.failureCode === "transcriptionUnavailable" ||
			current.failureCode === "aiUnavailable");

	const confirm = () => {
		setBusy(true);
		setMessage(null);
		changeConsultationStatus(consultationId, "confirmed")
			.then(() => {
				setGaps([]);
				reloadAll();
			})
			.catch((error: unknown) => {
				const unresolved = unresolvedOf(error);
				setGaps(unresolved);
				setMessage(unresolved.length > 0 ? null : apiFailureMessage(error));
			})
			.finally(() => setBusy(false));
	};

	const retryTranscription = () =>
		run(async () => {
			await changeConsultationStatus(consultationId, "transcribing");
			let step = await runTranscriptionStep(consultationId);
			while (step.status === "transcribing" && !step.aiDailyLimit)
				step = await runTranscriptionStep(consultationId);
			if (step.aiDailyLimit) throw new ApiError(503, "aiDailyLimit");
		});

	const selectRange = (
		passageId: string,
		startChar: number,
		endChar: number,
	) => {
		const passage = passageItems.find((item) => item.id === passageId);
		const span = passage?.text?.slice(startChar, endChar) ?? "";
		if (span === "") return;
		setPendingRange({ passageId, startChar, endChar, span });
	};

	const screen = screenCaptureAt(
		captures.value?.items ?? [],
		selectedPassage?.startMs ?? 0,
	);
	return (
		<>
			<ConsultationDetailHeader
				title={current.title}
				statusLabel={STATUS_LABELS[status]}
				canConfirm={canReview && status === "awaitingReview"}
				confirming={busy}
				gaps={gaps}
				onConfirm={confirm}
			/>
			<RecordingEntryLinks
				entry={recordingEntryOf({
					basePath: window.location.pathname,
					status,
					canRecord,
					participants: current.participants,
				})}
			/>
			{transcriptionFailed && (canRecord || canReview) ? (
				<Button type="button" disabled={busy} onClick={retryTranscription}>
					再実行
				</Button>
			) : null}
			{message === null ? null : <Alert>{message}</Alert>}
			<ConsultationDetailTabsRoot
				active={tab}
				onSelect={(next) => goTo({ tab: next, passageId: selectedPassageId })}
			>
				<ConsultationDetailTabs active={tab} />
				<div className="detail-workbench">
					<ConsultationDetailTabPanel
						tab="summary"
						active={tab}
						className="detail-panel detail-summary"
					>
						<h2 className="detail-panel-title">要点</h2>
						<SummaryForm
							key={summary.value?.updatedAt ?? "none"}
							initial={{
								desireText: summary.value?.desireText ?? "",
								decisionText: summary.value?.decisionText ?? "",
								decisionReasonText: summary.value?.decisionReasonText ?? "",
								nextActionText: summary.value?.nextActionText ?? "",
							}}
							canEdit={canReview && status === "awaitingReview"}
							busy={busy}
							onSave={(fields) =>
								run(() => saveConsultationSummary(consultationId, fields))
							}
						/>
					</ConsultationDetailTabPanel>
					<div className="detail-columns">
						<ConsultationDetailTabPanel
							tab="recording"
							active={tab}
							className="detail-panel detail-recording"
						>
							<h2 className="detail-panel-title">記録の再生</h2>
							{audioSrcs.length === 0 ? (
								<p>
									{recording === null
										? "記録の音声はありません"
										: "音声は確認の担当者だけが再生できます"}
								</p>
							) : (
								<RecordingPanel
									audioSrcs={audioSrcs}
									captionTextOf={captionTextOf}
									seekSeconds={seekSeconds}
									screenSrc={screen?.url ?? null}
								/>
							)}
						</ConsultationDetailTabPanel>
						<ConsultationDetailTabPanel
							tab="transcript"
							active={tab}
							className="detail-panel detail-transcript"
						>
							<h2 className="detail-panel-title">文字起こし</h2>
							{passages.loadError !== null ? (
								<Alert>発言を読み込めませんでした</Alert>
							) : !passages.loaded ? (
								<p>読み込み中</p>
							) : staff.loadError !== null ? (
								<Alert>話者を読み込めませんでした</Alert>
							) : (
								<div>
									<PassageList
										passages={passageItems}
										canReview={canReview}
										participants={current.participants}
										staff={staff.staff ?? []}
										addressees={staff.addressees ?? []}
										readOnly={status === "confirmed"}
										selectedPassageId={selectedPassageId}
										busy={busy}
										onSelectPassage={(passageId) => goTo({ tab, passageId })}
										onChangeSpeaker={(passageId, value) =>
											run(() =>
												assignPassageSpeaker(
													consultationId,
													passageId,
													speakerRefOf(value),
												),
											)
										}
										onChangeAddressee={(passageId, value) =>
											run(() =>
												assignPassageAddressee(
													consultationId,
													passageId,
													value || null,
												),
											)
										}
										onSaveNote={(passageId, note) =>
											run(() =>
												saveExpertNote(
													consultationId,
													passageId,
													note === "" ? null : note,
												),
											)
										}
										textEditable={status === "awaitingReview"}
										onSaveText={async (passageId, text) => {
											setBusy(true);
											setMessage(null);
											try {
												await passages.saveText(passageId, text);
												masks.reload();
												return true;
											} catch (error: unknown) {
												setMessage(apiFailureMessage(error));
												return false;
											} finally {
												setBusy(false);
											}
										}}
										onSelectRange={selectRange}
									/>
									{canReview ? (
										<MaskPanel
											masks={masks.value?.items ?? []}
											pendingRange={pendingRange}
											busy={busy}
											readOnly={status === "confirmed"}
											onDecide={(maskId, decision) =>
												run(() => decideMask(consultationId, maskId, decision))
											}
											onAddPending={(kind: MaskKind) => {
												if (pendingRange === null) return;
												run(
													() =>
														addManualMask(
															consultationId,
															pendingRange.passageId,
															{
																startChar: pendingRange.startChar,
																endChar: pendingRange.endChar,
																kind,
															},
														),
													() => {
														setPendingRange(null);
														reloadAll();
													},
												);
											}}
											onCancelPending={() => setPendingRange(null)}
										/>
									) : null}
								</div>
							)}
						</ConsultationDetailTabPanel>
					</div>
				</div>
			</ConsultationDetailTabsRoot>
		</>
	);
}
