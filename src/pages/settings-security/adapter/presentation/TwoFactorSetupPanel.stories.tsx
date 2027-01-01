import TwoFactorSetupPanel from "./TwoFactorSetupPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TwoFactorSetupPanel,
	args: {
		qrCodeDataUrl: null,
		secret: "JBSWY3DPEHPK3PXP",
		errorMessage: null,
		onEnable: () => undefined,
	},
};
export default meta;
export const Default = {};
export const WithQrCode = {
	args: {
		qrCodeDataUrl:
			"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
	},
};
export const WithError = {
	args: { errorMessage: "認証コードが正しくありません" },
};
