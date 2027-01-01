export const alwaysRequiredEnvironmentNames = Object.freeze([
	"SECRET_ENCRYPTION_KEY",
	"CODE_HASH_KEY",
	"SES_REGION",
	"SES_ACCESS_KEY_ID",
	"SES_SECRET_ACCESS_KEY",
	"MAIL_FROM_ADDRESS",
	"OPERATOR_EMAIL",
]);
export const paidSignUpRequiredEnvironmentNames = Object.freeze([
	"APP_BASE_URL",
	"STRIPE_SECRET_KEY",
	"STRIPE_WEBHOOK_SECRET",
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_RECORDING_MINUTES",
	"PAID_PLAN_MONTHLY_QUESTION_COUNT",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
]);
export const paidSignUpRequiredAiEnvironmentNames = Object.freeze([
	"AI_DAILY_NEURON_LIMIT",
]);
export const paidSignUpInvitedSecretName = "PAID_SIGN_UP_INVITED_EMAILS";
export const requiredDeployVariableNames = Object.freeze([
	"APP_BASE_URL",
	"SES_REGION",
	"MAIL_FROM_ADDRESS",
	"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
	"PAID_PLAN_MONTHLY_RECORDING_MINUTES",
	"PAID_PLAN_MONTHLY_QUESTION_COUNT",
	"PAID_PLAN_STRIPE_PRICE_ID",
	"PAID_PLAN_STRIPE_TAX_RATE_ID",
]);
export const paidSignUpRequiredDeployVariableNames = Object.freeze([
	"AI_DAILY_NEURON_LIMIT",
	"CLOUDFLARE_VECTORIZE_INDEX_NAME",
]);
export const optionalDeployVariableNames = Object.freeze([
	"PAID_SIGN_UP_ENABLED",
]);
export const paidSignUpSwitchName = "PAID_SIGN_UP_ENABLED";
// Same rule as the worker (src/adapter/config/paidSignUpConfig.ts): only true, 1 and invited enable sign-up.
export const paidSignUpModeOf = (value) => {
	if (value === true || value === "true" || value === "1") return "true";
	if (value === "invited") return "invited";
	return null;
};
export const requiredDeploySecretNames = (paidSignUpEnabled) => {
	const mode = paidSignUpModeOf(paidSignUpEnabled);
	return mode !== null
		? [
				"SECRET_ENCRYPTION_KEY",
				"CODE_HASH_KEY",
				"SES_ACCESS_KEY_ID",
				"SES_SECRET_ACCESS_KEY",
				"OPERATOR_EMAIL",
				"STRIPE_SECRET_KEY",
				"STRIPE_WEBHOOK_SECRET",
				...(mode === "invited" ? [paidSignUpInvitedSecretName] : []),
			]
		: [];
};
export function missingRequiredEnvironmentNames({
	registeredNames,
	paidSignUpEnabled,
}) {
	const mode = paidSignUpModeOf(paidSignUpEnabled);
	const required =
		mode !== null
			? [
					...alwaysRequiredEnvironmentNames,
					...paidSignUpRequiredEnvironmentNames,
					...paidSignUpRequiredAiEnvironmentNames,
					...(mode === "invited" ? [paidSignUpInvitedSecretName] : []),
				]
			: [];
	const registered = new Set(registeredNames);
	return required.filter((name) => !registered.has(name));
}
