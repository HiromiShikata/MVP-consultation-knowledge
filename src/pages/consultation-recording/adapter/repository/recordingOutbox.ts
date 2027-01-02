import type { QueuedItem, QueueStore } from "../../domain/sendQueue";

const DATABASE_NAME = "consultation-recording-outbox";
const STORE_NAME = "items";

type StoredItem = QueuedItem & {
	recordingId: string;
	itemKey: string;
};

const storageKey = (recordingId: string, itemKey: string) =>
	`${recordingId}:${itemKey}`;

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE_NAME, 2);
		request.onupgradeneeded = (event) => {
			const oldVersion = event?.oldVersion ?? 0;
			if (oldVersion === 0) {
				request.result.createObjectStore(STORE_NAME, { keyPath: "key" });
				return;
			}
			if (oldVersion !== 1 || request.transaction === null) return;
			const store = request.transaction.objectStore(STORE_NAME);
			const cursorRequest = store.openCursor();
			cursorRequest.onsuccess = () => {
				const cursor = cursorRequest.result;
				if (cursor === null) return;
				const row = cursor.value as StoredItem;
				cursor.update({
					...row,
					key: storageKey(row.recordingId, row.key),
					itemKey: row.key,
				});
				cursor.continue();
			};
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () =>
			reject(request.error ?? new Error("outbox open failed"));
	});
}

function run<T>(
	mode: IDBTransactionMode,
	action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	return open().then(
		(database) =>
			new Promise<T>((resolve, reject) => {
				const transaction = database.transaction(STORE_NAME, mode);
				const request = action(transaction.objectStore(STORE_NAME));
				transaction.oncomplete = () => {
					database.close();
					resolve(request.result);
				};
				transaction.onerror = () => {
					database.close();
					reject(transaction.error ?? new Error("outbox transaction failed"));
				};
			}),
	);
}

export function createRecordingOutbox(recordingId: string): QueueStore & {
	put(item: QueuedItem): Promise<void>;
	count(): Promise<number>;
} {
	return {
		put: async (item) => {
			const row: StoredItem = {
				...item,
				key: storageKey(recordingId, item.key),
				recordingId,
				itemKey: item.key,
			};
			await run("readwrite", (store) => store.put(row));
		},
		list: async () => {
			const rows = await run<StoredItem[]>("readonly", (store) =>
				store.getAll(),
			);
			return rows
				.filter((row) => row.recordingId === recordingId)
				.map((row) => ({
					key: row.itemKey,
					kind: row.kind,
					sequence: row.sequence,
					offsetMs: row.offsetMs,
					bytes: row.bytes,
				}));
		},
		remove: async (key) => {
			await run("readwrite", (store) =>
				store.delete(storageKey(recordingId, key)),
			);
		},
		count: async () => {
			const rows = await run<StoredItem[]>("readonly", (store) =>
				store.getAll(),
			);
			return rows.filter((row) => row.recordingId === recordingId).length;
		},
	};
}
