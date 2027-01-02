export type PasswordResetLinkValues = { email: string; code: string };

/** Reads the email and code that the reset mail puts after the # of the link. */
export function passwordResetLinkValues(
	hash: string,
): PasswordResetLinkValues | null {
	const params = new URLSearchParams(hash.replace(/^#/, ""));
	const email = params.get("email");
	const code = params.get("code");
	if (email === null || code === null) return null;
	return { email, code };
}
