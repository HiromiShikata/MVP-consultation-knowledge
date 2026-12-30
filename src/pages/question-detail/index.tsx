import { Alert, Button, Card, PageHeading } from "../../components/ui";
import { loadFailureMessage } from "../questions/domain/questionLoadFailure";
import QuestionSummaryList from "../questions/adapter/presentation/QuestionSummaryList";
import { useQuestionList } from "../questions/adapter/repository/useQuestions";
import "./adapter/presentation/QuestionDetail.css";
import EvidenceCard from "./adapter/presentation/EvidenceCard";
import QuestionAnswerCard from "./adapter/presentation/QuestionAnswerCard";
import { useQuestionDetail } from "./adapter/repository/useQuestionDetail";

export type QuestionDetailPageProps = {
	tenantSlug: string;
	questionId: string;
};

export default function QuestionDetailPage({
	tenantSlug,
	questionId,
}: QuestionDetailPageProps) {
	const { detail, loadErrorStatus, reload } = useQuestionDetail(questionId);
	const past = useQuestionList();
	const heading = <PageHeading title="質問と回答" />;
	if (loadErrorStatus !== null)
		return (
			<>
				{heading}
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
	return (
		<>
			{heading}
			<div className="question-layout">
				{detail === null ? (
					<p className="question-layout-loading">読み込み中</p>
				) : (
					<>
						<QuestionAnswerCard tenantSlug={tenantSlug} detail={detail} />
						<EvidenceCard
							tenantSlug={tenantSlug}
							citations={detail.citations}
						/>
					</>
				)}
				<Card className="question-past-card">
					<h2>過去の質問</h2>
					{past.loadErrorStatus !== null ? (
						<Alert>
							{loadFailureMessage(past.loadErrorStatus)}
							{past.loadErrorStatus === 403 ? null : (
								<Button type="button" onClick={past.reload}>
									再試行
								</Button>
							)}
						</Alert>
					) : past.items === null ? (
						<p>読み込み中</p>
					) : (
						<QuestionSummaryList
							tenantSlug={tenantSlug}
							questions={past.items}
						/>
					)}
				</Card>
			</div>
		</>
	);
}
