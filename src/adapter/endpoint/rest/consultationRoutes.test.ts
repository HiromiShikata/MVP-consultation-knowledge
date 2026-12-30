import { beforeEach, describe, expect, it } from "vitest";
import {
	createConsultationAppHarness,
	ids,
	sessionTokens,
} from "./consultationAppHarness";

let harness: ReturnType<typeof createConsultationAppHarness>;

const createBody = (overrides: Record<string, unknown> = {}) => ({
	title: "開始時期・勤怠データ移行・価格相談",
	assigneeUserId: ids.aoki,
	organizationId: ids.headDesk,
	referenceDocumentIds: [ids.document],
	participants: [{ displayName: "顧客 担当A" }, { displayName: "顧客 担当B" }],
	...overrides,
});

type ConsultationBody = { id: string; participants: { id: string }[] };
type HomeBody = {
	today: { date: string; items: unknown[] };
	awaitingReview: unknown[];
	recentQuestions: unknown[];
};

async function createConsultation(overrides: Record<string, unknown> = {}) {
	const response = await harness.request("/consultations", {
		method: "POST",
		token: sessionTokens.aoki,
		body: createBody(overrides),
	});
	return { response, body: (await response.json()) as ConsultationBody };
}

beforeEach(async () => {
	harness = createConsultationAppHarness();
	await harness.seed();
});

