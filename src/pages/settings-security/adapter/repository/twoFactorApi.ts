import { apiRequest } from "../../../../adapter/repository/http/apiRequest";

export type TwoFactorStatus = {
	enabled: boolean;
	backupCodesRemaining: number;
};

export const getTwoFactorStatus = () =>
	apiRequest<TwoFactorStatus>("/me/two-factor");

export const setupTwoFactor = () =>
	apiRequest<{ otpAuthUri: string }>("/me/two-factor/setup", {
		method: "POST",
	});

export const enableTwoFactor = (code: string) =>
	apiRequest<{ backupCodes: string[] }>("/me/two-factor/enable", {
		method: "POST",
		body: JSON.stringify({ code }),
	});

export const disableTwoFactor = (input: { password: string; code: string }) =>
	apiRequest<{ ok: true }>("/me/two-factor/disable", {
		method: "POST",
		body: JSON.stringify(input),
	});
