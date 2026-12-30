export type QueuedItem = {
	key: string;
	kind: "audio" | "screen";
	sequence: number;
	offsetMs: number;
	bytes: Uint8Array;
};

export type QueueStore = {
	list(): Promise<QueuedItem[]>;
	remove(key: string): Promise<void>;
};

export type QueueSender = (item: QueuedItem) => Promise<void>;

export type FlushResult = {
	sent: QueuedItem[];
	failed: { item: QueuedItem; message: string }[];
};

export async function flushQueue(
	store: QueueStore,
	send: QueueSender,
): Promise<FlushResult> {
	const result: FlushResult = { sent: [], failed: [] };
	const items = await store.list();
	const ordered = [...items].sort(
		(left, right) =>
			left.kind.localeCompare(right.kind) || left.sequence - right.sequence,
	);
	for (const item of ordered) {
		try {
			await send(item);
		} catch (error) {
			result.failed.push({
				item,
				message: error instanceof Error ? error.message : String(error),
			});
			continue;
		}
		await store.remove(item.key);
		result.sent.push(item);
	}
	return result;
}

export function retryDelayMs(consecutiveFailures: number): number {
	return Math.min(30000, 1000 * 2 ** Math.max(0, consecutiveFailures - 1));
}
