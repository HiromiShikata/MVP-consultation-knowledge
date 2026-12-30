import type { ReferenceDocumentTab } from "../../domain/referenceDocumentList";

export type ReferenceDocumentListTabItem = {
	tab: ReferenceDocumentTab;
	label: string;
	count: number;
	href: string;
};

export type ReferenceDocumentListTabsProps = {
	items: readonly ReferenceDocumentListTabItem[];
	selected: ReferenceDocumentTab;
};

export default function ReferenceDocumentListTabs({
	items,
	selected,
}: ReferenceDocumentListTabsProps) {
	return (
		<nav aria-label="資料の絞り込み" className="reference-document-tabs">
			{items.map((item) => (
				<a
					key={item.tab}
					href={item.href}
					aria-current={item.tab === selected ? "page" : undefined}
					className="reference-document-tab"
				>
					{item.label} {item.count}
				</a>
			))}
		</nav>
	);
}
