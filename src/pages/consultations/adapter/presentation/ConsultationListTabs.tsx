import {
	consultationListPath,
	type ConsultationListQuery,
	type ConsultationListTab,
} from "../../domain/consultationListQuery";
import "./ConsultationListTabs.css";

export type ConsultationListCounts = {
	all: number;
	awaitingReview: number;
	confirmed: number;
};

const TAB_LABELS: Record<ConsultationListTab, string> = {
	all: "すべて",
	awaitingReview: "確認待ち",
	confirmed: "確認済み",
};

export default function ConsultationListTabs({
	tenantSlug,
	query,
	counts,
}: {
	tenantSlug: string;
	query: ConsultationListQuery;
	counts: ConsultationListCounts;
}) {
	const tabs: ConsultationListTab[] = ["all", "awaitingReview", "confirmed"];
	return (
		<nav aria-label="相談の絞り込み" className="consultation-list-tabs">
			{tabs.map((tab) => {
				const current = query.tab === tab;
				return (
					<a
						key={tab}
						href={consultationListPath(tenantSlug, {
							tab,
							q: query.q,
							offset: 0,
						})}
						aria-current={current ? "page" : undefined}
						className={current ? "tab-current" : undefined}
					>
						<span>{TAB_LABELS[tab]}</span> <span>{counts[tab]}</span>
					</a>
				);
			})}
		</nav>
	);
}
