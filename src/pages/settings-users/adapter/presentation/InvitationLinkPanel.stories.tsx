import type { Meta, StoryObj } from "@storybook/react-vite";
import InvitationLinkPanel from "./InvitationLinkPanel";

const meta: Meta<typeof InvitationLinkPanel> = {
	title: "SettingsUsers/InvitationLinkPanel",
	component: InvitationLinkPanel,
	args: {
		label: "招待リンク",
		url: "https://example.com/invitations/example-token",
	},
};

export default meta;

export const Default: StoryObj<typeof InvitationLinkPanel> = {};
