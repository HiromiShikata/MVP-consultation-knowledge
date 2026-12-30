import type { ReactNode } from "react";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";
import type {
	ShellNavigationItem,
	ShellNavigationKey,
} from "../../domain/shellNavigation";

const iconByKey: Record<ShellNavigationKey, ReactNode> = {
	home: (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.7}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
		</svg>
	),
	consultations: (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.7}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<rect x="3" y="4" width="18" height="16" rx="2" />
			<path d="M7 8h10M7 12h10M7 16h6" />
		</svg>
	),
	questions: (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.7}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="9" />
			<path d="M9.6 9a2.5 2.5 0 1 1 4.3 1.8c-1.1 1.1-1.9 1.3-1.9 3M12 17h.01" />
		</svg>
	),
	referenceDocuments: (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.7}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
			<path d="M14 2v6h6M8 13h8M8 17h8" />
		</svg>
	),
	settings: (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.7}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="3" />
			<path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.4-1.8a8 8 0 0 1-1.6-.9l-1.7.6L6 16.2l1.4-1.1a7 7 0 0 1 0-1.9L6 12.1l1.4-2.4 1.7.6a8 8 0 0 1 1.6-.9l.4-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8z" />
		</svg>
	),
	tenants: (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.7}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<rect x="3" y="4" width="18" height="16" rx="2" />
			<path d="M7 8h10M7 12h10M7 16h6" />
		</svg>
	),
};

export default function SidebarNavigation({
	items,
	currentKey,
	onNavigate,
}: {
	items: readonly ShellNavigationItem[];
	currentKey: ShellNavigationKey | null;
	onNavigate?: () => void;
}) {
	return (
		<nav aria-label="メインメニュー" className="sidebar-navigation">
			{items.map((item) => (
				<a
					key={item.key}
					href={item.href}
					aria-current={item.key === currentKey ? "page" : undefined}
					onClick={(event) => {
						if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
						event.preventDefault();
						onNavigate?.();
						navigateInApp(item.href);
					}}
				>
					{iconByKey[item.key]}
					<span>{item.label}</span>
				</a>
			))}
		</nav>
	);
}
