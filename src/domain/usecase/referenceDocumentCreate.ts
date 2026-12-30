import type {
	ReferenceDocument,
	ReferenceDocumentKind,
} from "../consultation/types";
import type { Clock } from "./adapter-interface/repository";
import type { ConsultationAi } from "./consultationPorts";
import type {
	ReferenceDocumentPassageEmbedding,
	ReferenceDocumentRepository,
} from "./referenceDocumentPorts";
import { splitReferenceDocumentTextWithHeadings } from "./referenceDocumentPassages";

export const REFERENCE_DOCUMENT_TEXT_MAX_BYTES = 1_000_000;
export const REFERENCE_DOCUMENT_NAME_MAX_CHARACTERS = 100;
export const REFERENCE_DOCUMENT_KINDS: readonly ReferenceDocumentKind[] = [
	"internalPolicy",
	"officialPage",
	"other",
	"estimate",
	"procedure",
	"venue",
	"price",
	"guide",
	"catalog",
];
export const REFERENCE_DOCUMENT_CONTENT_TYPES = [
	"text/plain",
	"text/markdown",
] as const;
export const EMBEDDING_BATCH_SIZE = 64;

export type ReferenceDocumentCreateInput = {
	previousReferenceDocumentId?: string | null;
	version?: string | null;
	issuingDepartment?: string | null;
	lastUpdatedAt?: string | null;
	url?: string | null;
	tenantId: string;
	userId: string;
	name: string;
	kind: ReferenceDocumentKind;
	organizationId: string;
	sharedToChildOrganizations: boolean;
	contentType: (typeof REFERENCE_DOCUMENT_CONTENT_TYPES)[number];
	text: string;
	manageableOrganizationIds: ReadonlySet<string>;
};

export type ReferenceDocumentCreateFailure =
	| "invalidRequest"
	| "payloadTooLarge"
	| "unsupportedContentType"
	| "organizationNotFound"
	| "nameConflict"
	| "emptyDocument"
	| "aiUnavailable"
	| "aiDailyLimit";

export type ReferenceDocumentCreateResult =
	| { ok: true; id: string; passageCount: number }
	| { ok: false; reason: ReferenceDocumentCreateFailure };

export function isReferenceDocumentCreateInputValid(input: {
	name: string;
	kind: string;
}): boolean {
	const nameLength = Array.from(input.name.trim()).length;
	return (
		nameLength >= 1 &&
		nameLength <= REFERENCE_DOCUMENT_NAME_MAX_CHARACTERS &&
		(REFERENCE_DOCUMENT_KINDS as readonly string[]).includes(input.kind)
	);
}

export async function ReferenceDocumentCreate(
	deps: {
		referenceDocuments: ReferenceDocumentRepository;
		consultationAi: ConsultationAi;
		clock: Clock;
		newId: () => string;
	},
	input: ReferenceDocumentCreateInput,
): Promise<ReferenceDocumentCreateResult> {
	if (
		!isReferenceDocumentCreateInputValid({
			name: input.name,
			kind: input.kind,
		})
	)
		return { ok: false, reason: "invalidRequest" };
	if (
		new TextEncoder().encode(input.text).byteLength >
		REFERENCE_DOCUMENT_TEXT_MAX_BYTES
	)
		return { ok: false, reason: "payloadTooLarge" };
	if (!input.manageableOrganizationIds.has(input.organizationId))
		return { ok: false, reason: "organizationNotFound" };
	const existing = await deps.referenceDocuments.listByTenant(input.tenantId);
	if (input.previousReferenceDocumentId) {
		const previous = existing.find(
			(row) => row.id === input.previousReferenceDocumentId,
		);
		if (
			!previous ||
			previous.organizationId !== input.organizationId ||
			previous.sharedToChildOrganizations !==
				input.sharedToChildOrganizations ||
			existing.some((row) => row.previousReferenceDocumentId === previous.id)
		)
			return { ok: false, reason: "invalidRequest" };
	}
	if (existing.some((row) => row.name === input.name.trim()))
		return { ok: false, reason: "nameConflict" };
	const parts = splitReferenceDocumentTextWithHeadings(input.text);
	const texts = parts.map((part) => part.text);
	if (texts.length === 0) return { ok: false, reason: "emptyDocument" };
	const vectors: { modelId: string; vector: number[] }[] = [];
	const id = deps.newId();
	for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
		const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE);
		const result = await deps.consultationAi.embed({
			texts: batch,
			subject: { kind: "referenceDocument", id },
		});
		if (result.status !== "ok")
			return {
				ok: false,
				reason:
					result.reason === "dailyLimit" ? "aiDailyLimit" : "aiUnavailable",
			};
		if (result.vectors.length !== batch.length)
			throw new Error(
				`embedding count ${result.vectors.length} does not match passage count ${batch.length}`,
			);
		for (const vector of result.vectors)
			vectors.push({ modelId: result.modelId, vector });
	}
	const now = deps.clock.nowIso();
	const document: ReferenceDocument = {
		previousReferenceDocumentId: input.previousReferenceDocumentId || null,
		version: input.version?.trim() || null,
		issuingDepartment: input.issuingDepartment?.trim() || null,
		lastUpdatedAt: input.lastUpdatedAt?.trim() || null,
		url: input.url?.trim() || null,
		id,
		tenantId: input.tenantId,
		organizationId: input.organizationId,
		name: input.name.trim(),
		kind: input.kind,
		sharedToChildOrganizations: input.sharedToChildOrganizations,
		status: "valid",
		contentType: input.contentType,
		createdByUserId: input.userId,
		createdAt: now,
		updatedAt: now,
	};
	const passages = texts.map((text, index) => ({
		id: deps.newId(),
		referenceDocumentId: id,
		sequence: index + 1,
		text,
		heading: parts[index].heading,
	}));
	const embeddings: ReferenceDocumentPassageEmbedding[] = passages.map(
		(passage, index) => ({
			passageId: passage.id,
			modelId: vectors[index].modelId,
			vector: vectors[index].vector,
		}),
	);
	await deps.referenceDocuments.insert({ document, passages, embeddings });
	return { ok: true, id, passageCount: passages.length };
}
