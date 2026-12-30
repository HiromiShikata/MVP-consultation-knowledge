import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import { formatSlashDate } from "../../../../adapter/presentation/formatJapaneseDate";
import type { QuestionSummary } from "../../domain/questionSummary";

export type QuestionSummaryListProps = {
	tenantSlug: string;
	questions: readonly QuestionSummary[];
};

export default function QuestionSummaryList({
	tenantSlug,
	questions,
}: QuestionSummaryListProps) {
	if (questions.length === 0)
		return <p className="muted">質問はまだありません</p>;
	return (
		<ul className="question-summary-list">
			{questions.map((question) => (
				<li key={question.id} className="question-summary-item">
					<a
						href={`/t/${tenantSlug}/questions/${question.id}`}
						onClick={(event) => {
							event.preventDefault();
							navigateInApp(`/t/${tenantSlug}/questions/${question.id}`);
						}}
					>
						<b>{question.text}</b>
					</a>
					<span className="small muted question-summary-meta">
						{formatSlashDate(question.askedAt)}
						{question.status === "noEvidence" ? " ・ 根拠なし" : ""}
					</span>
				</li>
			))}
		</ul>
	);
}
