import { apiRequest } from "../../../../adapter/repository/http/apiRequest";

export const requestPasswordReset = (email: string) =>
	apiRequest<{ ok: true }>("/password-reset", {
		method: "POST",
		body: JSON.stringify({ email }),
	});

export const confirmPasswordReset = (input: {
	email: string;
	code: string;
	newPassword: string;
}) =>
	apiRequest<{ ok: true }>("/password-reset/confirm", {
		method: "POST",
		body: JSON.stringify(input),
	});
