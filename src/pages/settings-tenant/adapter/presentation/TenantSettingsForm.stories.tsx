import type { Meta, StoryObj } from "@storybook/react-vite";
import TenantSettingsForm from "./TenantSettingsForm";

const meta: Meta<typeof TenantSettingsForm> = {
	title: "SettingsTenant/TenantSettingsForm",
	component: TenantSettingsForm,
	args: {
		initial: {
			companyName: "勤怠サービス（見本）",
			industry: "勤怠クラウドサービス",
			retentionDays: 1095,
			minimumExperienceYears: 3,
		},
		busy: false,
		errorMessage: null,
		onSubmit: () => undefined,
	},
};

export default meta;

export const Default: StoryObj<typeof TenantSettingsForm> = {};
