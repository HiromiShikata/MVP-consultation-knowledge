import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert } from "../../components/ui";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import ConsultationNewForm from "./adapter/presentation/ConsultationNewForm";
import { useMicrophoneLevel } from "./adapter/presentation/useMicrophoneLevel";
import {
	createConsultation,
	useConsultationOptions,
} from "./adapter/repository/useConsultationOptions";
import {
	consultationFormRequest,
	validateConsultationForm,
	type ConsultationForm,
	type ConsultationFormErrors,
} from "./domain/consultationForm";

const EMPTY_FORM: ConsultationForm = {
	title: "",
	assigneeUserId: "",
	organizationId: "",
	referenceDocumentIds: [],
	plannedMicrophone: "builtin",
	plannedCaptureSource: "fullScreen",
	participantNames: [""],
};

export default function ConsultationNewPage({
	tenantSlug,
}: {
	tenantSlug: string;
}) {
	const options = useConsultationOptions();
	const micLevel = useMicrophoneLevel(options.status === "ready");
	const [form, setForm] = useState<ConsultationForm>(EMPTY_FORM);
	const [errors, setErrors] = useState<ConsultationFormErrors>({});
	const [busy, setBusy] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	if (options.status === "forbidden")
		return <Alert>この画面を見る権限がありません</Alert>;
	if (options.status === "failed")
		return <Alert>登録の項目を読み込めませんでした</Alert>;
	if (options.status === "loading") return <p>読み込み中</p>;
	return (
		<main>
			<div className="heading">
				<h1>相談を登録</h1>
			</div>
			<ConsultationNewForm
				options={options.data}
				form={form}
				errors={errors}
				micLevel={micLevel}
				busy={busy}
				submitError={submitError}
				onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
				onCancel={() => navigateInApp(`/t/${tenantSlug}/consultations`)}
				onSubmit={() => {
					const nextErrors = validateConsultationForm(form);
					setErrors(nextErrors);
					if (Object.keys(nextErrors).length > 0) return;
					setBusy(true);
					setSubmitError(null);
					createConsultation(consultationFormRequest(form))
						.then((created) =>
							navigateInApp(
								`/t/${tenantSlug}/consultations/${created.id}/consent`,
							),
						)
						.catch((error: unknown) => {
							setBusy(false);
							setSubmitError(
								error instanceof ApiError && error.status === 403
									? "この画面を見る権限がありません"
									: "相談を登録できませんでした。入力内容を確かめて、もう一度お試しください",
							);
						});
				}}
			/>
		</main>
	);
}
