import { useState } from "react";
import { Button } from "../../../../components/ui";
import "./SummaryForm.css";

export type SummaryFields = {
	desireText: string;
	decisionText: string;
	decisionReasonText: string;
	nextActionText: string;
};

export type SummaryFormProps = {
	initial: SummaryFields;
	canEdit: boolean;
	busy: boolean;
	onSave: (fields: SummaryFields) => void;
};

const FIELD_LABELS: { key: keyof SummaryFields; label: string }[] = [
	{ key: "desireText", label: "お客様の要望" },
	{ key: "decisionText", label: "判断" },
	{ key: "decisionReasonText", label: "判断の理由" },
	{ key: "nextActionText", label: "次にすること" },
];

export default function SummaryForm({
	initial,
	canEdit,
	busy,
	onSave,
}: SummaryFormProps) {
	const [fields, setFields] = useState<SummaryFields>(initial);
	if (!canEdit) {
		if (Object.values(initial).every((value) => value.trim() === ""))
			return <p>要点はまだありません</p>;
		return (
			<dl className="summary-text">
				{FIELD_LABELS.map(({ key, label }) => (
					<div key={key}>
						<dt>{label}</dt>
						<dd>{initial[key]}</dd>
					</div>
				))}
			</dl>
		);
	}
	return (
		<form
			className="summary-form"
			onSubmit={(event) => {
				event.preventDefault();
				onSave(fields);
			}}
		>
			{FIELD_LABELS.map(({ key, label }) => (
				<label key={key}>
					{label}
					<textarea
						maxLength={500}
						disabled={busy}
						value={fields[key]}
						onChange={(event) =>
							setFields({ ...fields, [key]: event.target.value })
						}
					/>
				</label>
			))}
			<Button type="submit" disabled={busy}>
				要点を保存
			</Button>
		</form>
	);
}
