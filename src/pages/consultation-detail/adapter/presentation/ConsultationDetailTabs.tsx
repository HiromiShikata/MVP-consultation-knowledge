import * as TabsPrimitive from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { Button } from "../../../../components/ui";
import {
	parseConsultationDetailTab,
	type ConsultationDetailTab,
} from "../../domain/consultationDetailTab";

export type ConsultationDetailTabsRootProps = {
	active: ConsultationDetailTab;
	onSelect: (tab: ConsultationDetailTab) => void;
	children: ReactNode;
};

const LABELS: Record<ConsultationDetailTab, string> = {
	transcript: "文字起こし",
	recording: "画面記録",
	summary: "要点",
};

export function ConsultationDetailTabsRoot({
	active,
	onSelect,
	children,
}: ConsultationDetailTabsRootProps) {
	return (
		<TabsPrimitive.Root
			value={active}
			onValueChange={(value) => onSelect(parseConsultationDetailTab(value))}
		>
			{children}
		</TabsPrimitive.Root>
	);
}

export default function ConsultationDetailTabs({
	active,
}: {
	active: ConsultationDetailTab;
}) {
	return (
		<TabsPrimitive.List aria-label="相談の表示" className="consultation-switch">
			{(Object.keys(LABELS) as ConsultationDetailTab[]).map((tab) => (
				<TabsPrimitive.Trigger key={tab} value={tab} asChild>
					<Button
						type="button"
						variant={tab === active ? "primary" : "secondary"}
					>
						{LABELS[tab]}
					</Button>
				</TabsPrimitive.Trigger>
			))}
		</TabsPrimitive.List>
	);
}

export function ConsultationDetailTabPanel({
	tab,
	active,
	className,
	children,
}: {
	tab: ConsultationDetailTab;
	active: ConsultationDetailTab;
	className: string;
	children: ReactNode;
}) {
	return (
		<TabsPrimitive.Content value={tab} forceMount asChild>
			<section className={className} data-active={tab === active}>
				{children}
			</section>
		</TabsPrimitive.Content>
	);
}
