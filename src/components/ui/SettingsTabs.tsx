import { useLayoutEffect, useRef } from "react";
import "./settings-tabs.css";

export type SettingsTabItem = {
	key: string;
	label: string;
	href: string;
	current: boolean;
};

export function SettingsTabs({ items }: { items: readonly SettingsTabItem[] }) {
	const stripRef = useRef<HTMLElement>(null);

	useLayoutEffect(() => {
		const strip = stripRef.current;
		const currentTab = strip?.querySelector<HTMLAnchorElement>(
			'a[aria-current="page"]',
		);
		if (!strip || !currentTab) return;

		const tabLeft = currentTab.offsetLeft;
		const tabRight = tabLeft + currentTab.offsetWidth;
		if (tabLeft < strip.scrollLeft) {
			strip.scrollLeft = tabLeft;
		} else if (tabRight > strip.scrollLeft + strip.clientWidth) {
			strip.scrollLeft = tabRight - strip.clientWidth;
		}
	}, [items]);

	return (
		<nav ref={stripRef} aria-label="設定の項目" className="settings-tabs">
			{items.map((item) => (
				<a
					key={item.key}
					href={item.href}
					aria-current={item.current ? "page" : undefined}
				>
					{item.label}
				</a>
			))}
		</nav>
	);
}
