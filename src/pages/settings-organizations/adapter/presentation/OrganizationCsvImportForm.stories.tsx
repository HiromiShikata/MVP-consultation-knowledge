import type { Meta, StoryObj } from "@storybook/react-vite";
import OrganizationCsvImportForm from "./OrganizationCsvImportForm";

const meta: Meta<typeof OrganizationCsvImportForm> = {
	title: "SettingsOrganizations/OrganizationCsvImportForm",
	component: OrganizationCsvImportForm,
	args: {
		busy: false,
		errorMessage: null,
		result: null,
		onSubmit: () => undefined,
	},
};

export default meta;

export const Default: StoryObj<typeof OrganizationCsvImportForm> = {};

export const WithErrors: StoryObj<typeof OrganizationCsvImportForm> = {
	args: {
		result: {
			ok: false,
			importedCount: 0,
			errors: [{ line: 3, message: "親の組織が見つかりません" }],
		},
	},
};
