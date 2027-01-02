import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	optionalDeployVariableNames,
	paidSignUpRequiredDeployVariableNames,
	paidSignUpSwitchName,
	requiredDeploySecretNames,
	requiredDeployVariableNames,
} from "./required-worker-environment.mjs";

const cloudflareApiBase = "https://api.cloudflare.com/client/v4";
const requiredCredentialVariables = [
	"CLOUDFLARE_API_TOKEN",
	"CLOUDFLARE_ACCOUNT_ID",
];
const productionHeader = "[env.production]";
const productionVarsHeader = "[env.production.vars]";
const workerNotDeployedCode = 10007;

export function tomlSections(toml) {
	const sections = [];
	let current = { header: "", body: [] };
	for (const line of toml.split("\n")) {
		if (/^\[\[?[^\]]+\]\]?\s*$/.test(line)) {
			sections.push(current);
			current = { header: line.trim(), body: [] };
		} else current.body.push(line);
	}
	sections.push(current);
	return sections;
}

const stringValueOf = (body, key) => {
	const match = new RegExp(
		`^${key}\\s*=\\s*"((?:\\\\.|[^"\\\\])*)"\\s*$`,
		"m",
	).exec(body);
	return match ? match[1] : null;
};

export function productionWorkerNameOf(wranglerToml) {
	const section = tomlSections(wranglerToml).find(
		(item) => item.header === productionHeader,
	);
	const name = section ? stringValueOf(section.body.join("\n"), "name") : null;
	if (!name)
		throw new Error("wrangler.toml has no name under [env.production]");
	return name;
}

export function productionCustomDomainOf(wranglerToml) {
	const section = tomlSections(wranglerToml).find(
		(item) => item.header === productionHeader,
	);
	const match =
		/^routes\s*=\s*\[\s*\{\s*pattern\s*=\s*"([^"]+)"\s*,\s*custom_domain\s*=\s*true\s*\}\s*\]/m.exec(
			section ? section.body.join("\n") : "",
		);
	return match?.[1] ?? null;
}

export function productionVariablesOf(wranglerToml) {
	const section = tomlSections(wranglerToml).find(
		(item) => item.header === productionVarsHeader,
	);
	const values = {};
	for (const line of section ? section.body : []) {
		const item = /^([A-Z0-9_]+)\s*=\s*"((?:\\.|[^"\\])*)"\s*$/.exec(line);
		if (item)
			values[item[1]] = item[2]
				.replaceAll('\\"', '"')
				.replaceAll("\\\\", "\\")
				.replaceAll("\\n", "\n")
				.replaceAll("\\r", "\r");
	}
	return values;
}

export function productionBindingNamesOf(wranglerToml) {
	return tomlSections(wranglerToml)
		.filter((item) => item.header.includes("env.production."))
		.map((item) => stringValueOf(item.body.join("\n"), "binding"))
		.filter((name) => name !== null);
}

const paidSignUpValues = ["", "true", "1", "false", "0", "invited"];

