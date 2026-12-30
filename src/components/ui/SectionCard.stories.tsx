import { LabelValueList, SectionCard } from "./index";

const meta = { component: SectionCard };
export default meta;
export const Default = {
	args: {
		title: "ご契約プラン",
		children: (
			<LabelValueList items={[{ label: "月額", value: "33,000円（税込）" }]} />
		),
	},
};
