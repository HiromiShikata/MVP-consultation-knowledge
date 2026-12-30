import { describe, expect, it } from "vitest";
import type { ReferenceDocumentKind } from "../consultation/types";
import { FixedClock } from "./testing/inMemoryRepositories";
import {
	EMBEDDING_BATCH_SIZE,
	REFERENCE_DOCUMENT_TEXT_MAX_BYTES,
	ReferenceDocumentCreate,
	type ReferenceDocumentCreateInput,
} from "./referenceDocumentCreate";
import {
	InMemoryReferenceDocumentRepository,
	StubConsultationAi,
} from "./referenceDocumentTestDoubles";

const okEmbedding = (texts: string[]) => ({
	status: "ok" as const,
	modelId: "stub-embedding",
	vectors: texts.map((_text, index) => [index]),
});

const baseInput: ReferenceDocumentCreateInput = {
	tenantId: "tenant-sample-kintai",
	userId: "user-aoki",
	name: "勤怠クラウド料金案内",
	kind: "estimate",
	organizationId: "org-head",
	sharedToChildOrganizations: true,
	contentType: "text/plain",
	text: "一段目\n\n二段目",
	manageableOrganizationIds: new Set(["org-head"]),
};

const run = async (
	input: Partial<ReferenceDocumentCreateInput> = {},
	embedResult: (texts: string[]) =>
		| ReturnType<typeof okEmbedding>
		| {
				status: "failed";
				reason: "unavailable" | "inputRejected";
		  } = okEmbedding,
) => {
	const referenceDocuments = new InMemoryReferenceDocumentRepository();
	const consultationAi = new StubConsultationAi(embedResult);
	let counter = 0;
	const result = await ReferenceDocumentCreate(
		{
			referenceDocuments,
			consultationAi,
			clock: new FixedClock("2026-12-29T00:00:00.000Z"),
			newId: () => `id-${++counter}`,
		},
		{ ...baseInput, ...input },
	);
	return { result, referenceDocuments, consultationAi };
};

describe("ReferenceDocumentCreate", () => {
	it("saves the document, its passages and embeddings after every embedding succeeds", async () => {
		const { result, referenceDocuments } = await run();
		expect(result).toEqual({ ok: true, id: "id-1", passageCount: 2 });
		expect(referenceDocuments.documents).toEqual([
			expect.objectContaining({
				id: "id-1",
				name: "勤怠クラウド料金案内",
				kind: "estimate",
				status: "valid",
				sharedToChildOrganizations: true,
				contentType: "text/plain",
				createdByUserId: "user-aoki",
				createdAt: "2026-12-29T00:00:00.000Z",
			}),
		]);
		expect(
			referenceDocuments.passages.map((row) => [row.sequence, row.text]),
		).toEqual([
			[1, "一段目"],
			[2, "二段目"],
		]);
		expect(referenceDocuments.embeddings.map((row) => row.modelId)).toEqual([
			"stub-embedding",
			"stub-embedding",
		]);
	});

	it.each<{
		name: string;
		input: Partial<ReferenceDocumentCreateInput>;
		reason: string;
	}>([
		{ name: "an empty name", input: { name: "  " }, reason: "invalidRequest" },
		{
			name: "a name over 100 characters",
			input: { name: "あ".repeat(101) },
			reason: "invalidRequest",
		},
		{
			name: "an unknown kind",
			input: { kind: "video" as ReferenceDocumentKind },
			reason: "invalidRequest",
		},
		{
			name: "text over 1,000,000 bytes",
			input: { text: "a".repeat(REFERENCE_DOCUMENT_TEXT_MAX_BYTES + 1) },
			reason: "payloadTooLarge",
		},
		{
			name: "an organization the user cannot manage",
			input: { manageableOrganizationIds: new Set(["org-other"]) },
			reason: "organizationNotFound",
		},
		{
			name: "blank text",
			input: { text: " \n\n \n" },
			reason: "emptyDocument",
		},
	])(
		"rejects $name with $reason and saves nothing",
		async ({ input, reason }) => {
			const { result, referenceDocuments, consultationAi } = await run(input);
			expect(result).toEqual({ ok: false, reason });
			expect(referenceDocuments.documents).toEqual([]);
			expect(consultationAi.embedCalls).toEqual([]);
		},
	);

	it("rejects a name already used in the tenant with nameConflict", async () => {
		const referenceDocuments = new InMemoryReferenceDocumentRepository();
		referenceDocuments.documents.push({
			id: "existing",
			tenantId: "tenant-sample-kintai",
			organizationId: "org-head",
			name: "勤怠クラウド料金案内",
			kind: "estimate",
			sharedToChildOrganizations: false,
			status: "valid",
			contentType: "text/plain",
			createdByUserId: "user-aoki",
			createdAt: "2026-12-01T00:00:00.000Z",
			updatedAt: "2026-12-01T00:00:00.000Z",
		});
		const result = await ReferenceDocumentCreate(
			{
				referenceDocuments,
				consultationAi: new StubConsultationAi(okEmbedding),
				clock: new FixedClock("2026-12-29T00:00:00.000Z"),
				newId: () => "id-new",
			},
			baseInput,
		);
		expect(result).toEqual({ ok: false, reason: "nameConflict" });
		expect(referenceDocuments.documents.map((row) => row.id)).toEqual([
			"existing",
		]);
	});

	it("saves nothing and reports aiUnavailable when an embedding call fails", async () => {
		const { result, referenceDocuments } = await run({}, () => ({
			status: "failed",
			reason: "unavailable",
		}));
		expect(result).toEqual({ ok: false, reason: "aiUnavailable" });
		expect(referenceDocuments.documents).toEqual([]);
		expect(referenceDocuments.passages).toEqual([]);
	});

	it("calls the embedding in batches of 64 passages", async () => {
		const text = Array.from(
			{ length: EMBEDDING_BATCH_SIZE + 3 },
			(_, index) => `段落${index}`,
		).join("\n\n");
		const { result, consultationAi } = await run({ text });
		expect(result).toEqual({
			ok: true,
			id: "id-1",
			passageCount: EMBEDDING_BATCH_SIZE + 3,
		});
		expect(consultationAi.embedCalls.map((batch) => batch.length)).toEqual([
			64, 3,
		]);
	});

	it("fails loudly when the embedding count does not match the passage count", async () => {
		await expect(
			run({}, (texts) => ({
				status: "ok",
				modelId: "stub-embedding",
				vectors: texts.slice(1).map((_text, index) => [index]),
			})),
		).rejects.toThrow("embedding count 1 does not match passage count 2");
	});
});
