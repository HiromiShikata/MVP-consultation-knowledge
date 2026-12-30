import { describe, expect, it } from "vitest";
import {
	ConsultationCreate,
	parseConsultationCreateRequest,
} from "./consultationCreate";
import type { ConsultationManagementRepositories } from "./consultationManagementPorts";

const validBody = {
	title: "開始時期・勤怠データ移行・価格相談",
	assigneeUserId: "user-a",
	organizationId: "head",
	referenceDocumentIds: ["doc-1"],
	participants: [{ displayName: "顧客 担当A" }, { displayName: "顧客 担当B" }],
};

describe("parseConsultationCreateRequest", () => {
	it.each([
		{
			name: "accepts a minimal valid body and applies defaults",
			body: validBody,
			ok: true,
		},
		{
			name: "rejects a non-object body",
			body: "text",
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects an empty title",
			body: { ...validBody, title: "" },
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects a title over 100 characters",
			body: { ...validBody, title: "あ".repeat(101) },
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects an unparsable scheduledAt",
			body: { ...validBody, scheduledAt: "not a date" },
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects zero participants",
			body: { ...validBody, participants: [] },
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects eleven participants",
			body: {
				...validBody,
				participants: Array.from({ length: 11 }, (_, index) => ({
					displayName: `人${index}`,
				})),
			},
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects a duplicate participant name",
			body: {
				...validBody,
				participants: [{ displayName: "同じ" }, { displayName: "同じ" }],
			},
			ok: false,
			reason: "duplicateParticipantName",
		},
		{
			name: "rejects an unknown microphone",
			body: { ...validBody, plannedMicrophone: "usb" },
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects an unknown capture source",
			body: { ...validBody, plannedCaptureSource: "tab" },
			ok: false,
			reason: "invalidRequest",
		},
		{
			name: "rejects duplicate document ids",
			body: { ...validBody, referenceDocumentIds: ["d", "d"] },
			ok: false,
			reason: "invalidRequest",
		},
	])("$name", ({ body, ok, reason }) => {
		const result = parseConsultationCreateRequest(body);
		expect(result.ok).toBe(ok);
		if (!result.ok) expect(result.reason).toBe(reason);
	});

	it("fills the planned devices with their defaults", () => {
		const result = parseConsultationCreateRequest(validBody);
		expect(result).toMatchObject({
			ok: true,
			request: {
				plannedMicrophone: "builtin",
				plannedCaptureSource: "fullScreen",
				scheduledAt: null,
			},
		});
	});
});

function fakeRepositories() {
	const inserted: {
		consultation: unknown;
		participants: unknown[];
		documents: string[];
	}[] = [];
	const repositories = {
		consultations: {
			insert: async (row: unknown, documents: string[]) => {
				inserted.push({ consultation: row, participants: [], documents });
			},
		},
		participants: {
			insert: async (rows: unknown[]) => {
				inserted.at(-1)?.participants.push(...rows);
			},
		},
	} as unknown as Pick<
		ConsultationManagementRepositories,
		"consultations" | "participants"
	>;
	return { repositories, inserted };
}

const request = parseConsultationCreateRequest(validBody);

describe("ConsultationCreate", () => {
	const input = {
		tenantId: "tenant-sample-kintai",
		actorUserId: "user-owner",
		nowIso: "2026-12-28T00:00:00.000Z",
		retentionDays: 1095,
		newConsultationId: "consultation-1",
		newParticipantId: (() => {
			let counter = 0;
			return () => `participant-${++counter}`;
		})(),
		assignee: { id: "user-a", canRecord: true },
		organizationExists: true,
		visibleReferenceDocumentIds: ["doc-1"],
	};

	it("registers the consultation with retention, scheduledAt default and numbered participants", async () => {
		if (!request.ok) throw new Error("fixture must parse");
		const { repositories, inserted } = fakeRepositories();
		const result = await ConsultationCreate(repositories, {
			...input,
			request: request.request,
		});
		expect(result.ok).toBe(true);
		const row = inserted[0]?.consultation as Record<string, unknown>;
		expect(row).toMatchObject({
			status: "registered",
			scheduledAt: "2026-12-28T00:00:00.000Z",
			retentionUntilAt: "2029-12-27T00:00:00.000Z",
			createdByUserId: "user-owner",
		});
		expect(inserted[0]?.documents).toEqual(["doc-1"]);
		expect(inserted[0]?.participants).toMatchObject([
			{ id: "participant-1", displayName: "顧客 担当A", position: 1 },
			{ id: "participant-2", displayName: "顧客 担当B", position: 2 },
		]);
	});

	it.each([
		{
			name: "an assignee who cannot record",
			override: { assignee: { id: "user-a", canRecord: false } },
		},
		{ name: "a missing assignee", override: { assignee: null } },
		{
			name: "an organization outside the tenant",
			override: { organizationExists: false },
		},
		{
			name: "a document the actor cannot see",
			override: { visibleReferenceDocumentIds: [] },
		},
	])("returns notFound for $name and writes nothing", async ({ override }) => {
		if (!request.ok) throw new Error("fixture must parse");
		const { repositories, inserted } = fakeRepositories();
		const result = await ConsultationCreate(repositories, {
			...input,
			...override,
			request: request.request,
		});
		expect(result).toEqual({ ok: false, reason: "notFound" });
		expect(inserted).toHaveLength(0);
	});
});
