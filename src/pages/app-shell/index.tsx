import { useEffect, useState } from "react";
import AppShellPage from "./AppShellPage";
import { parseAppRoute, type AppRoute } from "./domain/appRoute";
import InvitationAcceptPage from "../invitation-accept";
import LoginPage from "../login";
import { PricingPage } from "../pricing";
import { SignUpPage } from "../sign-up";
import { TermsDocumentPage } from "../terms-document";
import { productName } from "../../domain/productName";
import { useAuthConfig } from "../../components/ui/paidSignUpFlag";

function isPaidSignUpRoute(route: AppRoute): boolean {
	return (
		route.screen === "pricing" ||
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
	if (isPaidSignUpRoute(route)) {
		if (config === null) return <p role="status">読み込み中</p>;
		if (!config.paidSignUpEnabled) return <p>ページが見つかりません</p>;
	}
	if (route.screen === "pricing")
		return <PricingPage productName={productName} />;
	if (route.screen === "signUp") return <SignUpPage step={route.step} />;
	if (route.screen === "termsDocument")
		return <TermsDocumentPage productName={productName} kind={route.kind} />;
	return <AppShellPage route={route} />;
}
