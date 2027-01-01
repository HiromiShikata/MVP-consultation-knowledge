import TwoFactorSetupPanel from "./TwoFactorSetupPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TwoFactorSetupPanel,
	args: {
		secret: "JBSWY3DPEHPK3PXP",
		errorMessage: null,
		onEnable: () => undefined,
	},
};
export default meta;
export const Default = {};
export const WithError = {
	args: { errorMessage: "認証コードが正しくありません" },
};
