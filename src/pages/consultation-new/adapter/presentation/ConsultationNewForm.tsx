import {
	Alert,
	Button,
	Input,
	Label,
	ProgressBar,
	Select,
} from "../../../../components/ui";
import type { ConsultationOptions } from "../repository/useConsultationOptions";
import type {
	ConsultationForm,
	ConsultationFormErrors,
} from "../../domain/consultationForm";
import type { MicrophoneLevel } from "./useMicrophoneLevel";
import "./ConsultationNewForm.css";

export type ConsultationNewFormProps = {
	options: ConsultationOptions;
	form: ConsultationForm;
	errors: ConsultationFormErrors;
	micLevel: MicrophoneLevel;
	busy: boolean;
	submitError: string | null;
	onChange: (patch: Partial<ConsultationForm>) => void;
	onCancel: () => void;
	onSubmit: () => void;
};

export default function ConsultationNewForm(props: ConsultationNewFormProps) {
	const { options, form, errors, micLevel, busy, onChange } = props;
	const toggleDocument = (id: string, checked: boolean) =>
		onChange({
			referenceDocumentIds: checked
				? [...form.referenceDocumentIds, id]
				: form.referenceDocumentIds.filter((value) => value !== id),
		});
	const setParticipant = (index: number, name: string) =>
		onChange({
			participantNames: form.participantNames.map((value, position) =>
				position === index ? name : value,
			),
		});
	const removeParticipant = (index: number) =>
		onChange({
			participantNames: form.participantNames.filter(
				(_, position) => position !== index,
			),
		});
	return (
		<form
			className="consultation-new-form"
			onSubmit={(event) => {
				event.preventDefault();
				props.onSubmit();
			}}
		>
			<ol className="steps" aria-label="手順">
				<li aria-current="step">1　登録</li>
				<li>2　同意確認</li>
				<li>3　記録</li>
			</ol>
			<section aria-label="相談情報" className="ui-card">
				<h2>相談情報</h2>
				<div className="fields">
					<div className="field field-wide">
						<Label htmlFor="consultation-title">相談名</Label>
						<Input
							id="consultation-title"
							maxLength={100}
							value={form.title}
							onChange={(event) => onChange({ title: event.target.value })}
						/>
						{errors.title && <p role="alert">{errors.title}</p>}
					</div>
					<div className="field">
						<Label htmlFor="consultation-assignee">担当</Label>
						<Select
							id="consultation-assignee"
							value={form.assigneeUserId}
							onChange={(event) =>
								onChange({ assigneeUserId: event.target.value })
							}
						>
							<option value="">選択してください</option>
							{options.assignees.map((assignee) => (
								<option key={assignee.id} value={assignee.id}>
									{assignee.name}
								</option>
							))}
						</Select>
						{errors.assigneeUserId && (
							<p role="alert">{errors.assigneeUserId}</p>
						)}
					</div>
					<div className="field">
						<Label htmlFor="consultation-organization">組織</Label>
						<Select
							id="consultation-organization"
							value={form.organizationId}
							onChange={(event) =>
								onChange({ organizationId: event.target.value })
							}
						>
							<option value="">選択してください</option>
							{options.organizations.map((organization) => (
								<option key={organization.id} value={organization.id}>
									{organization.name}
								</option>
							))}
						</Select>
						{errors.organizationId && (
							<p role="alert">{errors.organizationId}</p>
						)}
					</div>
				</div>
				<fieldset>
					<legend>使う資料</legend>
					{options.referenceDocuments.map((document) => (
						<label key={document.id} className="check-row">
							<input
								type="checkbox"
								checked={form.referenceDocumentIds.includes(document.id)}
								onChange={(event) =>
									toggleDocument(document.id, event.target.checked)
								}
							/>
							{document.name}
						</label>
					))}
				</fieldset>
			</section>
			<section aria-label="機器" className="ui-card">
				<h2>機器</h2>
				<fieldset>
					<legend>マイク</legend>
					<label className="check-row">
						<input
							type="radio"
							name="microphone"
							checked={form.plannedMicrophone === "builtin"}
							onChange={() => onChange({ plannedMicrophone: "builtin" })}
						/>
						PC 内蔵マイク（既定）
					</label>
					<label className="check-row">
						<input
							type="radio"
							name="microphone"
							checked={form.plannedMicrophone === "external"}
							onChange={() => onChange({ plannedMicrophone: "external" })}
						/>
						外付けマイク
					</label>
				</fieldset>
				<fieldset>
					<legend>記録する画面</legend>
					<label className="check-row">
						<input
							type="radio"
							name="capture"
							checked={form.plannedCaptureSource === "fullScreen"}
							onChange={() => onChange({ plannedCaptureSource: "fullScreen" })}
						/>
						画面全体
					</label>
					<label className="check-row">
						<input
							type="radio"
							name="capture"
							checked={form.plannedCaptureSource === "window"}
							onChange={() => onChange({ plannedCaptureSource: "window" })}
						/>
						ウィンドウ
					</label>
				</fieldset>
				<p className="field-caption">入力レベル</p>
				{micLevel.status === "detecting" ? (
					<ProgressBar
						label="入力レベル"
						value={micLevel.level}
						max={100}
						valueText={`${micLevel.level}%`}
					/>
				) : (
					<Alert>マイクが検出されません</Alert>
				)}
			</section>
			<section aria-label="同CSV列者" className="ui-card">
				<h2>同CSV列者</h2>
				<p className="field-caption">同CSV列者名</p>
				{form.participantNames.map((name, index) => (
					<div key={index} className="participant-row">
						<Input
							aria-label={`同CSV列者 ${index + 1}`}
							maxLength={50}
							value={name}
							onChange={(event) => setParticipant(index, event.target.value)}
						/>
						<Button
							type="button"
							variant="secondary"
							onClick={() => removeParticipant(index)}
						>
							削除
						</Button>
					</div>
				))}
				<Button
					type="button"
					variant="secondary"
					disabled={form.participantNames.length >= 10}
					onClick={() =>
						onChange({ participantNames: [...form.participantNames, ""] })
					}
				>
					同CSV列者を追加
				</Button>
				{errors.participants && <p role="alert">{errors.participants}</p>}
			</section>
			{props.submitError && <Alert>{props.submitError}</Alert>}
			<div className="form-actions">
				<Button type="button" variant="secondary" onClick={props.onCancel}>
					キャンセル
				</Button>
				<Button type="submit" disabled={busy}>
					同意の確認へ →
				</Button>
			</div>
		</form>
	);
}
