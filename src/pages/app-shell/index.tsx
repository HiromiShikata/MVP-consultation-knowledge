import { useEffect, useState } from "react";
import AppShellPage from "./AppShellPage";
import { parseAppRoute, routeGateOf, type AppRoute } from "./domain/appRoute";
import InvitationAcceptPage from "../invitation-accept";
import LoginPage from "../login";
import PasswordResetPage from "../password-reset";
import { PricingPage } from "../pricing";
import { SignUpPage } from "../sign-up";
import { TermsDocumentPage } from "../terms-document";
import { productName } from "../../domain/productName";
import { useAuthConfig } from "../../components/ui/paidSignUpFlag";

// Screens outside the signed-in shell that keep the plain "not found" text when flagged off.
function isPlainNotFoundWhenFlagOff(route: AppRoute): boolean {
	return (
		route.screen === "pricing" ||
		route.screen === "passwordReset" ||
		route.screen === "signUp" ||
		route.screen === "termsDocument" ||
		route.screen === "settingsSso"
	);
}

export function AppRouter() {
	const [route, setRoute] = useState<AppRoute>(() =>
		parseAppRoute(location.pathname, location.search),
	);
	const config = useAuthConfig();

	useEffect(() => {
		const update = () =>
			setRoute(parseAppRoute(location.pathname, location.search));
		window.addEventListener("popstate", update);
		return () => window.removeEventListener("popstate", update);
	}, []);

	if (route.screen === "login") return <LoginPage />;
	if (route.screen === "invitationAccept")
		return <InvitationAcceptPage token={route.token} />;
	const flags =
		config === null
			? null
			: {
					paidSignUpEnabled: config.paidSignUpEnabled,
					passwordResetEnabled: config.passwordResetEnabled === true,
				};
	const gate = routeGateOf(route, flags);
	if (gate === "loading") return <p role="status">読み込み中</p>;
	if (gate === "notFound" && isPlainNotFoundWhenFlagOff(route))
		return <p>ページが見つかりません</p>;
	const shownRoute: AppRoute =
		gate === "notFound" ? { screen: "notFound" } : route;
	if (shownRoute.screen === "passwordReset") return <PasswordResetPage />;
	if (shownRoute.screen === "pricing")
		return <PricingPage productName={productName} />;
	if (shownRoute.screen === "signUp")
		return <SignUpPage step={shownRoute.step} />;
	if (shownRoute.screen === "termsDocument")
		return (
			<TermsDocumentPage productName={productName} kind={shownRoute.kind} />
		);
	return <AppShellPage route={shownRoute} />;
}
