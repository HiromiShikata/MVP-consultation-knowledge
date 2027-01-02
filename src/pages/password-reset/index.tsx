import { useEffect, useState } from "react";
import { PublicPageLayout } from "../../components/ui";
import { ApiError } from "../../adapter/repository/http/apiRequest";
import { rateLimitedMessageOf } from "../rateLimitMessage";
import { productName } from "../../domain/productName";
import PasswordResetForm from "./adapter/presentation/PasswordResetForm";
import { passwordResetLinkValues } from "./domain/passwordResetLink";
import {
	confirmPasswordReset,
	requestPasswordReset,
} from "./adapter/repository/passwordResetApi";
import { useDocumentTitle } from "../useDocumentTitle";

export type PasswordResetPageProps = Record<string, never>;

export default function PasswordResetPage(_props: PasswordResetPageProps) {
	useDocumentTitle("パスワードの再設定");
	const [requestErrorMessage, setRequestErrorMessage] = useState<string | null>(
		null,
	);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [requestSent, setRequestSent] = useState(false);
	const [completed, setCompleted] = useState(false);
	const [link, setLink] = useState(() =>
		passwordResetLinkValues(window.location.hash),
	);

	useEffect(() => {
		const onHashChange = () => {
			const next = passwordResetLinkValues(window.location.hash);
			if (next !== null) setLink(next);
		};
		window.addEventListener("hashchange", onHashChange);
		return () => window.removeEventListener("hashchange", onHashChange);
	}, []);

	useEffect(() => {
		if (link === null) return;
		window.history.replaceState(
			null,
			"",
			`${window.location.pathname}${window.location.search}`,
		);
	}, [link]);

	return (
		<PublicPageLayout productName={productName} width="narrow">
			<PasswordResetForm
				key={link === null ? "no-link" : `${link.email}\n${link.code}`}
				initialEmail={link?.email}
				initialCode={link?.code}
				requestErrorMessage={requestErrorMessage}
				errorMessage={errorMessage}
				requestSent={requestSent}
				completed={completed}
				onRequestCode={(email) => {
					requestPasswordReset(email)
						.then(() => {
							setRequestErrorMessage(null);
							setRequestSent(true);
						})
						.catch((failure: unknown) =>
							setRequestErrorMessage(
								failure instanceof ApiError && failure.status === 429
									? rateLimitedMessageOf(failure.body)
									: "確認コードを送信できませんでした",
							),
						);
				}}
				onConfirm={(value) => {
					confirmPasswordReset(value)
						.then(() => {
							setErrorMessage(null);
							setCompleted(true);
						})
						.catch(() =>
							setErrorMessage("確認コードが正しくないか、期限が切れています"),
						);
				}}
			/>
		</PublicPageLayout>
	);
}
