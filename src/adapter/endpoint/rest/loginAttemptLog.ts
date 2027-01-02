export type LoginAttemptLogEvent =
	"loginFailed" | "loginRateLimited" | "loginUnavailable";

export type LoginAttemptLogReason =
	| "invalidCredentials"
	| "tenantStopped"
	| "userSuspended"
	| "tooManyLoginAttempts"
	| "clientAddressUnavailable"
	| "loginRateLimitUnavailable";

export type LoginAttemptLogEntry = {
	at: string;
	event: LoginAttemptLogEvent;
	clientAddress: string | null;
	userId: string | null;
	tenantId: string | null;
	reason: LoginAttemptLogReason;
};

export const formatLoginAttemptLog = (entry: LoginAttemptLogEntry): string =>
	JSON.stringify({
		at: entry.at,
		event: entry.event,
		clientAddress: entry.clientAddress,
		userId: entry.userId,
		tenantId: entry.tenantId,
		reason: entry.reason,
	});

export const logLoginAttempt = (entry: LoginAttemptLogEntry): void => {
	console.log(formatLoginAttemptLog(entry));
};
