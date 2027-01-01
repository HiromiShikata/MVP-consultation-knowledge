import {
	LabelValueList,
	ProgressBar,
	SectionCard,
} from "../../../../components/ui";
import type { UsageView } from "../../domain/usageView";

export default function UsagePanel({ view }: { view: UsageView }) {
	return (
		<SectionCard title="今月の利用">
			<ProgressBar {...view.recording} />
			<ProgressBar {...view.question} />
			<LabelValueList items={[{ label: "戻る日時", value: view.resetText }]} />
		</SectionCard>
	);
}
