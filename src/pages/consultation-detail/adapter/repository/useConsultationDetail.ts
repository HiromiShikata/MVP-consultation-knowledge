import { useCallback, useEffect, useState } from "react";
import {
	ApiError,
	apiRequest,
} from "../../../../adapter/repository/http/apiRequest";
import type {
	ConsultationDetail,
	MaskDecision,
	MaskItem,
	MaskKind,
	PassageItem,
	PassagePage,
	SpeakerRef,
	StaffOption,
	SummaryItem,
} from "../../domain/consultationDetailTypes";
import type { ScreenCaptureItem } from "../../domain/screenCaptureAt";

const consultationPath = (consultationId: string) =>
	`/consultations/${encodeURIComponent(consultationId)}`;

export type ConsultationReadState<T> = {
	value: T | null;
	loaded: boolean;
	loadError: ApiError | null;
	reload: () => void;
};

const keepError = (error: ApiError) => error;

const absentWhenNotFound = (error: ApiError) =>
	error.status === 404 ? null : error;

function useReadable<T>(
	path: string | null,
	mapError: (error: ApiError) => ApiError | null = keepError,
): ConsultationReadState<T> {
	const [value, setValue] = useState<T | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [loadError, setLoadError] = useState<ApiError | null>(null);
	const reload = useCallback(() => {
		if (path === null) return;
		apiRequest<T>(path)
			.then((result) => {
				setValue(result);
				setLoadError(null);
				setLoaded(true);
			})
			.catch((error: unknown) => {
				const apiError =
					error instanceof ApiError ? error : new ApiError(0, null);
				setValue(null);
				setLoadError(mapError(apiError));
				setLoaded(true);
			});
	}, [path, mapError]);
	useEffect(reload, [reload]);
	return { value, loaded, loadError, reload };
}

export function useConsultationDetail(consultationId: string) {
	return useReadable<ConsultationDetail>(consultationPath(consultationId));
}

const PASSAGE_PAGE_SIZE = 200;

async function fetchAllPassages(consultationId: string): Promise<PassagePage> {
	const items: PassageItem[] = [];
	let total = 0;
	for (let offset = 0; ; offset += PASSAGE_PAGE_SIZE) {
		const page = await apiRequest<PassagePage>(
			`${consultationPath(consultationId)}/passages?limit=${PASSAGE_PAGE_SIZE}&offset=${offset}`,
		);
		items.push(...page.items);
		total = page.total;
		if (page.items.length === 0 || items.length >= total) break;
	}
	return { items, total, limit: PASSAGE_PAGE_SIZE, offset: 0 };
}

export function usePassagePage(
	consultationId: string,
): ConsultationReadState<PassagePage> & {
	saveText: (passageId: string, text: string) => Promise<void>;
} {
	const [value, setValue] = useState<PassagePage | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [loadError, setLoadError] = useState<ApiError | null>(null);
	const reload = useCallback(() => {
		fetchAllPassages(consultationId)
			.then((result) => {
				setValue(result);
				setLoadError(null);
				setLoaded(true);
			})
			.catch((error: unknown) => {
				setValue(null);
				setLoadError(error instanceof ApiError ? error : new ApiError(0, null));
				setLoaded(true);
			});
	}, [consultationId]);
	const saveText = useCallback(
		async (passageId: string, text: string) => {
			const result = await apiRequest<{
				id: string;
				text: string;
				maskedText: string;
			}>(
				`${consultationPath(consultationId)}/passages/${encodeURIComponent(passageId)}/text`,
				{ method: "PUT", body: JSON.stringify({ text }) },
			);
			setValue((current) =>
				current === null
					? current
					: {
							...current,
							items: current.items.map((passage) =>
								passage.id === result.id
									? {
											...passage,
											text: result.text,
											maskedText: result.maskedText,
										}
									: passage,
							),
						},
			);
		},
		[consultationId],
	);
	useEffect(reload, [reload]);
	return { value, loaded, loadError, reload, saveText };
}

export function useMaskList(consultationId: string, enabled: boolean) {
	return useReadable<{ items: MaskItem[] }>(
		enabled ? `${consultationPath(consultationId)}/masks` : null,
	);
}

