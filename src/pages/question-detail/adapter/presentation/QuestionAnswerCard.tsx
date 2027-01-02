import { documentQuote } from "../../domain/documentQuote";
import { EvidenceTrust } from "./EvidenceCard";
import { formatJapaneseDateTime } from "../../../../adapter/presentation/formatJapaneseDate";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import { Button, Card } from "../../../../components/ui";
import {
	answerStateOf,
	type QuestionDetail,
} from "../../domain/questionDetail";

export type QuestionAnswerCardProps = {
	tenantSlug: string;
	detail: QuestionDetail;
};

const noticeOf = (detail: QuestionDetail): string | null => {
	switch (answerStateOf(detail)) {
		case "expired":
			return "回答は保存期間の経過により削除されました";
		case "evidenceRemoved":
			return "根拠の一部を見る権限がなくなったため、回答を表示できません";
		case "noEvidence":
			return "根拠が見つからないため回答できません";
		case "answered":
			return null;
	}
};

export default function QuestionAnswerCard({
	tenantSlug,
	detail,
}: QuestionAnswerCardProps) {
	const notice = noticeOf(detail);
	return (
		<Card className="question-answer-card">
			<p className="small muted">
				質問 ・ {formatJapaneseDateTime(detail.askedAt)}
			</p>
			<h2 className="question-answer-text">{detail.text}</h2>
			{answerStateOf(detail) === "answered" &&
			detail.citations.length > 0 &&
			detail.citations.every((citation) => citation.trust?.level === "low") ? (
				<div className="question-answer-trust-warning">
					<EvidenceTrust
						trust={{
							level: "low",
							reason: "経験年数が基準以上の担当者への確認を推奨",
						}}
					/>
				</div>
			) : null}
			{answerStateOf(detail) !== "answered" || detail.answer === null ? null : (
				<div className="question-answer-body">
					<b>回答</b>
					<p>{detail.answer.text}</p>
				</div>
			)}
			{answerStateOf(detail) === "answered" && detail.conflicts?.length ? (
				<section aria-label="根拠の食い違い">
					<h3>根拠に食い違いがあります</h3>
					{detail.conflicts.map((conflict) => (
						<div
							className="question-conflict"
							key={`${conflict.first.quote}-${conflict.second.quote}`}
						>
							{[conflict.first, conflict.second].map((item) => (
								<div className="question-conflict-item" key={item.quote}>
									<EvidenceTrust trust={item.trust} />
									<p className="evidence-quote">
										「
										{detail.citations.some(
											(citation) =>
												citation.kind === "referenceDocumentPassage" &&
												citation.quote === item.quote,
										)
											? documentQuote(item.quote)
											: item.quote}
										」
									</p>
								</div>
							))}
						</div>
					))}
				</section>
			) : null}
			{notice === null ? null : (
				<p className="question-answer-notice">{notice}</p>
			)}
			<div className="question-answer-actions">
				<Button
					type="button"
					variant="primary"
					onClick={() => navigateInApp(`/t/${tenantSlug}/questions`)}
				>
					続けて質問
				</Button>
			</div>
		</Card>
	);
}
