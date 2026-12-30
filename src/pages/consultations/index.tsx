import { useState } from "react";
import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { useConsultationList } from "./adapter/repository/useConsultationList";
import { Button } from "../../components/ui";
import ConsultationListView from "./adapter/presentation/ConsultationListView";
import {
	consultationListPath,
	type ConsultationListQuery,
} from "./domain/consultationListQuery";

export default function ConsultationsPage({
	tenantSlug,
	query,
	canRecord,
}: {
	tenantSlug: string;
	query: ConsultationListQuery;
	canRecord: boolean;
}) {
	const [reloadKey, setReloadKey] = useState(0);
	const state = useConsultationList(query, reloadKey);
	return (
		<main>
			<div className="heading">
				<h1>相談一覧</h1>
				{canRecord && (
					<Button
						variant="primary"
						onClick={() => navigateInApp(`/t/${tenantSlug}/consultations/new`)}
					>
						＋ 相談を登録
					</Button>
				)}
			</div>
			<ConsultationListView
				state={state}
				tenantSlug={tenantSlug}
				query={query}
				canRecord={canRecord}
				onRetry={() => setReloadKey((value) => value + 1)}
				onSearch={(q) =>
					navigateInApp(
						consultationListPath(tenantSlug, { ...query, q, offset: 0 }),
					)
				}
			/>
		</main>
	);
}
