import { execFileSync } from "node:child_process";

const persistTo = process.env.KNOWLEDGE_PERSIST_TO;
if (persistTo === undefined || persistTo === "")
	throw new Error("KNOWLEDGE_PERSIST_TO is required");

execFileSync(
	"npx",
	[
		"wrangler",
		"d1",
		"migrations",
		"apply",
		"knowledge-foundation",
		"--local",
		"--persist-to",
		persistTo,
	],
	{ stdio: "inherit" },
);

execFileSync(process.execPath, ["scripts/seed.mjs"], {
	stdio: "inherit",
	env: process.env,
});
