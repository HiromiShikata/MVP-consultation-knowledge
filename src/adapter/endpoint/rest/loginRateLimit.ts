export type RateLimitBinding = {
	limit: (options: { key: string }) => Promise<{ success: boolean }>;
};

export type LoginRateLimits = {
	loginIpUser?: RateLimitBinding;
	loginIp?: RateLimitBinding;
	disabledForLocalDevelopment?: boolean;
};

export class RateLimitUnavailableError extends Error {}

const isAllowed = async (
	binding: RateLimitBinding | undefined,
	key: string,
	disabledForLocalDevelopment: boolean,
): Promise<boolean> => {
	if (binding === undefined) {
		if (disabledForLocalDevelopment) return true;
		throw new RateLimitUnavailableError();
	}
	return (await binding.limit({ key })).success;
};

export const allowLoginAttempt = async (
	limits: LoginRateLimits | undefined,
	clientAddress: string,
	email: string,
): Promise<boolean> => {
	const disabled = limits?.disabledForLocalDevelopment === true;
	const [ipAllowed, ipUserAllowed] = await Promise.all([
		isAllowed(limits?.loginIp, clientAddress, disabled),
		isAllowed(
			limits?.loginIpUser,
			JSON.stringify([clientAddress, email]),
			disabled,
		),
	]);
	return ipAllowed && ipUserAllowed;
};
