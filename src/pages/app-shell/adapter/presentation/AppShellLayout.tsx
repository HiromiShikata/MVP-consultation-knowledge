import { useState, type ReactNode } from "react";
import HeaderBar from "./HeaderBar";
import SidebarNavigation from "./SidebarNavigation";
import type {
	ShellNavigationItem,
	ShellNavigationKey,
} from "../../domain/shellNavigation";

export type AppShellLayoutProps = {
	children: ReactNode;
	productName: string;
	tenantName: string;
	userName: string;
	navigationItems: readonly ShellNavigationItem[];
	currentKey: ShellNavigationKey | null;
	onLogout: () => Promise<void>;
};

export default function AppShellLayout({
	children,
	productName,
	tenantName,
	userName,
	navigationItems,
	currentKey,
	onLogout,
}: AppShellLayoutProps) {
	const [navigationOpen, setNavigationOpen] = useState(false);
	return (
		<div className="app-shell">
			<HeaderBar
				productName={productName}
				tenantName={tenantName}
				userName={userName}
				onMenu={() => setNavigationOpen((current) => !current)}
				navigationOpen={navigationOpen}
				onLogout={onLogout}
			/>
			<aside className={navigationOpen ? "navigation-open" : undefined}>
				<SidebarNavigation
					items={navigationItems}
					currentKey={currentKey}
					onNavigate={() => setNavigationOpen(false)}
				/>
			</aside>
			<main className="page-content">{children}</main>
		</div>
	);
}
