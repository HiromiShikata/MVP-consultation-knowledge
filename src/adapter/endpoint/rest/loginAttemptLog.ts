export type LoginAttemptLogEvent = "loginFailed" | "loginRateLimited";

export type LoginAttemptLogReason =
	| "invalidCredentials"
	| "tenantStopped"
	| "userSuspended"
	| "tooManyLoginAttempts";

export type LoginAttemptLogEntry = {
	at: string;
	event: LoginAttemptLogEvent;
	clientAddress: string;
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
