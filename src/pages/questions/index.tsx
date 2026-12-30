import { useRef, useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { apiFailureMessage } from "../../adapter/presentation/apiFailureMessage";
import { Alert, Button, PageHeading, Card } from "../../components/ui";
import "./adapter/presentation/QuestionsPage.css";
import QuestionAskForm from "./adapter/presentation/QuestionAskForm";
import QuestionSummaryList from "./adapter/presentation/QuestionSummaryList";
import {
	askQuestion,
	useQuestionList,
} from "./adapter/repository/useQuestions";
import { loadFailureMessage } from "./domain/questionLoadFailure";
import {
	questionIdForSubmission,
	type PendingQuestion,
} from "./domain/questionSummary";

export type QuestionsPageProps = {
	tenantSlug: string;
};

export default function QuestionsPage({ tenantSlug }: QuestionsPageProps) {
	const { items, loadErrorStatus, reload } = useQuestionList();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const pendingRef = useRef<PendingQuestion | null>(null);
	if (loadErrorStatus !== null)
		return (
			<>
				<PageHeading title="質問" />
				<Alert>
					{loadFailureMessage(loadErrorStatus)}
					{loadErrorStatus === 403 ? null : (
						<Button type="button" onClick={reload}>
							再試行
						</Button>
					)}
				</Alert>
			</>
		);
	const submit = (text: string) => {
		const pending = questionIdForSubmission(pendingRef.current, text, () =>
			crypto.randomUUID(),
		);
		pendingRef.current = pending;
		setBusy(true);
		setErrorMessage(null);
		askQuestion(pending.id, pending.text)
			.then((created) =>
				navigateInApp(`/t/${tenantSlug}/questions/${created.id}`),
			)
			.catch((failure: unknown) => setErrorMessage(apiFailureMessage(failure)))
			.finally(() => setBusy(false));
	};
	return (
		<>
			<PageHeading title="質問" />
			<Card>
				<QuestionAskForm
					busy={busy}
					errorMessage={errorMessage}
					onSubmit={submit}
				/>
			</Card>
			<Card>
				<h2>過去の質問</h2>
				{items === null ? (
					<p>読み込み中</p>
				) : (
					<QuestionSummaryList tenantSlug={tenantSlug} questions={items} />
				)}
			</Card>
		</>
	);
}
