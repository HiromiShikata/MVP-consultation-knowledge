import type {
	EvidenceVectorIndex,
	EvidenceVectorRecord,
} from "../../../domain/usecase/evidenceVectorIndex";
import {
	chunkValues,
	inListPlaceholders,
	type D1RepositoryDatabase,
} from "./D1RepositoryDatabase";

type Kind = "consultationPassage" | "referenceDocumentPassage";
const KINDS: Kind[] = ["consultationPassage", "referenceDocumentPassage"];

/** Outbox rows are read, and their ids bound, in groups that stay under D1's parameter limit. */
const ID_CHUNK = 50;
export const BACKFILL_PAGE_LIMIT = 100;
export const DRAIN_LIMIT = 100;

type OutboxRow = {
	id: number;
	tenant_id: string;
	kind: Kind;
	passage_id: string;
};
type BackfillState = { after_passage_id: string; done: number };
type EmbeddingPageRow = { passage_id: string; tenant_id: string | null };

export type BackfillPage = { enqueued: number; done: boolean };
export type DrainResult = { drained: number; failed: number };
export type CatchUpResult = {
	enqueued: number;
	drained: number;
	failed: number;
};

const backfillPageSql = (kind: Kind): string =>
	kind === "consultationPassage"
		? `SELECT e.passage_id AS passage_id, c.tenant_id AS tenant_id
			FROM consultation_passage_embeddings e
			LEFT JOIN consultation_passages p ON p.id = e.passage_id
			LEFT JOIN consultations c ON c.id = p.consultation_id
			WHERE e.passage_id > ? ORDER BY e.passage_id LIMIT ?`
		: `SELECT e.passage_id AS passage_id, d.tenant_id AS tenant_id
			FROM reference_document_passage_embeddings e
			LEFT JOIN reference_document_passages p ON p.id = e.passage_id
			LEFT JOIN reference_documents d ON d.id = p.reference_document_id
			WHERE e.passage_id > ? ORDER BY e.passage_id LIMIT ?`;

const CONSULTATION_STATE_SQL = `SELECT e.vector_json AS vector_json, c.tenant_id AS tenant_id,
	c.organization_id AS organization_id, c.assignee_user_id AS assignee_user_id, c.status AS status, c.purged_at AS purged_at
	FROM consultation_passage_embeddings e
	JOIN consultation_passages p ON p.id = e.passage_id
	JOIN consultations c ON c.id = p.consultation_id
	WHERE e.passage_id = ?`;

const REFERENCE_STATE_SQL = `SELECT e.vector_json AS vector_json, d.tenant_id AS tenant_id,
	d.organization_id AS organization_id, d.shared_to_child_organizations AS shared, d.status AS status
	FROM reference_document_passage_embeddings e
	JOIN reference_document_passages p ON p.id = e.passage_id
	JOIN reference_documents d ON d.id = p.reference_document_id
	WHERE e.passage_id = ?`;

type ConsultationState = {
	vector_json: string;
	tenant_id: string;
	organization_id: string;
	assignee_user_id: string | null;
	status: string;
	purged_at: string | null;
};
type ReferenceState = {
	vector_json: string;
	tenant_id: string;
	organization_id: string;
	shared: number;
	status: string;
};

type Planned = {
	row: OutboxRow;
	record: EvidenceVectorRecord | null;
	storedVector: string | null;
};

/**
 * Brings the Vectorize evidence index in line with D1. Triggers in migration
 * 0021 queue each passage whose indexed state may have changed. The drain
 */
export class D1EvidenceVectorSync {
	constructor(
		private readonly database: D1RepositoryDatabase,
		private readonly index: EvidenceVectorIndex,
	) {}

	async backfillPage(limit: number): Promise<BackfillPage> {
		let remaining = limit;
		let enqueued = 0;
		let done = true;
		for (const kind of KINDS) {
			const state = await this.database
				.prepare(
					"SELECT after_passage_id, done FROM evidence_vector_backfill WHERE kind = ?",
				)
				.bind(kind)
				.first<BackfillState>();
			if (state === null || state.done === 1) continue;
			if (remaining <= 0) {
				done = false;
				break;
			}
			const requested = remaining;
			const { results } = await this.database
				.prepare(backfillPageSql(kind))
				.bind(state.after_passage_id, requested)
				.all<EmbeddingPageRow>();
			for (const row of results)
				if (row.tenant_id !== null) {
					await this.database
						.prepare(
							"INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation) VALUES (?, ?, ?, 'sync')",
						)
						.bind(row.tenant_id, kind, row.passage_id)
						.run();
					enqueued += 1;
				}
			remaining -= results.length;
			const finished = results.length < requested;
			const cursor = results.at(-1)?.passage_id ?? state.after_passage_id;
			await this.database
				.prepare(
					"UPDATE evidence_vector_backfill SET after_passage_id = ?, done = ? WHERE kind = ?",
				)
				.bind(cursor, finished ? 1 : 0, kind)
				.run();
			if (!finished) {
				done = false;
				break;
			}
		}
		return { enqueued, done };
	}

