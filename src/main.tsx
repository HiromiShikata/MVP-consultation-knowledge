import { createRoot } from "react-dom/client";
import { AppRouter } from "./pages/app-shell";
import { AuthConfigProvider } from "./pages/app-shell/adapter/repository/AuthConfigProvider";
import "./style.css";

createRoot(document.getElementById("root") as HTMLElement).render(
	<AuthConfigProvider>
		<AppRouter />
	</AuthConfigProvider>,
);
