import { beforeEach, describe, expect, it } from "vitest";
import type { QueuedItem } from "../../domain/sendQueue";
import { createRecordingOutbox } from "./recordingOutbox";

const rows = new Map<string, Record<string, unknown>>();
beforeEach(() => {
	rows.clear();
	(globalThis as { indexedDB?: IDBFactory }).indexedDB = {
		open: () => {
			const request = {
				result: {
					createObjectStore: () => undefined,
					transaction: () => {
						const transaction = {
							oncomplete: null as (() => void) | null,
							onerror: null as (() => void) | null,
							objectStore: () => ({
								put: (row: Record<string, unknown>) => {
									rows.set(row.key as string, row);
									return { result: undefined };
								},
								getAll: () => ({ result: [...rows.values()] }),
								delete: (key: string) => {
									rows.delete(key);
									return { result: undefined };
								},
							}),
						};
						queueMicrotask(() => transaction.oncomplete?.());
						return transaction;
					},
					close: () => undefined,
				},
				onupgradeneeded: null as (() => void) | null,
				onsuccess: null as (() => void) | null,
				onerror: null as (() => void) | null,
			};
			queueMicrotask(() => {
				request.onupgradeneeded?.();
				request.onsuccess?.();
			});
			return request;
		},
	} as unknown as IDBFactory;
});
const item = (sequence: number): QueuedItem => ({
	key: `audio:${sequence}`,
	kind: "audio",
	sequence,
	offsetMs: 0,
	bytes: new Uint8Array([sequence]),
});

describe("recording outboxes", () => {
	it("keeps identical sequence keys isolated by recording", async () => {
		const first = createRecordingOutbox("recording-a");
		const second = createRecordingOutbox("recording-b");
		await first.put(item(1));
		await second.put(item(1));
		expect(await first.list()).toEqual([item(1)]);
		expect(await second.list()).toEqual([item(1)]);
	});
});