	async drain(limit: number, nowIso?: string): Promise<DrainResult> {
		const { results: rows } = await this.database
			.prepare(
				"SELECT id, tenant_id, kind, passage_id FROM evidence_vector_outbox ORDER BY id LIMIT ?",
			)
			.bind(limit)
			.all<OutboxRow>();
		if (rows.length === 0) return { drained: 0, failed: 0 };

		try {
			const planned: Planned[] = [];
			const deletes = new Map<string, string[]>();
			const seen = new Set<string>();
			const dueTenants = new Map<string, boolean>();
			for (const row of rows) {
				const key = `${row.kind}:${row.passage_id}`;
				if (seen.has(key)) continue;
				seen.add(key);
				const due =
					nowIso !== undefined &&
					(await this.isDueForDeletion(row.tenant_id, nowIso, dueTenants));
				const plan = due ? null : await this.planRow(row);
				if (plan !== null) planned.push(plan);
				else
					deletes.set(row.tenant_id, [
						...(deletes.get(row.tenant_id) ?? []),
						row.passage_id,
					]);
			}

			const missing = planned
				.filter((item) => item.storedVector === null)
				.map((item) => item.row.passage_id);
			const indexed = await this.index.fetchValues(missing);
			const upserts: EvidenceVectorRecord[] = [];
			const cleared: Planned[] = [];
			for (const item of planned) {
				const values =
					item.storedVector !== null
						? parseVector(item.storedVector)
						: indexed.get(item.row.passage_id);
				if (values === undefined)
					throw new Error(
						`evidence vector ${item.row.passage_id} is neither in D1 nor in the index`,
					);
				upserts.push({ ...(item.record as EvidenceVectorRecord), values });
				if (item.storedVector !== null) cleared.push(item);
			}

			if (upserts.length > 0) await this.index.upsert(upserts);
			for (const [namespace, ids] of deletes)
				await this.index.deleteByIds(namespace, ids);
			for (const item of cleared) await this.clearStoredVector(item);
		} catch {
			await this.changeRows(
				"UPDATE evidence_vector_outbox SET attempts = attempts + 1 WHERE id IN",
				rows.map((row) => row.id),
			);
			return { drained: 0, failed: rows.length };
		}
		await this.changeRows(
			"DELETE FROM evidence_vector_outbox WHERE id IN",
			rows.map((row) => row.id),
		);
		return { drained: rows.length, failed: 0 };
	}

	async runUntilCaughtUp(
		maxRounds: number,
		nowIso?: string,
	): Promise<CatchUpResult> {
		let enqueued = 0;
		let drained = 0;
		let failed = 0;
		for (let round = 0; round < maxRounds; round++) {
			const page = await this.backfillPage(BACKFILL_PAGE_LIMIT);
			enqueued += page.enqueued;
			const result = await this.drain(DRAIN_LIMIT, nowIso);
			drained += result.drained;
			failed += result.failed;
			if (page.done && result.drained === 0 && result.failed === 0) break;
		}
		return { enqueued, drained, failed };
	}

	private async isDueForDeletion(
		tenantId: string,
		nowIso: string,
		cache: Map<string, boolean>,
	): Promise<boolean> {
		const cached = cache.get(tenantId);
		if (cached !== undefined) return cached;
		const row = await this.database
			.prepare(
				"SELECT 1 AS due FROM tenant_contracts WHERE tenant_id = ? AND status = 'ended' AND deletion_scheduled_at_iso IS NOT NULL AND deletion_scheduled_at_iso <= ?",
			)
			.bind(tenantId, nowIso)
			.first<{ due: number }>();
		const due = row !== null;
		cache.set(tenantId, due);
		return due;
	}

	private async planRow(row: OutboxRow): Promise<Planned | null> {
		if (row.kind === "consultationPassage") {
			const state = await this.database
				.prepare(CONSULTATION_STATE_SQL)
				.bind(row.passage_id)
				.first<ConsultationState>();
			if (state === null || state.purged_at !== null) return null;
			const confirmed = state.status === "confirmed";
			return {
				row,
				storedVector: state.vector_json === "" ? null : state.vector_json,
				record: {
					id: row.passage_id,
					namespace: state.tenant_id,
					values: [],
					metadata: {
						kind: confirmed
							? "consultationPassage"
							: "consultationPassageWithdrawn",
						organizationId: state.organization_id,
						assigneeUserId: state.assignee_user_id ?? "",
					},
				},
			};
		}
		const state = await this.database
			.prepare(REFERENCE_STATE_SQL)
			.bind(row.passage_id)
			.first<ReferenceState>();
		if (state === null) return null;
		const valid = state.status === "valid";
		return {
			row,
			storedVector: state.vector_json === "" ? null : state.vector_json,
			record: {
				id: row.passage_id,
				namespace: state.tenant_id,
				values: [],
				metadata: {
					kind: valid
						? "referenceDocumentPassage"
						: "referenceDocumentPassageWithdrawn",
					organizationId: state.organization_id,
					sharedToChildOrganizations: state.shared === 1,
				},
			},
		};
	}

	private async clearStoredVector(item: Planned): Promise<void> {
		const table =
			item.row.kind === "consultationPassage"
				? "consultation_passage_embeddings"
				: "reference_document_passage_embeddings";
		await this.database
			.prepare(
				`UPDATE ${table} SET vector_json = '' WHERE passage_id = ? AND vector_json = ?`,
			)
			.bind(item.row.passage_id, item.storedVector)
			.run();
	}

	private async changeRows(
		statementStart: string,
		ids: number[],
	): Promise<void> {
		for (const chunk of chunkValues(ids, ID_CHUNK))
			await this.database
				.prepare(`${statementStart} (${inListPlaceholders(chunk.length)})`)
				.bind(...chunk)
				.run();
	}
}

const parseVector = (json: string): number[] => {
	const value: unknown = JSON.parse(json);
	if (!Array.isArray(value) || !value.every((item) => typeof item === "number"))
		throw new Error("stored embedding is not a number array");
	return value;
};
