import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const permissiveLicenses = new Set([
	"0BSD",
	"Apache-2.0",
	"BSD-2-Clause",
	"BSD-3-Clause",
	"BlueOak-1.0.0",
	"CC0-1.0",
	"ISC",
	"MIT",
	"Unlicense",
]);

const isPermissiveTerm = (term) => permissiveLicenses.has(term.trim());

export function isPermissiveLicense(expression) {
	if (!expression) return false;
	return expression
		.replace(/[()]/g, "")
		.split(/\s+OR\s+/)
		.some((alternative) =>
			alternative.split(/\s+AND\s+/).every(isPermissiveTerm),
		);
}

export function classifyDependencies(entries) {
	const production = [];
	const developmentOnly = [];
	for (const entry of entries) {
		if (isPermissiveLicense(entry.license)) continue;
		(entry.dev ? developmentOnly : production).push(entry);
	}
	return { production, developmentOnly };
}

export function dependencyEntriesOf(lockfile) {
	return Object.entries(lockfile.packages ?? {})
		.filter(([path]) => path !== "")
		.map(([path, value]) => ({
			path,
			dev: value.dev === true,
			license: typeof value.license === "string" ? value.license : null,
		}));
}

const main = () => {
	const root = fileURLToPath(new URL("..", import.meta.url));
	const lockfile = JSON.parse(
		readFileSync(join(root, "package-lock.json"), "utf8"),
	);
	const { production, developmentOnly } = classifyDependencies(
		dependencyEntriesOf(lockfile),
	);
	for (const entry of developmentOnly)
		console.log(
			`development-only copyleft or unknown: ${entry.path} (${entry.license ?? "no license field"})`,
		);
	if (production.length > 0) {
		for (const entry of production)
			console.error(
				`copyleft or unknown license in a shipped dependency: ${entry.path} (${entry.license ?? "no license field"})`,
			);
		return 1;
	}
	console.log("No copyleft or unknown license in the shipped dependencies.");
	return 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exitCode = main();
}
