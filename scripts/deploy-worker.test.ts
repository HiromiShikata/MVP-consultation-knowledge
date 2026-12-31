import { describe, expect, it } from "vitest";
import { deployCommands, deployWorker } from "./deploy-worker.mjs";

type Run = (command: string[]) => number;

const recordingRun = (statusOf: (command: string[]) => number) => {
	const calls: string[][] = [];
	const run: Run = (command) => {
		calls.push(command);
		return statusOf(command);
	};
	return { calls, run };
};

describe("deployWorker", () => {
	it("applies the remote D1 migrations before deploying the Worker", () => {
		const { calls, run } = recordingRun(() => 0);
		deployWorker(run, "example-database");
		expect(calls).toEqual([
			[
				"npx",
				"wrangler",
				"d1",
				"migrations",
				"apply",
				"example-database",
				"--remote",
			],
			["npx", "wrangler", "deploy"],
		]);
	});

	it.each([1, 2, 127])(
		"does not deploy the Worker when the migration exits %i",
		(status) => {
			const { calls, run } = recordingRun((command) =>
				command.includes("migrations") ? status : 0,
			);
			expect(() => deployWorker(run, "example-database")).toThrow(
				`exited ${status}; deploy stopped`,
			);
			expect(calls).toHaveLength(1);
			expect(calls[0]).toContain("migrations");
		},
	);

	it("does not deploy the Worker when the migration cannot start", () => {
		const calls: string[][] = [];
		const run: Run = (command) => {
			calls.push(command);
			if (command.includes("migrations")) throw new Error("spawn failed");
			return 0;
		};
		expect(() => deployWorker(run, "example-database")).toThrow("spawn failed");
		expect(calls).toHaveLength(1);
	});

	it("names the database given by the caller in the migration command", () => {
		expect(deployCommands("example-database")[0]).toContain("example-database");
	});
});
