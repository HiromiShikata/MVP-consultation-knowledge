import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const DATABASE_NAME = "knowledge-foundation";

export const deployCommands = (databaseName) => [
	["npx", "wrangler", "d1", "migrations", "apply", databaseName, "--remote"],
	["npx", "wrangler", "deploy"],
];

export const deployWorker = (run, databaseName = DATABASE_NAME) => {
	for (const command of deployCommands(databaseName)) {
		const status = run(command);
		if (status !== 0)
			throw new Error(`${command.join(" ")} exited ${status}; deploy stopped`);
	}
};

const runCommand = (command) => {
	const result = spawnSync(command[0], command.slice(1), { stdio: "inherit" });
	return result.status ?? 1;
};

if (import.meta.url === pathToFileURL(process.argv[1]).href)
	deployWorker(runCommand);
