import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../../worker";
import { hashToken } from "../../domain/usecase/tokenHash";
import {
	createConsultationAppHarness,
	ids,
	sessionTokens,
} from "../endpoint/rest/consultationAppHarness";

const question = "11111111-1111-4111-8111-111111111111";
const recording = "22222222-2222-4222-8222-222222222222";
const time = "2026-12-30T12:00:00.000Z";
afterEach(() => {
	vi.unstubAllGlobals();
});

async function setup(limit: string) {
	const h = createConsultationAppHarness();
	await h.seed();
	for (const migration of [
		"0009_neuron_reservations.sql",
		"0010_neuron_reservation_time.sql",
	])
		h.sqlite.exec(
			readFileSync(
				fileURLToPath(
					new URL(`../../../migrations/${migration}`, import.meta.url),
				),
				"utf8",
			),
		);
	h.sqlite
		.prepare("UPDATE reference_documents SET organization_id = ? WHERE id = ?")
		.run(ids.west, ids.document);
	const token = sessionTokens.nishimura;
	h.sqlite
		.prepare("UPDATE sessions SET token_hash = ? WHERE token_hash = ?")
		.run(await hashToken(token), `hash:${token}`);
	h.sqlite
		.prepare(
			"INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at) VALUES (?, ?, ?, ?, ?, ?, 'registered', ?, ?, ?)",
		)
		.run(
			"consultation-1",
			ids.tenant,
			ids.west,
			ids.nishimura,
			"Saved consultation",
			time,
			ids.aoki,
			time,
			"2029-12-30T00:00:00.000Z",
		);
	h.sqlite
		.prepare(
			"INSERT INTO consultation_recordings (id, consultation_id, source, status, started_at, last_received_at, ended_at, duration_ms) VALUES (?, 'consultation-1', 'upload', 'saved', ?, ?, ?, 1000)",
		)
		.run(recording, time, time, time);
	h.sqlite
		.prepare(
			"INSERT INTO consultation_recording_chunks (recording_id, sequence, byte_size, sha256, object_key) VALUES (?, 1, 44, ?, 'chunk')",
		)
		.run(recording, "a".repeat(64));
	h.sqlite
		.prepare(
			"INSERT INTO questions (id, tenant_id, asked_by_user_id, text, asked_at) VALUES (?, ?, ?, ?, ?)",
		)
		.run(question, ids.tenant, ids.nishimura, "Saved question", time);
	h.sqlite
		.prepare(
			"INSERT INTO question_answers (question_id, status, answer_text, answered_at) VALUES (?, 'answered', ?, ?)",
		)
		.run(question, "Saved answer", time);
	h.sqlite
		.prepare(
			"INSERT INTO reference_document_passages (id, reference_document_id, sequence, text) VALUES ('passage-1', ?, 1, 'Evidence')",
		)
		.run(ids.document);
	h.sqlite
		.prepare(
			"INSERT INTO question_answer_reference_passages (question_id, passage_id, rank, score) VALUES (?, 'passage-1', 1, 1)",
		)
		.run(question);
	const run = vi.fn();
	const env = {
		DB: h.db,
		AI_MODE: "workersAi",
		AI_DAILY_NEURON_LIMIT: limit,
		AI: { run },
		OBJECTS: {
			get: async () => ({ arrayBuffer: async () => new Uint8Array(44).buffer }),
		},
		ASSETS: {},
	} as unknown as Parameters<typeof worker.fetch>[1];
	const request = (path: string, method = "GET", body?: unknown) =>
		worker.fetch(
			new Request(`https://test.local/api${path}`, {
				method,
				headers: {
					cookie: `knowledge_session=${token}`,
					...(body ? { "content-type": "application/json" } : {}),
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
			env,
		);
	return { ...h, env, run, request };
}

describe("saved data and failed account usage lookup", () => {
	it.each(["0", "1"])(
		"keeps saved data readable with budget %s",
		async (limit) => {
			const h = await setup(limit);
			try {
				if (limit === "1")
					h.sqlite
						.prepare(
							"INSERT INTO ai_neuron_reservations (utc_day, neurons, reserved_at) VALUES (?, 1, ?)",
						)
						.run(
							`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
							new Date().toISOString(),
						);
				const blocked = await h.request(
					"/questions/44444444-4444-4444-8444-444444444444",
					"PUT",
					{ text: "New question?" },
				);
				expect(blocked.status).toBe(503);
				const consultation = await h.request("/consultations/consultation-1");
				expect(consultation.status).toBe(200);
				expect(JSON.stringify(await consultation.json())).toContain(
					"Saved consultation",
				);
				const answer = await h.request(`/questions/${question}`);
				expect(answer.status).toBe(200);
				expect(JSON.stringify(await answer.json())).toContain("Saved answer");
				const document = await h.request(
					`/reference-documents/${ids.document}`,
				);
				expect(document.status).toBe(200);
				const audio = await h.request(
					`/consultations/consultation-1/recordings/${recording}/audio/1`,
				);
				expect(audio.status).toBe(200);
				expect((await audio.arrayBuffer()).byteLength).toBe(44);
				expect(h.run).not.toHaveBeenCalled();
			} finally {
				h.sqlite.close();
			}
		},
	);
	it("does not run AI when the account usage lookup fails", async () => {
		const h = await setup("9000");
		try {
			h.env.AI_ACCOUNT_USAGE_ACCOUNT_ID = "account";
			h.env.AI_ACCOUNT_USAGE_TOKEN = "secret";
			const fetcher = vi
				.fn()
				.mockResolvedValue(new Response("unavailable", { status: 503 }));
			vi.stubGlobal("fetch", fetcher);
			const response = await h.request(
				"/questions/33333333-3333-4333-8333-333333333333",
				"PUT",
				{ text: "Question?" },
			);
			expect(response.status).toBe(503);
			expect(fetcher).toHaveBeenCalledTimes(1);
			expect(h.run).not.toHaveBeenCalled();
		} finally {
			h.sqlite.close();
		}
	});
});
