import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
	consultationOf,
	passageOf,
} from "../../../domain/usecase/testing/consultationReviewFixtures";
import type { ConsultationReviewDeps } from "./consultationReviewRoutes";
import { createConsultationReviewRoutes } from "./consultationReviewRoutes";

function fixtureFor(options: { canReview?: boolean } = {}) {
	const consultation = consultationOf();
	const passage = passageOf({
		id: "passage-1",
		text: "元の文字",
		maskedText: "元の文字",
	});
	const updates: unknown[][] = [];
	const user = {
		id: "user-recorder",
		tenantId: consultation.tenantId,
		name: "担当者",
		email: "reviewer@example.test",
		organizationId: consultation.organizationId,
		status: "active",
		passwordHash: "hash",
	};
	const deps = {
		users: { findById: async () => user },
		sessions: {
			findByTokenHash: async () => ({
				tokenHash: "session-token",
				userId: user.id,
				tenantId: user.tenantId,
				expiresAtIso: "2030-01-01T00:00:00.000Z",
			}),
		},
		tenants: {
			list: async () => [
				{
					id: consultation.tenantId,
					slug: "example",
					companyName: "架空の会社",
					industry: null,
					retentionDays: 365,
					status: "active",
				},
			],
		},
		roles: {
			listByTenant: async () => [
				{
					id: "role-review",
					tenantId: consultation.tenantId,
					name: "reviewer",
					fixed: null,
					permissions:
						options.canReview === false ? [] : ["reviewConsultation"],
					viewScope: { kind: "wholeTenant" },
				},
			],
		},
		grants: {
			listByUser: async () => [{ userId: user.id, roleId: "role-review" }],
		},
		organizations: { listByTenant: async () => [] },
		clock: { nowIso: () => "2026-12-29T00:00:00.000Z" },
		hashToken: async (token: string) => token,
		consultationRepositories: {
			consultations: {
				findById: async (_tenantId: string, id: string) =>
					id === consultation.id ? consultation : null,
			},
			passages: {
				findById: async (_consultationId: string, id: string) =>
					id === passage.id ? passage : null,
				updateTextAndMasks: async (...values: unknown[]) =>
					updates.push(values),
			},
			participants: {
				listByConsultation: async () => [],
				findById: async () => null,
			},
			masks: { listByConsultation: async () => [] },
		},
		consultation: {
			referenceDocuments: { listByConsultation: async () => [] },
		},
		indexConsultationPassages: async () => "ok",
		newId: () => "new-id",
	} as unknown as ConsultationReviewDeps;
	const app = new Hono();
	app.route("/api", createConsultationReviewRoutes(deps));
	return { app, updates };
}

async function call(fixture: ReturnType<typeof fixtureFor>, body: unknown) {
	const response = await fixture.app.request(
		"/api/consultations/consultation-1/passages/passage-1/text",
		{
			method: "PUT",
			headers: {
				cookie: "knowledge_session=session-token",
				"content-type": "application/json",
			},
			body: JSON.stringify(body),
		},
	);
	return { status: response.status, json: (await response.json()) as unknown };
}

describe("PUT consultation passage text route", () => {
	it("returns the corrected text and rebuilt masked text", async () => {
		const fixture = fixtureFor();
		const result = await call(fixture, { text: "  直した文字  " });
		expect(result).toMatchObject({
			status: 200,
			json: { id: "passage-1", text: "直した文字", maskedText: "直した文字" },
		});
		expect(fixture.updates).toHaveLength(1);
	});

	it.each([
		{ name: "empty text", body: { text: "  " } },
		{ name: "text above the maximum", body: { text: "x".repeat(1001) } },
		{ name: "non-string text", body: { text: 10 } },
	])("rejects $name with the existing input error", async ({ body }) => {
		const fixture = fixtureFor();
		const result = await call(fixture, body);
		expect(result).toMatchObject({
			status: 400,
			json: { error: { code: "invalidRequest" } },
		});
		expect(fixture.updates).toHaveLength(0);
	});

	it("requires reviewConsultation permission", async () => {
		const fixture = fixtureFor({ canReview: false });
		const result = await call(fixture, { text: "直した文字" });
		expect(result).toMatchObject({
			status: 403,
			json: { error: { code: "forbidden" } },
		});
		expect(fixture.updates).toHaveLength(0);
	});
});
