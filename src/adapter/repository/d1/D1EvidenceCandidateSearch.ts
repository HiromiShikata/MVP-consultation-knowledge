import {
	evidenceVectorFilterGroups,
	EVIDENCE_VECTOR_TOP_K,
} from "../../../domain/question/evidenceVectorFilter";
import type { EvidenceVectorIndex } from "../../../domain/usecase/evidenceVectorIndex";
import type {
	EvidenceCandidate,
	QuestionCaller,
} from "../../../domain/usecase/questionPorts";
import { listCandidatesFrom } from "./D1QuestionRepository";
import { chunkValues, type D1RepositoryDatabase } from "./D1RepositoryDatabase";

/** Each chunk binds the tenant and the ids twice, which stays under D1's 100-parameter limit. */
const PASSAGE_IDS_PER_READ = 40;

/**
 * Finds evidence candidates for a question. Without an index it reads every
 * candidate of the tenant, as before. With an index it asks Vectorize for the
 * passages that match each visibility group (at most four queries, each with a
 * topK of 100), then re-reads only those passages from D1, so the rows read
 * grow with the result and not with the number of recordings. The caller still
 * applies the exact visibility rule to the result.
 */
export class D1EvidenceCandidateSearch {
	constructor(
		private readonly database: D1RepositoryDatabase,
		private readonly index?: EvidenceVectorIndex,
	) {}

	async searchCandidates(
		tenantId: string,
		caller: QuestionCaller,
		queryVector: number[],
	): Promise<EvidenceCandidate[]> {
		if (this.index === undefined)
			return listCandidatesFrom(this.database, tenantId, null);
		const passageIds = new Set<string>();
		for (const filter of evidenceVectorFilterGroups(caller)) {
			const ids = await this.index.query({
				namespace: tenantId,
				vector: queryVector,
				topK: EVIDENCE_VECTOR_TOP_K,
				filter,
			});
			for (const id of ids) passageIds.add(id);
		}
		const candidates: EvidenceCandidate[] = [];
		for (const chunk of chunkValues([...passageIds], PASSAGE_IDS_PER_READ))
			candidates.push(
				...(await listCandidatesFrom(this.database, tenantId, chunk)),
			);
		return candidates;
	}
}