export function productionEnvironmentFindings({
	secretNames = [],
	deployVariables = {},
	bindingNames = [],
	customDomain = null,
}) {
	const switchValue = deployVariables[paidSignUpSwitchName];
	const invalid = [];
	if (switchValue !== undefined && !paidSignUpValues.includes(switchValue))
		invalid.push(paidSignUpSwitchName);
	const paidSignUpEnabled = ["true", "1", "invited"].includes(switchValue);
	const missing = [
		...requiredDeployVariableNames,
		...(paidSignUpEnabled ? paidSignUpRequiredDeployVariableNames : []),
	].filter((name) => !deployVariables[name]);
	missing.push(
		...requiredDeploySecretNames(
			switchValue === "invited" ? "invited" : paidSignUpEnabled,
		).filter((name) => !secretNames.includes(name)),
	);
	for (const name of ["DB", "OBJECTS", "AI"])
		if (!bindingNames.includes(name)) missing.push(`binding:${name}`);
	if (paidSignUpEnabled && !bindingNames.includes("EVIDENCE_VECTORS"))
		missing.push("binding:EVIDENCE_VECTORS");
	const conflicting = [
		...requiredDeployVariableNames,
		...optionalDeployVariableNames,
	].filter((name) => secretNames.includes(name));
	const excluding = Number(deployVariables.PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN);
	const including = Number(deployVariables.PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN);
	for (const name of [
		"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
		"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
		"PAID_PLAN_MONTHLY_RECORDING_MINUTES",
		"PAID_PLAN_MONTHLY_QUESTION_COUNT",
	])
		if (deployVariables[name] && !/^[1-9]\d*$/.test(deployVariables[name]))
			invalid.push(name);
	if (
		/^[1-9]\d*$/.test(
			deployVariables.PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN ?? "",
		) &&
		/^[1-9]\d*$/.test(
			deployVariables.PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN ?? "",
		) &&
		including < excluding
	)
		invalid.push("PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN");
	if (
		customDomain &&
		deployVariables.APP_BASE_URL !== `https://${customDomain}`
	)
		invalid.push("APP_BASE_URL");
	if (deployVariables.NODE_ENV !== "production") invalid.push("NODE_ENV");
	if (deployVariables.AI_MODE !== "workersAi") invalid.push("AI_MODE");
	return { paidSignUpEnabled, missing, conflicting, invalid };
}

const cloudflareGet = async (fetchFunction, token, path) => {
	const response = await fetchFunction(`${cloudflareApiBase}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	if (response.ok) return (await response.json()).result;
	if (response.status === 404) {
		const body = await response.json().catch(() => null);
		if (body?.errors?.some((error) => error.code === workerNotDeployedCode))
			return null;
	}
	throw new Error(
		`Cloudflare API ${path} failed with status ${response.status}`,
	);
};

export async function readRegisteredSecrets({
	fetchFunction,
	token,
	accountId,
	scriptName,
}) {
	const secrets = await cloudflareGet(
		fetchFunction,
		token,
		`/accounts/${accountId}/workers/scripts/${scriptName}/secrets`,
	);
	return (secrets ?? []).map((secret) => secret.name);
}

const main = async (argv, environment) => {
	const [wranglerTomlPath] = argv.slice(2);
	if (!wranglerTomlPath) {
		console.error(
			"Usage: node scripts/check-production-environment.mjs <wrangler.toml>",
		);
		return 2;
	}
	const missingCredentials = requiredCredentialVariables.filter(
		(name) => !environment[name],
	);
	if (missingCredentials.length > 0) {
		console.error(`Missing required values: ${missingCredentials.join(", ")}`);
		return 1;
	}
	const toml = readFileSync(wranglerTomlPath, "utf8");
	const scriptName = productionWorkerNameOf(toml);
	const secretNames = await readRegisteredSecrets({
		fetchFunction: fetch,
		token: environment.CLOUDFLARE_API_TOKEN,
		accountId: environment.CLOUDFLARE_ACCOUNT_ID,
		scriptName,
	});
	const findings = productionEnvironmentFindings({
		secretNames,
		deployVariables: productionVariablesOf(toml),
		bindingNames: productionBindingNamesOf(toml),
		customDomain: productionCustomDomainOf(toml),
	});
	if (
		findings.missing.length ||
		findings.conflicting.length ||
		findings.invalid.length
	) {
		console.error(
			`Production Worker ${scriptName} configuration errors: missing=${findings.missing.join(",")}; conflicting=${findings.conflicting.join(",")}; invalid=${findings.invalid.join(",")}`,
		);
		return 1;
	}
	console.log(
		`Production Worker ${scriptName} registers every required value (paid sign-up ${findings.paidSignUpEnabled ? "on" : "off"}).`,
	);
	return 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exitCode = await main(process.argv, process.env);
}
