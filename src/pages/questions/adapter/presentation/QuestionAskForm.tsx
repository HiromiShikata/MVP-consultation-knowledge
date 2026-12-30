import { useState } from "react";
import { Alert, Button, Input } from "../../../../components/ui";

export type QuestionAskFormProps = {
	busy: boolean;
	errorMessage: string | null;
	onSubmit: (text: string) => void;
};

export default function QuestionAskForm({
	busy,
	errorMessage,
	onSubmit,
}: QuestionAskFormProps) {
	const [text, setText] = useState("");
	const canSubmit = !busy && text.trim().length > 0;
	return (
		<form
			className="question-ask-form"
			onSubmit={(event) => {
				event.preventDefault();
				if (canSubmit) onSubmit(text);
			}}
		>
			<label className="visually-hidden" htmlFor="question-text">
				質問
			</label>
			<Input
				id="question-text"
				name="questionText"
				maxLength={300}
				disabled={busy}
				placeholder="相談ナレッジに質問する"
				value={text}
				onChange={(event) => setText(event.target.value)}
			/>
			<Button type="submit" variant="primary" disabled={!canSubmit}>
				質問する
			</Button>
			{errorMessage === null ? null : <Alert>{errorMessage}</Alert>}
		</form>
	);
}
