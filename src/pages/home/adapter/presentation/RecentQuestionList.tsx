import type { RecentQuestion } from "../../domain/homeData";
import { QUESTION_STATUS_LABELS } from "../../domain/homeData";
import { formatScheduledAt } from "../../../consultations/domain/consultationListItem";

export default function RecentQuestionList({
	tenantSlug,
	items,
}: {
	tenantSlug: string;
	items: readonly RecentQuestion[];
}) {
	return (
		<section className="ui-card" aria-label="最近の質問">
			<h2>最近の質問　{items.length}件</h2>
			{items.length === 0 ? (
				<p>質問はまだありません</p>
			) : (
				<ul className="list">
					{items.map((item) => (
						<li key={item.id} className="item">
							<a
								href={`/t/${tenantSlug}/questions/${encodeURIComponent(item.id)}`}
							>
								<b>{item.text}</b>
								<small>{formatScheduledAt(item.askedAt)}</small>
							</a>
							<span>{QUESTION_STATUS_LABELS[item.status ?? "pending"]}</span>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
