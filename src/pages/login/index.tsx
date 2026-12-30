import { useState } from "react";
import LoginForm, {
	type LoginFormValue,
} from "./adapter/presentation/LoginForm";
import { ApiError, apiRequest } from "../../adapter/repository/http/apiRequest";
import { PublicPageLayout } from "../../components/ui";
import { productName } from "../../domain/productName";
import { loginDestination } from "./domain/loginDestination";
import { loginFailureMessage } from "./domain/loginFailureMessage";

type LoginResult = { ok: true };
type Me = {
	tenantSlug: string;
	isSuperAdmin: boolean;
	permissions: import("../../domain/entity/Permission").PermissionKey[];
};

export default function LoginPage() {
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const submit = async (value: LoginFormValue) => {
		setBusy(true);
		setErrorMessage(null);
		try {
			await apiRequest<LoginResult>("/login", {
				method: "POST",
				body: JSON.stringify(value),
			});
			const me = await apiRequest<Me>("/me");
			location.href = loginDestination(me);
		} catch (failure) {
			setErrorMessage(
				loginFailureMessage(failure instanceof ApiError ? failure : null),
			);
			setBusy(false);
		}
	};

	return (
		<PublicPageLayout productName={productName} width="narrow">
			<LoginForm onSubmit={submit} errorMessage={errorMessage} busy={busy} />
		</PublicPageLayout>
	);
}
