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
		const similarities = new Map<string, number>();
		for (const filter of evidenceVectorFilterGroups(caller)) {
			const matches = await this.index.query({
				namespace: tenantId,
				vector: queryVector,
				topK: EVIDENCE_VECTOR_TOP_K,
				filter,
			});
			for (const match of matches)
				similarities.set(
					match.id,
					Math.max(similarities.get(match.id) ?? match.score, match.score),
				);
		}
		const candidates: EvidenceCandidate[] = [];
		for (const chunk of chunkValues(
			[...similarities.keys()],
			PASSAGE_IDS_PER_READ,
		))
			for (const candidate of await listCandidatesFrom(
				this.database,
				tenantId,
				chunk,
			))
				candidates.push({
					...candidate,
					similarity: similarities.get(candidate.passageId),
				});
		return candidates;
	}
}
