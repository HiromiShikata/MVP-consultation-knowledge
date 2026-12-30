import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsultationDetailTabs, {
	ConsultationDetailTabsRoot,
} from "./ConsultationDetailTabs";

const meta: Meta<typeof ConsultationDetailTabs> = {
	title: "ConsultationDetail/ConsultationDetailTabs",
	component: ConsultationDetailTabs,
	args: { active: "transcript" },
	render: (args) => (
		<ConsultationDetailTabsRoot active={args.active} onSelect={() => undefined}>
			<ConsultationDetailTabs active={args.active} />
		</ConsultationDetailTabsRoot>
	),
};

export default meta;

export const Transcript: StoryObj<typeof ConsultationDetailTabs> = {};
export const Summary: StoryObj<typeof ConsultationDetailTabs> = {
	args: { active: "summary" },
};
