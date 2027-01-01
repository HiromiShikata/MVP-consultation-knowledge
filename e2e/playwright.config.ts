import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

const externalBaseURL = process.env.BASE_URL;
const repositoryRoot = process.cwd();

const uiProject = {
	name: "ui",
	testDir: "./acceptance",
	testMatch: /ui-.*\.spec\.ts$/,
	use: {
		browserName: "chromium" as const,
		launchOptions: {
			args: [
				"--use-fake-device-for-media-stream",
				"--use-fake-ui-for-media-stream",
				"--auto-select-desktop-capture-source=Entire screen",
			],
		},
	},
};

const apiProject = {
	name: "api",
	testDir: "./backend/acceptance",
	testMatch: /api-.*\.spec\.ts$/,
};

const portOf = (name: string, fallback: number): number =>
	Number(process.env[name] ?? fallback);

const fakeExternalPort = portOf("E2E_FAKE_EXTERNAL_PORT", 18812);
const offPort = portOf("E2E_OFF_PORT", 18811);
const onPort = portOf("E2E_ON_PORT", 18813);
const fakeExternalURL = `http://127.0.0.1:${fakeExternalPort}`;
const offURL = `http://127.0.0.1:${offPort}`;
const onURL = `http://127.0.0.1:${onPort}`;
const seedPassword =
	process.env.KNOWLEDGE_SEED_PASSWORD ?? `e2e-${crypto.randomUUID()}`;
process.env.KNOWLEDGE_SEED_PASSWORD = seedPassword;

const localConfig = (): PlaywrightTestConfig => {
	const offPersist = mkdtempSync(join(tmpdir(), "knowledge-e2e-off-"));
	const onPersist = mkdtempSync(join(tmpdir(), "knowledge-e2e-on-"));
	const workerEnvironment = {
		KNOWLEDGE_SEED_PASSWORD: seedPassword,
		E2E_FAKE_EXTERNAL_URL: fakeExternalURL,
	};
	return {
		use: { baseURL: offURL },
		projects: [
			{
				name: "paid-sign-up-off",
				testMatch: /paid-sign-up\/ui-paid-sign-up-off\.spec\.ts$/,
				use: {
					browserName: "chromium",
					baseURL: offURL,
				},
			},
			{
				name: "paid-sign-up-on",
				testMatch: /paid-sign-up\/ui-.*-on\.spec\.ts$/,
				use: {
					browserName: "chromium",
					baseURL: onURL,
				},
			},
			{
				name: "account-settings-on",
				testMatch: /account-settings\/ui-.*\.spec\.ts$/,
				use: {
					browserName: "chromium",
					baseURL: onURL,
				},
			},
		],
		webServer: [
			{
				command: "node scripts/e2e-fake-external.mjs",
				url: `${fakeExternalURL}/__mails`,
				reuseExistingServer: process.env.E2E_REUSE_SERVERS === "1",
				timeout: 120000,
				cwd: repositoryRoot,
				env: { FAKE_EXTERNAL_PORT: String(fakeExternalPort) },
			},
			{
				command:
					"node scripts/e2e-prepare-local-database.mjs && node scripts/e2e-local-server.mjs",
				cwd: repositoryRoot,
				url: `${offURL}/login`,
				reuseExistingServer: process.env.E2E_REUSE_SERVERS === "1",
				timeout: 600000,
				env: {
					...workerEnvironment,
					KNOWLEDGE_PERSIST_TO: offPersist,
					E2E_PERSIST_TO: offPersist,
					E2E_WORKER_PORT: String(offPort),
				},
			},
			{
				command:
					"node scripts/e2e-prepare-local-database.mjs && node scripts/e2e-local-server.mjs",
				cwd: repositoryRoot,
				url: `${onURL}/login`,
				reuseExistingServer: process.env.E2E_REUSE_SERVERS === "1",
				timeout: 600000,
				env: {
					...workerEnvironment,
					KNOWLEDGE_PERSIST_TO: onPersist,
					E2E_PERSIST_TO: onPersist,
					E2E_WORKER_PORT: String(onPort),
					E2E_PAID_SIGN_UP_ENABLED: "true",
				},
			},
		],
	};
};

const externalConfig = (baseURL: string): PlaywrightTestConfig => ({
	use: { baseURL },
	projects: [apiProject, uiProject],
});

const shared: PlaywrightTestConfig = {
	fullyParallel: false,
	workers: 1,
	reporter: [["list"]],
	timeout: 180000,
	expect: { timeout: 30000 },
};

export default defineConfig({
	...shared,
	...(externalBaseURL === undefined
		? localConfig()
		: externalConfig(externalBaseURL)),
});
