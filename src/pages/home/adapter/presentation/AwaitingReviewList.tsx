import type { ConsultationListItem } from "../../../consultations/domain/consultationListItem";
import {
	formatDuration,
	formatScheduledAt,
} from "../../../consultations/domain/consultationListItem";
import { Badge } from "../../../../components/ui";

export default function AwaitingReviewList({
	tenantSlug,
	items,
}: {
	tenantSlug: string;
	items: readonly ConsultationListItem[];
}) {
	return (
		<section className="ui-card" aria-label="確認待ちの記録">
			<h2>確認待ちの記録　{items.length}件</h2>
			{items.length === 0 ? (
				<p>確認待ちの記録はありません</p>
			) : (
				<ul className="list">
					{items.map((item) => (
						<li key={item.id} className="item">
							<a
								href={`/t/${tenantSlug}/consultations/${encodeURIComponent(item.id)}`}
							>
								<b>{item.title}</b>
								<small>
									{`${item.assignee.name}　${formatScheduledAt(item.scheduledAt)}　${formatDuration(item.durationMs)}`}
								</small>
							</a>
							<Badge tone="neutral">確認待ち</Badge>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