export function useSummary(consultationId: string, enabled: boolean) {
	return useReadable<SummaryItem>(
		enabled ? `${consultationPath(consultationId)}/summary` : null,
		absentWhenNotFound,
	);
}

export function useScreenCaptureList(
	consultationId: string,
	recordingId: string | null,
) {
	return useReadable<{ items: ScreenCaptureItem[] }>(
		recordingId === null
			? null
			: `${consultationPath(consultationId)}/recordings/${encodeURIComponent(recordingId)}/screen-captures`,
	);
}

export type TranscriptionStepResult = {
	status: string;
	remainingChunks: number;
	failureCode: string | null;
	aiDailyLimit: boolean;
};

export function runTranscriptionStep(consultationId: string) {
	return apiRequest<TranscriptionStepResult>(
		`${consultationPath(consultationId)}/transcription-steps`,
		{
			method: "POST",
		},
	);
}

export function useStaffOptions(enabled = true) {
	const state = useReadable<{
		users: StaffOption[];
		addressees?: StaffOption[];
	}>(enabled ? "/speaker-options" : null);
	return {
		...state,
		staff: state.value?.users ?? null,
		addressees: state.value?.addressees ?? state.value?.users ?? null,
	};
}

export function changeConsultationStatus(
	consultationId: string,
	target: "transcribing" | "registered" | "confirmed",
) {
	return apiRequest<{ status: string; confirmedAt: string | null }>(
		`${consultationPath(consultationId)}/status`,
		{
			method: "PUT",
			body: JSON.stringify({ target }),
		},
	);
}

export function assignPassageAddressee(
	consultationId: string,
	passageId: string,
	addresseeUserId: string | null,
) {
	return apiRequest(
		`${consultationPath(consultationId)}/passages/${encodeURIComponent(passageId)}/addressee`,
		{
			method: "PUT",
			body: JSON.stringify(
				addresseeUserId?.startsWith("participant:")
					? {
							addresseeUserId: null,
							addresseeParticipantId: addresseeUserId.slice(
								"participant:".length,
							),
						}
					: { addresseeUserId },
			),
		},
	);
}

export function assignPassageSpeaker(
	consultationId: string,
	passageId: string,
	speaker: SpeakerRef | null,
) {
	return apiRequest(
		`${consultationPath(consultationId)}/passages/${encodeURIComponent(passageId)}/speaker`,
		{
			method: "PUT",
			body: JSON.stringify({ speaker }),
		},
	);
}

export function saveExpertNote(
	consultationId: string,
	passageId: string,
	note: string | null,
) {
	return apiRequest(
		`${consultationPath(consultationId)}/passages/${encodeURIComponent(passageId)}/expert-note`,
		{
			method: "PUT",
			body: JSON.stringify({ note }),
		},
	);
}

export function decideMask(
	consultationId: string,
	maskId: string,
	decision: MaskDecision,
) {
	return apiRequest(
		`${consultationPath(consultationId)}/masks/${encodeURIComponent(maskId)}/decision`,
		{
			method: "PUT",
			body: JSON.stringify({ decision }),
		},
	);
}

export function addManualMask(
	consultationId: string,
	passageId: string,
	range: { startChar: number; endChar: number; kind: MaskKind },
) {
	return apiRequest(
		`${consultationPath(consultationId)}/passages/${encodeURIComponent(passageId)}/masks`,
		{
			method: "POST",
			body: JSON.stringify(range),
		},
	);
}

export function saveConsultationSummary(
	consultationId: string,
	fields: {
		desireText: string;
		decisionText: string;
		decisionReasonText: string;
		nextActionText: string;
	},
) {
	return apiRequest(`${consultationPath(consultationId)}/summary`, {
		method: "PUT",
		body: JSON.stringify(fields),
	});
}

export function audioUrl(
	consultationId: string,
	recordingId: string,
	sequence: number,
) {
	return `/api${consultationPath(consultationId)}/recordings/${encodeURIComponent(recordingId)}/audio/${sequence}`;
}
