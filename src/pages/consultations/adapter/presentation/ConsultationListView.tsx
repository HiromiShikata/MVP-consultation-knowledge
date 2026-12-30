import { Alert, Button } from "../../../../components/ui";
import type { ConsultationListQuery } from "../../domain/consultationListQuery";
import type { ConsultationListState } from "../../domain/consultationListState";
import ConsultationListPager from "./ConsultationListPager";
import ConsultationListTable from "./ConsultationListTable";
import ConsultationListTabs from "./ConsultationListTabs";
import ConsultationListSearch from "./ConsultationListSearch";

export default function ConsultationListView({
	state,
	tenantSlug,
	query,
	canRecord,
	onRetry,
	onSearch,
}: {
	state: ConsultationListState;
	tenantSlug: string;
	query: ConsultationListQuery;
	canRecord: boolean;
	onRetry: () => void;
	onSearch: (q: string) => void;
}) {
	if (state.status === "forbidden")
		return <Alert>この画面を見る権限がありません</Alert>;
	if (state.status === "failed")
		return (
			<section className="ui-card">
				<Alert>相談を読み込めませんでした</Alert>
				<Button variant="secondary" onClick={onRetry}>
					再試行
				</Button>
			</section>
		);
	if (state.status === "loading") return <p>読み込み中</p>;
	const { data } = state;
	return (
		<section className="ui-card">
			<ConsultationListTabs
				tenantSlug={tenantSlug}
				query={query}
				counts={data.counts}
			/>
			<ConsultationListSearch initialValue={query.q} onSearch={onSearch} />
			{data.total === 0 ? (
				data.counts.all === 0 ? (
					<p>
						相談はまだありません
						{canRecord && (
							<>
								{" "}
								<a href={`/t/${tenantSlug}/consultations/new`}>相談を登録</a>
							</>
						)}
					</p>
				) : (
					<p>該当する相談はありません</p>
				)
			) : (
				<>
					<ConsultationListTable rows={data.items} tenantSlug={tenantSlug} />
					<ConsultationListPager
						tenantSlug={tenantSlug}
						query={query}
						total={data.total}
					/>
				</>
			)}
		</section>
	);
}
