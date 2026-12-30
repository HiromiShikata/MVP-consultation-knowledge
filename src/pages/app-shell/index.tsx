import { useEffect, useState } from "react";
import AppShellPage from "./AppShellPage";
import { parseAppRoute, type AppRoute } from "./domain/appRoute";
import InvitationAcceptPage from "../invitation-accept";
import LoginPage from "../login";

export function AppRouter() {
	const [route, setRoute] = useState<AppRoute>(() =>
		parseAppRoute(location.pathname, location.search),
	);

	useEffect(() => {
		const update = () =>
			setRoute(parseAppRoute(location.pathname, location.search));
		window.addEventListener("popstate", update);
		return () => window.removeEventListener("popstate", update);
	}, []);

	if (route.screen === "login") return <LoginPage />;
	if (route.screen === "invitationAccept")
		return <InvitationAcceptPage token={route.token} />;
	return <AppShellPage route={route} />;
}
