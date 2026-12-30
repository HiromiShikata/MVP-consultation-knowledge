import {
	CONSULTATION_PAGE_SIZE,
	consultationListPath,
	nextOffset,
	previousOffset,
	type ConsultationListQuery,
} from "../../domain/consultationListQuery";
import "./ConsultationListPager.css";

export default function ConsultationListPager({
	tenantSlug,
	query,
	total,
}: {
	tenantSlug: string;
	query: ConsultationListQuery;
	total: number;
}) {
	const previous = previousOffset(query.offset);
	const next = nextOffset(query.offset, total);
	if (previous === null && next === null) return null;
	const from = query.offset + 1;
	const to = Math.min(query.offset + CONSULTATION_PAGE_SIZE, total);
	return (
		<nav aria-label="ページ送り" className="consultation-list-pager">
			<span className="consultation-list-pager-range">
				{from}〜{to}件 / 全{total}件
			</span>
			<div className="consultation-list-pager-buttons">
				{previous === null ? (
					<span className="ui-button ui-button-secondary" aria-disabled="true">
						前へ
					</span>
				) : (
					<a
						className="ui-button ui-button-secondary"
						href={consultationListPath(tenantSlug, {
							...query,
							offset: previous,
						})}
					>
						前へ
					</a>
				)}
				{next === null ? (
					<span className="ui-button ui-button-secondary" aria-disabled="true">
						次へ
					</span>
				) : (
					<a
						className="ui-button ui-button-secondary"
						href={consultationListPath(tenantSlug, { ...query, offset: next })}
					>
						次へ
					</a>
				)}
			</div>
		</nav>
	);
}
