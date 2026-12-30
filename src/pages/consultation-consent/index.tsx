import { navigateInApp } from "../../adapter/presentation/navigateInApp";
import { Alert, Badge } from "../../components/ui";
import ConsentNoticeItems from "./adapter/presentation/ConsentNoticeItems";
import ConsentStartBar from "./adapter/presentation/ConsentStartBar";
import ParticipantConsentList from "./adapter/presentation/ParticipantConsentList";
import {
	decideConsent,
	useConsultationConsent,
} from "./adapter/repository/useConsultationConsent";
import { consentProgressOf } from "./domain/consentProgress";
import { useState } from "react";

export default function ConsultationConsentPage({
	tenantSlug,
	consultationId,
}: {
	tenantSlug: string;
	consultationId: string;
}) {
	const { state, reload } = useConsultationConsent(consultationId);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	if (state.status === "forbidden")
		return <Alert>この画面を見る権限がありません</Alert>;
	if (state.status === "notFound") return <p>ページが見つかりません</p>;
	if (state.status === "failed")
		return (
			<section className="ui-card">
				<Alert>同意の画面を読み込めませんでした</Alert>
				<button
					type="button"
					className="ui-button ui-button-secondary"
					onClick={reload}
				>
					再試行
				</button>
			</section>
		);
	if (state.status === "loading") return <p>読み込み中</p>;
	const { consultation, notice } = state.data;
	const progress = consentProgressOf(consultation.participants);
	return (
		<main>
			<div className="heading">
				<h1>記録への同意</h1>
				<Badge tone="neutral">{consultation.title}</Badge>
			</div>
			<section className="ui-card">
				<h2>記録内容</h2>
				<ConsentNoticeItems items={notice.items} />
			</section>
			<section className="ui-card">
				<h2>同CSV列者の確認</h2>
				{failed && (
					<Alert>同意を保存できませんでした。もう一度お試しください</Alert>
				)}
				<ParticipantConsentList
					participants={consultation.participants}
					busy={busy}
					onDecide={(participantId, decision) => {
						setBusy(true);
						setFailed(false);
						decideConsent({
							consultationId,
							participantId,
							decision,
							privacyNoticeVersionId: notice.id,
						})
							.then(() => {
								setBusy(false);
								reload();
							})
							.catch(() => {
								setBusy(false);
								setFailed(true);
							});
					}}
				/>
				<ConsentStartBar
					granted={progress.granted}
					total={progress.total}
					canStart={progress.canStart}
					hasDeclined={progress.hasDeclined}
					onStart={() =>
						navigateInApp(
							`/t/${tenantSlug}/consultations/${consultationId}/recording`,
						)
					}
				/>
			</section>
		</main>
	);
}
