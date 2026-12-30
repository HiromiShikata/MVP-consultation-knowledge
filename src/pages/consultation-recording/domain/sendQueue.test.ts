import { describe, expect, it } from "vitest";
import {
	flushQueue,
	retryDelayMs,
	type QueuedItem,
	type QueueStore,
} from "./sendQueue";

const item = (kind: "audio" | "screen", sequence: number): QueuedItem => ({
	key: `${kind}:${sequence}`,
	kind,
	sequence,
	offsetMs: 0,
	bytes: new Uint8Array([sequence]),
});

function memoryStore(initial: QueuedItem[]) {
	const rows = new Map(initial.map((row) => [row.key, row]));
	const store: QueueStore = {
		list: async () => [...rows.values()],
		remove: async (key) => {
			rows.delete(key);
		},
	};
	return { store, rows };
}

describe("flushQueue", () => {
	it("sends every item in sequence order and removes the sent ones", async () => {
		const { store, rows } = memoryStore([item("audio", 2), item("audio", 1)]);
		const order: string[] = [];
		const result = await flushQueue(store, async (queued) => {
			order.push(queued.key);
		});
		expect(order).toEqual(["audio:1", "audio:2"]);
		expect(result.sent.map((row) => row.key)).toEqual(["audio:1", "audio:2"]);
		expect(rows.size).toBe(0);
	});

	it("keeps the failed item in the queue and reports its message", async () => {
		const { store, rows } = memoryStore([
			item("audio", 1),
			item("audio", 2),
			item("screen", 1),
		]);
		const result = await flushQueue(store, async (queued) => {
			if (queued.key === "audio:1") throw new Error("network down");
		});
		expect(result.failed.map((row) => [row.item.key, row.message])).toEqual([
			["audio:1", "network down"],
		]);
		expect([...rows.keys()]).toEqual(["audio:1"]);
		expect(result.sent.map((row) => row.key)).toEqual(["audio:2", "screen:1"]);
	});

	it.each([
		{ name: "an empty queue", items: [], expected: { sent: 0, failed: 0 } },
		{
			name: "a queue where every send fails",
			items: [item("audio", 1)],
			fail: true,
			expected: { sent: 0, failed: 1 },
		},
	])("reports the counts for $name", async ({ items, fail, expected }) => {
		const { store } = memoryStore(items);
		const result = await flushQueue(store, async () => {
			if (fail) throw new Error("fail");
		});
		expect({ sent: result.sent.length, failed: result.failed.length }).toEqual(
			expected,
		);
	});
});

describe("retryDelayMs", () => {
	it.each([
		{ failures: 1, expected: 1000 },
		{ failures: 2, expected: 2000 },
		{ failures: 4, expected: 8000 },
		{ failures: 10, expected: 30000 },
	])(
		"waits $expected ms after $failures failures",
		({ failures, expected }) => {
			expect(retryDelayMs(failures)).toBe(expected);
		},
	);
});
