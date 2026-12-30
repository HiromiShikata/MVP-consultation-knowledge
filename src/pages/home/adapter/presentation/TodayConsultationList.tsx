import type { ConsultationListItem } from "../../../consultations/domain/consultationListItem";
import { formatScheduledAt } from "../../../consultations/domain/consultationListItem";

export default function TodayConsultationList({
	tenantSlug,
	date,
	items,
}: {
	tenantSlug: string;
	date: string;
	items: readonly ConsultationListItem[];
}) {
	return (
		<section className="home-today" aria-label="今日の相談">
			<h2>
				今日の相談　{date}　{items.length}件
			</h2>
			{items.length === 0 ? (
				<p>今日の相談はありません</p>
			) : (
				<ul className="today-list">
					{items.map((item) => (
						<li key={item.id}>
							<a
								href={`/t/${tenantSlug}/consultations/${encodeURIComponent(item.id)}`}
							>
								<b>{formatScheduledAt(item.scheduledAt).split(" ")[1]}</b>
								<span>{item.title}</span>
								<small>
									{item.assignee.name}　・　{item.organization.name}
								</small>
							</a>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
