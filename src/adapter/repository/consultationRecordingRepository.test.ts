import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ConsultationRecording } from "../../domain/consultation/types";
import {
	D1ConsultationRecordingRepository,
	R2ConsultationObjectStore,
} from "./consultationRecordingRepository";
import { createNodeSqliteDatabase } from "./d1/nodeSqliteDatabase";

const migration = (name: string) =>
	readFileSync(
		fileURLToPath(new URL(`../../../migrations/${name}`, import.meta.url)),
		"utf8",
	);

function openRepository() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(migration("0001_foundation.sql"));
	sqlite.exec(migration("0002_consultation.sql"));
	sqlite.exec(`
		INSERT INTO tenants (id, company_name, slug, created_at) VALUES ('tenant-1', '別会社', 'example', '2026-01-01T00:00:00.000Z');
		INSERT INTO organizations (id, tenant_id, name) VALUES ('organization-1', 'tenant-1', '本社');
		INSERT INTO users (id, tenant_id, name, email, organization_id, created_at) VALUES ('user-1', 'tenant-1', '例 太郎', 'taro@example.com', 'organization-1', '2026-01-01T00:00:00.000Z');
		INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at)
			VALUES ('consultation-1', 'tenant-1', 'organization-1', 'user-1', '開始時期・勤怠データ移行・価格相談', '2026-01-01T00:00:00.000Z', 'recording', 'user-1', '2026-01-01T00:00:00.000Z', '2029-01-01T00:00:00.000Z');
	`);
	return new D1ConsultationRecordingRepository(
		createNodeSqliteDatabase(sqlite),
	);
}

const recording: ConsultationRecording = {
	id: "recording-1",
	consultationId: "consultation-1",
	source: "live",
	status: "recording",
	microphone: "builtin",
	captureSource: "fullScreen",
	startedAt: "2026-12-28T01:00:00.000Z",
	lastReceivedAt: "2026-12-28T01:00:00.000Z",
	endedAt: null,
	durationMs: null,
};

describe("D1ConsultationRecordingRepository", () => {
	it("round-trips a recording and finds it only under its own consultation", async () => {
		const repository = openRepository();
		await repository.recordings.insert(recording);
		await expect(
			repository.recordings.findById("consultation-1", "recording-1"),
		).resolves.toEqual(recording);
		await expect(
			repository.recordings.findById("consultation-2", "recording-1"),
		).resolves.toBeNull();
		await expect(
			repository.recordings.findActive("consultation-1"),
		).resolves.toEqual(recording);
	});

	it("ignores abandoned recordings when looking for the active one", async () => {
		const repository = openRepository();
		await repository.recordings.insert({ ...recording, status: "abandoned" });
		await expect(
			repository.recordings.findActive("consultation-1"),
		).resolves.toBeNull();
	});

	it("updates the status, receipt time, end time and duration", async () => {
		const repository = openRepository();
		await repository.recordings.insert(recording);
		await repository.recordings.update({
			...recording,
			status: "saved",
			lastReceivedAt: "2026-12-28T01:02:00.000Z",
			endedAt: "2026-12-28T01:02:00.000Z",
			durationMs: 61000,
		});
		await expect(
			repository.recordings.findById("consultation-1", "recording-1"),
		).resolves.toMatchObject({
			status: "saved",
			endedAt: "2026-12-28T01:02:00.000Z",
			durationMs: 61000,
		});
	});

	it("keeps chunks ordered by sequence and keeps the first chunk claimed for a sequence", async () => {
		const repository = openRepository();
		await repository.recordings.insert(recording);
		const chunk = (sequence: number, byteSize: number) => ({
			recordingId: "recording-1",
			sequence,
			byteSize,
			sha256: "a".repeat(64),
			objectKey: `k/${sequence}`,
			transcribedAt: null,
		});
		await expect(repository.chunks.claim(chunk(2, 100))).resolves.toBe(true);
		await expect(repository.chunks.claim(chunk(1, 50))).resolves.toBe(true);
		await expect(repository.chunks.claim(chunk(2, 200))).resolves.toBe(false);
		const listed = await repository.chunks.listByRecording("recording-1");
		expect(listed.map((row) => [row.sequence, row.byteSize])).toEqual([
			[1, 50],
			[2, 100],
		]);
		await expect(repository.chunks.find("recording-1", 3)).resolves.toBeNull();
	});

	it.each([
		{ name: "the exact offset", offset: 4000, expected: 4000 },
		{ name: "the latest offset before it", offset: 5500, expected: 4000 },
		{ name: "an offset before every capture", offset: 100, expected: null },
	])("finds the capture at or before $name", async ({ offset, expected }) => {
		const repository = openRepository();
		await repository.recordings.insert(recording);
		for (const [sequence, offsetMs] of [
			[1, 1000],
			[2, 4000],
			[3, 9000],
		] as const)
			await repository.screenCaptures.upsert({
				recordingId: "recording-1",
				sequence,
				offsetMs,
				byteSize: 10,
				objectKey: `s/${sequence}`,
			});
		const found = await repository.screenCaptures.findAtOrBefore(
			"recording-1",
			offset,
		);
		expect(found?.offsetMs ?? null).toBe(expected);
	});
});

describe("R2ConsultationObjectStore", () => {
	it("writes with the content type, reads back the bytes, and deletes", async () => {
		const stored = new Map<
			string,
			{ value: Uint8Array; contentType: string }
		>();
		const bucket = {
			put: async (
				key: string,
				value: Uint8Array,
				options: { httpMetadata: { contentType: string } },
			) => {
				stored.set(key, {
					value,
					contentType: options.httpMetadata.contentType,
				});
			},
			get: async (key: string) => {
				const row = stored.get(key);
				return row
					? { arrayBuffer: async () => row.value.slice().buffer }
					: null;
			},
			delete: async (key: string) => {
				stored.delete(key);
			},
		};
		const store = new R2ConsultationObjectStore(bucket);
		await store.put("audio/1.wav", new Uint8Array([1, 2, 3]), "audio/wav");
		expect(stored.get("audio/1.wav")?.contentType).toBe("audio/wav");
		await expect(store.get("audio/1.wav")).resolves.toEqual(
			new Uint8Array([1, 2, 3]),
		);
		await store.delete("audio/1.wav");
		await expect(store.get("audio/1.wav")).resolves.toBeNull();
	});

	it("lets only the first claim of a sequence succeed, and releases it on request", async () => {
		const repository = openRepository();
		await repository.recordings.insert(recording);
		const claim = (sha256: string) => ({
			recordingId: "recording-1",
			sequence: 1,
			byteSize: 50,
			sha256,
			objectKey: `k/${sha256}`,
			transcribedAt: null,
		});
		expect(await repository.chunks.claim(claim("a".repeat(64)))).toBe(true);
		expect(await repository.chunks.claim(claim("b".repeat(64)))).toBe(false);
		expect((await repository.chunks.find("recording-1", 1))?.sha256).toBe(
			"a".repeat(64),
		);
		await repository.chunks.release("recording-1", 1);
		await expect(repository.chunks.find("recording-1", 1)).resolves.toBeNull();
	});
});
