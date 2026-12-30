import { useState } from "react";
import InvitationAcceptForm from "./adapter/presentation/InvitationAcceptForm";
import { useInvitation } from "./adapter/repository/useInvitation";
import { apiRequest } from "../../adapter/repository/http/apiRequest";
import { Alert, Button, PublicPageLayout } from "../../components/ui";
import { productName } from "../../domain/productName";

export type InvitationAcceptPageProps = { token: string };

export default function InvitationAcceptPage({
	token,
}: InvitationAcceptPageProps) {
	const [reloadKey, setReloadKey] = useState(0);
	const state = useInvitation(token, reloadKey);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	return (
		<PublicPageLayout productName={productName} width="narrow">
			{state.status === "loading" && <p>読み込み中</p>}
			{state.status === "invalid" && (
				<Alert>この招待は無効か、期限が切れています</Alert>
			)}
			{state.status === "failed" && (
				<section className="ui-card">
					<Alert>招待を読み込めませんでした</Alert>
					<Button
						variant="secondary"
						onClick={() => setReloadKey((value) => value + 1)}
					>
						再試行
					</Button>
				</section>
			)}
			{state.status === "ready" && (
				<InvitationAcceptForm
					invitation={state.invitation}
					errorMessage={errorMessage}
					busy={busy}
					onSubmit={(password) => {
						setBusy(true);
						setErrorMessage(null);
						apiRequest("/invitations/accept", {
							method: "POST",
							body: JSON.stringify({ invitationToken: token, password }),
						})
							.then(() => {
								location.href = "/login";
							})
							.catch(() => {
								setErrorMessage("招待の受け入れに失敗しました");
								setBusy(false);
							});
					}}
				/>
			)}
		</PublicPageLayout>
	);
}
