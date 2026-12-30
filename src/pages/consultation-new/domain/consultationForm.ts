export type MicrophoneChoice = "builtin" | "external";
export type CaptureSourceChoice = "fullScreen" | "window";

export type ConsultationForm = {
	title: string;
	assigneeUserId: string;
	organizationId: string;
	referenceDocumentIds: string[];
	plannedMicrophone: MicrophoneChoice;
	plannedCaptureSource: CaptureSourceChoice;
	participantNames: string[];
};

export type ConsultationFormErrors = {
	title?: string;
	assigneeUserId?: string;
	organizationId?: string;
	participants?: string;
};

const characterCount = (value: string) => Array.from(value).length;

export function validateConsultationForm(
	form: ConsultationForm,
): ConsultationFormErrors {
	const errors: ConsultationFormErrors = {};
	const titleLength = characterCount(form.title.trim());
	if (titleLength < 1 || titleLength > 100)
		errors.title = "相談名は 1 字以上 100 字以内で入力してください";
	if (form.assigneeUserId === "")
		errors.assigneeUserId = "担当を選んでください";
	if (form.organizationId === "")
		errors.organizationId = "組織を選んでください";
	const names = form.participantNames.map((name) => name.trim());
	if (
		names.length < 1 ||
		names.length > 10 ||
		names.some((name) => characterCount(name) < 1 || characterCount(name) > 50)
	)
		errors.participants =
			"同CSV列者は 1 人以上 10 人以内で、名前は 1 字以上 50 字以内で入力してください";
	else if (new Set(names).size !== names.length)
		errors.participants = "同CSV列者の名前が重なっています";
	return errors;
}

export function consultationFormRequest(form: ConsultationForm) {
	return {
		title: form.title.trim(),
		assigneeUserId: form.assigneeUserId,
		organizationId: form.organizationId,
		referenceDocumentIds: form.referenceDocumentIds,
		plannedMicrophone: form.plannedMicrophone,
		plannedCaptureSource: form.plannedCaptureSource,
		participants: form.participantNames.map((name) => ({
			displayName: name.trim(),
		})),
	};
}
