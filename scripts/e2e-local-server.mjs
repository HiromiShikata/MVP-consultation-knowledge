import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unstable_startWorker as startWorker } from "wrangler";

const required = (name) => {
	const value = process.env[name];
	if (value === undefined || value === "")
		throw new Error(`${name} is required`);
	return value;
};

const port = Number(required("E2E_WORKER_PORT"));
const fakeExternalBaseUrl = required("E2E_FAKE_EXTERNAL_URL");
const persistTo = required("E2E_PERSIST_TO");
const paidSignUpEnabled = process.env.E2E_PAID_SIGN_UP_ENABLED ?? "";
const appBaseUrl = `http://127.0.0.1:${port}`;

const externalHostOf = (hostname) => {
	if (hostname === "api.stripe.com") return "stripe";
	if (/^email\.[a-z0-9-]+\.amazonaws\.com$/.test(hostname)) return "ses";
	return null;
};

const outboundService = async (request) => {
	const incoming = new URL(request.url);
	if (externalHostOf(incoming.hostname) === null) {
		return new Response(
			`blocked outbound host in local e2e: ${incoming.hostname}`,
			{
				status: 502,
			},
		);
	}
	const target = new URL(
		`${incoming.pathname}${incoming.search}`,
		fakeExternalBaseUrl,
	);
	const body =
		request.method === "GET" || request.method === "HEAD"
			? undefined
			: await request.arrayBuffer();
	const headers = new Headers(request.headers);
	headers.delete("content-length");
	return fetch(target, {
		method: request.method,
		headers,
		body,
		redirect: "manual",
	});
};

const secretEncryptionKey = randomBytes(32).toString("base64url");
const codeHashKey = randomBytes(32).toString("base64url");

const bindings = {
	AI_MODE: "fixture",
	BOT_API_TOKEN: "e2e-bot-token",
	SECRET_ENCRYPTION_KEY: secretEncryptionKey,
	CODE_HASH_KEY: codeHashKey,
	MAIL_FROM_ADDRESS: "no-reply@example.com",
	OPERATOR_EMAIL: "operator@example.com",
	SES_REGION: "ap-northeast-1",
	SES_ACCESS_KEY_ID: "e2e-ses-access-key",
	SES_SECRET_ACCESS_KEY: "e2e-ses-secret-key",
	APP_BASE_URL: appBaseUrl,
	STRIPE_SECRET_KEY: "sk_test_e2e",
	STRIPE_WEBHOOK_SECRET: "whsec_e2e_placeholder",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "1000",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1100",
	PAID_PLAN_INCLUDED_MEETING_MINUTES: "600",
	PAID_PLAN_MONTHLY_RECORDING_MINUTES: "600",
	PAID_PLAN_MONTHLY_QUESTION_COUNT: "100",
	PAID_PLAN_STRIPE_PRICE_ID: "price_e2e_placeholder",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_e2e_placeholder",
	AI_DAILY_NEURON_LIMIT: "9000",
};
if (paidSignUpEnabled !== "") bindings.PAID_SIGN_UP_ENABLED = paidSignUpEnabled;

const envDirectory = mkdtempSync(join(tmpdir(), "knowledge-e2e-env-"));
const envFile = join(envDirectory, "local.vars");
writeFileSync(
	envFile,
	`${Object.entries(bindings)
		.map(([name, value]) => `${name}=${JSON.stringify(value)}`)
		.join("\n")}\n`,
);

const worker = await startWorker({
	name: "knowledge-foundation-e2e",
	config: "wrangler.toml",
	envFiles: [envFile],
	dev: {
		server: { port },
		inspector: false,
		persist: persistTo,
		outboundService,
		logLevel: "warn",
	},
});

await worker.ready;
process.stdout.write(`e2e worker ready at ${appBaseUrl}\n`);

const stop = async () => {
	await worker.dispose();
	process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
