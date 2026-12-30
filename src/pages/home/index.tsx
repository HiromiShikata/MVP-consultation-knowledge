import { useState } from "react";
import { Alert, Button } from "../../components/ui";
import AwaitingReviewList from "./adapter/presentation/AwaitingReviewList";
import RecentQuestionList from "./adapter/presentation/RecentQuestionList";
import TodayConsultationList from "./adapter/presentation/TodayConsultationList";
import { useHome } from "./adapter/repository/useHome";
import { formatHomeDate } from "./domain/homeData";
import "./index.css";

export default function HomePage({ tenantSlug }: { tenantSlug: string }) {
	const [reloadKey, setReloadKey] = useState(0);
	const state = useHome(reloadKey);
	if (state.status === "forbidden")
		return <Alert>この画面を見る権限がありません</Alert>;
	if (state.status === "failed")
		return (
			<section className="ui-card">
				<Alert>ホームを読み込めませんでした</Alert>
				<Button
					variant="secondary"
					onClick={() => setReloadKey((value) => value + 1)}
				>
					再試行
				</Button>
			</section>
		);
	if (state.status === "loading") return <p>読み込み中</p>;
	const { data } = state;
	return (
		<main>
			<div className="heading">
				<h1>ホーム</h1>
			</div>
			{data.today && (
				<section className="hero">
					<TodayConsultationList
						tenantSlug={tenantSlug}
						date={formatHomeDate(data.today.date)}
						items={data.today.items}
					/>
					{data.canRecord && (
						<a
							className="ui-button ui-button-primary"
							href={`/t/${tenantSlug}/consultations/new`}
						>
							相談を始める
						</a>
					)}
				</section>
			)}
			<div className="home-grid">
				{data.awaitingReview && (
					<AwaitingReviewList
						tenantSlug={tenantSlug}
						items={data.awaitingReview}
					/>
				)}
				{data.recentQuestions && (
					<RecentQuestionList
						tenantSlug={tenantSlug}
						items={data.recentQuestions}
					/>
				)}
			</div>
		</main>
	);
}
