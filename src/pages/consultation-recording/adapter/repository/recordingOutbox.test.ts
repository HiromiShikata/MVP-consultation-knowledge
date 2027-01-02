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

	it("preserves legacy rows while migrating the outbox", async () => {
		const legacy = {
			key: "audio:1",
			kind: "audio",
			sequence: 1,
			offsetMs: 0,
			bytes: new Uint8Array([1]),
		};
		rows.set(legacy.key, legacy);
		let upgrade = true;
		(globalThis as { indexedDB?: IDBFactory }).indexedDB = {
			open: () => {
				let failed = false;
				const request = {
					result: {
						createObjectStore: () => undefined,
						transaction: () => {
							const transaction = {
								oncomplete: null as (() => void) | null,
								onerror: null as (() => void) | null,
								objectStore: () => store,
							};
							queueMicrotask(() => {
								if (failed) transaction.onerror?.();
								else transaction.oncomplete?.();
							});
							return transaction;
						},
						close: () => undefined,
					},
					transaction: undefined as unknown,
					onupgradeneeded: null as
						| ((event: { oldVersion: number }) => void)
						| null,
					onsuccess: null as (() => void) | null,
					onerror: null as (() => void) | null,
					error: null as Error | null,
				};
				const store = {
					openCursor: () => {
						const cursorRequest = {
							result: {
								value: [...rows.values()][0] ?? null,
								update: (value: Record<string, unknown>) => {
									const current = [...rows.values()][0];
									if (value.key !== current?.key) {
										const error = new Error("keyPath cannot be changed");
										error.name = "DataError";
										throw error;
									}
									rows.set(value.key as string, value);
								},
								continue: () => undefined,
							},
							onsuccess: null as (() => void) | null,
						};
						queueMicrotask(() => {
							try {
								cursorRequest.onsuccess?.();
							} catch (error) {
								failed = true;
								request.error = error as Error;
								request.onerror?.();
							}
						});
						return cursorRequest;
					},
					put: (row: Record<string, unknown>) => {
						rows.set(row.key as string, row);
						return { result: undefined };
					},
					delete: (key: string) => {
						rows.delete(key);
						return { result: undefined };
					},
					getAll: () => ({ result: [...rows.values()] }),
				};
				queueMicrotask(() => {
					if (!upgrade) {
						request.onsuccess?.();
						return;
					}
					request.transaction = {
						objectStore: () => store,
					} as unknown;
					request.onupgradeneeded?.({ oldVersion: 1 });
					upgrade = false;
					if (!failed) queueMicrotask(() => request.onsuccess?.());
				});
				return request;
			},
		} as unknown as IDBFactory;

		const outbox = createRecordingOutbox("rec-a");
		await expect(outbox.list()).resolves.toEqual([]);
		await outbox.put(item(2));
		expect(await outbox.list()).toEqual([item(2)]);
		expect(await createRecordingOutbox("rec-b").list()).toEqual([]);
		expect([...rows.values()]).toContainEqual(legacy);
		expect([...rows.values()]).toContainEqual(
			expect.objectContaining({ recordingId: "rec-a" }),
		);
	});
});
