import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PLACEHOLDER_DATABASE_ID = "replace-with-d1-database-id";
export const D1_DATABASE_NAME = "mvp-consultation-knowledge-apac";
const DATABASE_ID_LINE =
	/^database_id\s*=\s*"replace-with-d1-database-id"\s*$/m;

// Returns the D1 database ID from the environment, or throws before anything is written or run.
export function databaseIdFrom(env) {
	const id = (env.D1_DATABASE_ID ?? "").trim();
	if (id === "")
		throw new Error("D1_DATABASE_ID is not set; nothing was deployed");
	if (id === PLACEHOLDER_DATABASE_ID)
		throw new Error("D1_DATABASE_ID is the placeholder; nothing was deployed");
	return id;
}

// The production text with the placeholder database_id replaced by the real ID.
export function temporaryConfigText(productionText, databaseId) {
	if (!DATABASE_ID_LINE.test(productionText))
		throw new Error(
			"the production configuration has no placeholder database_id line",
		);
	return productionText.replace(
		DATABASE_ID_LINE,
		`database_id = "${databaseId}"`,
	);
}

// The ordered steps. A step runs only when every earlier step exited 0.
export function deployProductionSteps(configPath) {
	return [
		{ command: "vite", args: ["build"] },
		{
			command: "wrangler",
			args: [
				"--config",
				configPath,
				"d1",
				"migrations",
				"apply",
				D1_DATABASE_NAME,
				"--remote",
			],
		},
		{ command: "wrangler", args: ["--config", configPath, "deploy"] },
	];
}

// Injected: readText(), writeText(path, text), removeFile(path), run(command, args) -> exit status.
export function runDeployProduction({
	env,
	configPath,
	readText,
	writeText,
	removeFile,
	run,
}) {
	const databaseId = databaseIdFrom(env);
	const text = temporaryConfigText(readText(), databaseId);
	writeText(configPath, text);
	try {
		for (const step of deployProductionSteps(configPath)) {
			const status = run(step.command, step.args);
			if (status !== 0)
				throw new Error(
					`${step.command} ${step.args.join(" ").replace(configPath, "<temporary config>")} exited ${status}; the Worker was not deployed`,
				);
		}
	} finally {
		removeFile(configPath);
	}
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const main = () => {
	const productionPath = resolve(root, "wrangler.production.toml");
	const configPath = resolve(root, ".wrangler.deploy.toml");
	try {
		runDeployProduction({
			env: process.env,
			configPath,
			readText: () => readFileSync(productionPath, "utf8"),
			writeText: (path, text) => writeFileSync(path, text),
			removeFile: (path) => rmSync(path, { force: true }),
			run: (command, args) => {
				const result = spawnSync("npx", ["--no-install", command, ...args], {
					cwd: root,
					stdio: "inherit",
				});
				return result.status ?? 1;
			},
		});
		console.log("deploy:production finished");
	} catch (error) {
		console.error(`deploy:production failed: ${error.message}`);
		process.exitCode = 1;
	}
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	main();
