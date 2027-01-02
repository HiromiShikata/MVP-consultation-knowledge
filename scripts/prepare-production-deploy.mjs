import { readFileSync, writeFileSync } from "node:fs";
import {
	optionalDeployVariableNames,
	paidSignUpModeOf,
	paidSignUpRequiredDeployVariableNames,
	requiredDeployVariableNames,
} from "./required-worker-environment.mjs";

const placeholders = Object.freeze({
	CLOUDFLARE_WORKER_NAME: "REPLACE_WITH_WORKER_NAME_AT_DEPLOY",
	APP_DOMAIN: "REPLACE_WITH_APP_DOMAIN_AT_DEPLOY",
	CLOUDFLARE_D1_DATABASE_NAME: "REPLACE_WITH_D1_NAME_AT_DEPLOY",
	CLOUDFLARE_D1_DATABASE_ID: "REPLACE_WITH_D1_ID_AT_DEPLOY",
	CLOUDFLARE_R2_BUCKET_NAME: "REPLACE_WITH_R2_BUCKET_AT_DEPLOY",
});
const fixedVariables = [
	["NODE_ENV", "production"],
	["AI_MODE", "workersAi"],
];
const requiredPlaceholderValues = Object.keys(placeholders);
const vectorizeIndexPlaceholder = "REPLACE_WITH_VECTORIZE_INDEX_AT_DEPLOY";
// The EVIDENCE_VECTORS binding block; removed when paid sign-up is off and no index name is set.
const vectorizeBindingBlock =
	/^\[\[env\.production\.vectorize\]\]\n(?:[^\n]+\n)*/m;

const [wranglerTomlPath] = process.argv.slice(2);
if (!wranglerTomlPath) {
	console.error(
		"Usage: node scripts/prepare-production-deploy.mjs <wrangler.toml>",
	);
	process.exit(2);
}
const missing = [
	...requiredPlaceholderValues,
	"CLOUDFLARE_ACCOUNT_ID",
	...requiredDeployVariableNames,
].filter((name) => !process.env[name]);
if (missing.length) {
	console.error(`Missing required values: ${missing.join(", ")}`);
	process.exit(1);
}
const vectorizeIndexName = process.env.CLOUDFLARE_VECTORIZE_INDEX_NAME;
if (
	paidSignUpModeOf(process.env.PAID_SIGN_UP_ENABLED) !== null &&
	!vectorizeIndexName
) {
	console.error("Missing required values: CLOUDFLARE_VECTORIZE_INDEX_NAME");
	process.exit(1);
}
const configuration = readFileSync(wranglerTomlPath, "utf8");
for (const placeholder of Object.values(placeholders))
	if (!configuration.includes(placeholder)) {
		console.error(`${wranglerTomlPath} does not contain ${placeholder}`);
		process.exit(1);
	}
if (/^\[env\.production\.vars\]\s*$/m.test(configuration)) {
	console.error(
		"[env.production.vars] is already present; prepare once per checkout",
	);
	process.exit(1);
}
const appDomain = process.env.APP_DOMAIN;
if (!/^[a-z0-9.-]+$/.test(appDomain)) {
	console.error("APP_DOMAIN must be a bare host name");
	process.exit(1);
}
const variables = [
	...fixedVariables,
	["APP_BASE_URL", `https://${appDomain}`],
	...[
		...requiredDeployVariableNames,
		...optionalDeployVariableNames,
		...paidSignUpRequiredDeployVariableNames,
	]
		.filter((name) => name !== "APP_BASE_URL")
		.map((name) => [name, process.env[name]]),
].filter((entry) => entry[1]);

const tomlEscape = (value) =>
	`"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n").replaceAll("\r", "\\r")}"`;
let prepared = configuration;
for (const [name, placeholder] of Object.entries(placeholders))
	prepared = prepared.replaceAll(placeholder, () => process.env[name]);
prepared = vectorizeIndexName
	? prepared.replaceAll(vectorizeIndexPlaceholder, () => vectorizeIndexName)
	: prepared.replace(vectorizeBindingBlock, "");
const varsTable = `\n[env.production.vars]\n${variables
	.map(([name, value]) => `${name} = ${tomlEscape(value)}`)
	.join("\n")}\n`;
writeFileSync(wranglerTomlPath, `${prepared}${varsTable}`);
