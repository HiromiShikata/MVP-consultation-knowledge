import type { Meta, StoryObj } from "@storybook/react-vite";
import ConsentStartBar from "./ConsentStartBar";

const meta: Meta<typeof ConsentStartBar> = {
	title: "ConsultationConsent/ConsentStartBar",
	component: ConsentStartBar,
	args: {
		granted: 1,
		total: 3,
		canStart: false,
		hasDeclined: false,
		onStart: () => undefined,
	},
};

export default meta;
type Story = StoryObj<typeof ConsentStartBar>;

export const Waiting: Story = {};
export const Declined: Story = { args: { granted: 2, hasDeclined: true } };
export const Ready: Story = { args: { granted: 3, canStart: true } };