describe("consultation management endpoints", () => {
	it("answers 401 for every endpoint without a session", async () => {
		for (const path of ["/consultations", "/home", "/privacy-notice"]) {
			const response = await harness.request(path);
			expect(response.status, path).toBe(401);
		}
	});

	it("returns the latest privacy notice to a recording user (E6)", async () => {
		const response = await harness.request("/privacy-notice", {
			token: sessionTokens.aoki,
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			id: ids.notice,
			version: 1,
			items: [{ label: "記録するもの", value: "画面・室内の音声" }],
		});
	});

	it("registers a consultation with participants and returns its detail (E2, E3)", async () => {
		const { response, body } = await createConsultation();
		expect(response.status).toBe(201);
		expect(body).toMatchObject({
			title: "開始時期・勤怠データ移行・価格相談",
			status: "registered",
			assignee: { id: ids.aoki, name: "青木" },
			organization: { id: ids.headDesk, name: "本社 相談部" },
			referenceDocuments: [{ id: ids.document, name: "勤怠クラウド料金案内" }],
			participants: [
				{
					displayName: "顧客 担当A",
					position: 1,
					consent: {
						decision: "pending",
						decidedAt: null,
						decidedByUserId: null,
					},
				},
				{ displayName: "顧客 担当B", position: 2 },
			],
			recording: null,
			summary: null,
			capabilities: { canRecord: true, canReview: false },
			counts: {
				passages: 0,
				passagesWithoutSpeaker: null,
				proposedMasks: null,
			},
		});
	});

	it.each([
		{
			name: "a duplicate participant name",
			overrides: {
				participants: [{ displayName: "同じ" }, { displayName: "同じ" }],
			},
			status: 400,
			code: "duplicateParticipantName",
		},
		{
			name: "an empty title",
			overrides: { title: "" },
			status: 400,
			code: "invalidRequest",
		},
		{
			name: "an assignee who cannot record",
			overrides: { assigneeUserId: ids.mita },
			status: 404,
			code: "notFound",
		},
		{
			name: "an organization outside the tenant",
			overrides: { organizationId: "org-unknown" },
			status: 404,
			code: "notFound",
		},
		{
			name: "an organization the recorder does not belong to",
			overrides: { organizationId: ids.west },
			status: 404,
			code: "notFound",
		},
	])("refuses $name", async ({ overrides, status, code }) => {
		const { response, body } = await createConsultation(overrides);
		expect(response.status).toBe(status);
		expect(body).toEqual({ error: { code } });
	});

	it("offers a self-scoped recorder only the own organization (E6b)", async () => {
		const response = await harness.request("/consultation-options", {
			token: sessionTokens.aoki,
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			organizations: [{ id: ids.headDesk, name: "本社 相談部" }],
		});
	});

	it("refuses a view-only user with 403 for registration", async () => {
		const response = await harness.request("/consultations", {
			method: "POST",
			token: sessionTokens.mita,
			body: createBody(),
		});
		expect(response.status).toBe(403);
	});

	it("lists visible consultations with counts, paging, and tab filter (E1)", async () => {
		await createConsultation({ title: "相談 1" });
		await createConsultation({ title: "相談 2" });
		const first = await harness.request("/consultations?limit=1&offset=0", {
			token: sessionTokens.aoki,
		});
		const body = (await first.json()) as { total: number; items: unknown[] };
		expect(first.status).toBe(200);
		expect(body).toMatchObject({
			total: 2,
			limit: 1,
			offset: 0,
			counts: { all: 2, awaitingReview: 0, confirmed: 0 },
		});
		expect(body.items).toHaveLength(1);
		const awaiting = await harness.request(
			"/consultations?tab=awaitingReview&q=相談",
			{ token: sessionTokens.aoki },
		);
		expect(((await awaiting.json()) as { total: number }).total).toBe(0);
	});

	it("refuses the consultation list to a user who can only ask questions", async () => {
		const response = await harness.request("/consultations", {
			token: sessionTokens.mita,
		});
		expect(response.status).toBe(403);
	});

	it("hides a consultation outside the viewer's organization scope (E3, E1)", async () => {
		const { body } = await createConsultation({
			organizationId: ids.head,
			assigneeUserId: ids.owner,
		});
		const detail = await harness.request(`/consultations/${body.id}`, {
			token: sessionTokens.nishimura,
		});
		expect(detail.status).toBe(404);
		const list = await harness.request("/consultations", {
			token: sessionTokens.nishimura,
		});
		expect(((await list.json()) as { total: number }).total).toBe(0);
	});

	it("returns notFound for a consultation of another tenant (E3)", async () => {
		harness.sqlite.exec(`
			INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES ('tenant-other', '別', 'other', 'active', '${"2026-12-01T00:00:00.000Z"}');
			INSERT INTO organizations (id, tenant_id, name, parent_id) VALUES ('org-other', 'tenant-other', '別', NULL);
			INSERT INTO users (id, tenant_id, name, email, status, organization_id, created_at) VALUES ('user-other', 'tenant-other', '別', 'other@example.com', 'active', 'org-other', '2026-12-01T00:00:00.000Z');
			INSERT INTO consultations (id, tenant_id, organization_id, assignee_user_id, title, scheduled_at, status, created_by_user_id, created_at, retention_until_at)
			  VALUES ('consultation-other', 'tenant-other', 'org-other', 'user-other', '別の相談', '2026-12-20T00:00:00.000Z', 'registered', 'user-other', '2026-12-01T00:00:00.000Z', '2029-12-01T00:00:00.000Z');
		`);
		const response = await harness.request(
			"/consultations/consultation-other",
			{ token: sessionTokens.owner },
		);
		expect(response.status).toBe(404);
	});

	describe("participant consent (E4) and removal (E5)", () => {
		it("records a grant, answers 200 for the same value, and refuses a different value", async () => {
			const { body } = await createConsultation();
			const participantId = body.participants[0].id as string;
			const path = `/consultations/${body.id}/participants/${participantId}/consent`;
			const first = await harness.request(path, {
				method: "PUT",
				token: sessionTokens.aoki,
				body: { decision: "granted", privacyNoticeVersionId: ids.notice },
			});
			expect(first.status).toBe(200);
			expect(await first.json()).toMatchObject({
				participantId,
				decision: "granted",
				decidedAt: "2026-12-28T00:00:00.000Z",
			});
			const same = await harness.request(path, {
				method: "PUT",
				token: sessionTokens.aoki,
				body: { decision: "granted", privacyNoticeVersionId: ids.notice },
			});
			expect(same.status).toBe(200);
			const different = await harness.request(path, {
				method: "PUT",
				token: sessionTokens.aoki,
				body: { decision: "declined", privacyNoticeVersionId: ids.notice },
			});
			expect(different.status).toBe(409);
			expect(await different.json()).toEqual({
				error: { code: "consentAlreadyDecided" },
			});
		});

		it("refuses an outdated notice version with privacyNoticeChanged", async () => {
			const { body } = await createConsultation();
			const response = await harness.request(
				`/consultations/${body.id}/participants/${body.participants[0].id}/consent`,
				{
					method: "PUT",
					token: sessionTokens.aoki,
					body: { decision: "granted", privacyNoticeVersionId: "notice-old" },
				},
			);
			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({
				error: { code: "privacyNoticeChanged" },
			});
		});

		it("removes an undecided participant but refuses the last one", async () => {
			const { body } = await createConsultation();
			const [first, second] = body.participants as { id: string }[];
			const removed = await harness.request(
				`/consultations/${body.id}/participants/${second.id}`,
				{ method: "DELETE", token: sessionTokens.aoki },
			);
			expect(removed.status).toBe(204);
			const last = await harness.request(
				`/consultations/${body.id}/participants/${first.id}`,
				{ method: "DELETE", token: sessionTokens.aoki },
			);
			expect(last.status).toBe(409);
			expect(await last.json()).toEqual({ error: { code: "stateConflict" } });
		});
	});

	it("shows the home sections per permission (E23)", async () => {
		await createConsultation();
		const reviewer = (await (
			await harness.request("/home", { token: sessionTokens.nishimura })
		).json()) as HomeBody;
		expect(reviewer.today.items).toEqual([]);
		expect(reviewer.today.date).toBe("2026-12-28");
		expect(reviewer.awaitingReview).toEqual([]);
		expect(reviewer.recentQuestions).toEqual([]);
		const viewer = (await (
			await harness.request("/home", { token: sessionTokens.mita })
		).json()) as { recentQuestions: unknown[] };
		expect(viewer).toEqual({ canRecord: false, recentQuestions: [] });
	});

	it("reports the AI mode and models for the health check (E0)", async () => {
		const response = await harness.request("/health");
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			aiMode: "fixture",
			models: { embedding: "@cf/google/embeddinggemma-2" },
		});
	});
});
