import { useState } from "react";
import LoginForm, {
	type LoginFormValue,
} from "./adapter/presentation/LoginForm";
import TwoFactorLoginForm from "./adapter/presentation/TwoFactorLoginForm";
import { ApiError, apiRequest } from "../../adapter/repository/http/apiRequest";
import { PublicPageLayout } from "../../components/ui";
import { useAuthConfig } from "../../components/ui/paidSignUpFlag";
import { productName } from "../../domain/productName";
import { loginDestination } from "./domain/loginDestination";
import { loginFailureMessage } from "./domain/loginFailureMessage";
import { twoFactorFailureMessage } from "./domain/twoFactorFailureMessage";

type LoginResult = {
	ok: true;
	twoFactorRequired?: boolean;
	challengeToken?: string;
};
type Me = {
	tenantSlug: string;
	isSuperAdmin: boolean;
	permissions: import("../../domain/entity/Permission").PermissionKey[];
};

export default function LoginPage() {
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [challengeToken, setChallengeToken] = useState<string | null>(null);
	const config = useAuthConfig();
	const paidSignUpEnabled = config?.paidSignUpEnabled === true;
	const passwordResetEnabled = config?.passwordResetEnabled === true;

	const enterSession = async () => {
		const me = await apiRequest<Me>("/me");
		location.href = loginDestination(me);
	};

	const submit = async (value: LoginFormValue) => {
		setBusy(true);
		setErrorMessage(null);
		try {
			const result = await apiRequest<LoginResult>("/login", {
				method: "POST",
				body: JSON.stringify(value),
			});
			if (result.twoFactorRequired === true && result.challengeToken) {
				setChallengeToken(result.challengeToken);
				setBusy(false);
				return;
			}
			await enterSession();
		} catch (failure) {
			setErrorMessage(
				loginFailureMessage(failure instanceof ApiError ? failure : null),
			);
			setBusy(false);
		}
	};

	const submitCode = async (code: string) => {
		if (challengeToken === null) return;
		setBusy(true);
		setErrorMessage(null);
		try {
			await apiRequest<{ ok: true }>("/login/two-factor", {
				method: "POST",
				body: JSON.stringify({ challengeToken, code }),
			});
			await enterSession();
		} catch (failure) {
			setErrorMessage(
				twoFactorFailureMessage(failure instanceof ApiError ? failure : null),
			);
			setBusy(false);
		}
	};

	return (
		<PublicPageLayout productName={productName} width="narrow">
			{challengeToken === null ? (
				<LoginForm
					onSubmit={submit}
					errorMessage={errorMessage}
					busy={busy}
					passwordResetEnabled={passwordResetEnabled}
					paidSignUpEnabled={paidSignUpEnabled}
					onSsoStart={(tenantSlug) => {
						location.href = `/api/sso/${encodeURIComponent(tenantSlug)}/start`;
					}}
				/>
			) : (
				<TwoFactorLoginForm
					onSubmit={submitCode}
					errorMessage={errorMessage}
					busy={busy}
				/>
			)}
		</PublicPageLayout>
	);
}
