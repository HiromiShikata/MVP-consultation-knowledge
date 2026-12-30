import type { Meta, StoryObj } from "@storybook/react-vite";
import UserCsvImportForm from "./UserCsvImportForm";

const meta: Meta<typeof UserCsvImportForm> = {
	title: "SettingsUsers/UserCsvImportForm",
	component: UserCsvImportForm,
	args: {
		busy: false,
		errorMessage: null,
		lineErrors: [],
		result: null,
		invitationUrlOf: (path: string) => `https://example.com${path}`,
		onSubmit: () => undefined,
	},
};

export default meta;

export const Default: StoryObj<typeof UserCsvImportForm> = {};

export const WithLineErrors: StoryObj<typeof UserCsvImportForm> = {
	args: {
		lineErrors: [{ line: 2, message: "メールの形相談が正しくありません" }],
	},
};

export const Imported: StoryObj<typeof UserCsvImportForm> = {
	args: {
		result: {
			createdCount: 1,
			updatedCount: 0,
			invitationPaths: [
				{
					email: "hanako@example.com",
					invitationPath: "/invitations/example-token",
				},
			],
		},
	},
};
