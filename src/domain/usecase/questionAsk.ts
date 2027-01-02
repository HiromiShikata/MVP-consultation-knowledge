import {
	evidenceConflictAnswerSupported,
	evidenceConflictParse,
} from "../consultation/evidenceConflict";
import { evidenceTrustAssess } from "../consultation/evidenceTrust";
import type {
	AnswerCitation,
	Question,
	QuestionAnswer,
} from "../consultation/types";
import {
	canViewConsultation,
	canViewReferenceDocument,
} from "../consultation/consultationVisibility";
import { oneCandidatePerText, rankEvidence } from "../question/questionRules";
import { loadQuestionDetail, type QuestionDetailView } from "./questionDetail";
import {
	addTenantQuestionCount,
	refundTenantQuestionCount,
} from "./tenantMonthlyUsageLimit";
import type {
	EvidenceCandidate,
	QuestionAiUsageRecord,
	QuestionCaller,
	QuestionPorts,
} from "./questionPorts";

export type QuestionAskResult =
	| { status: "created"; detail: QuestionDetailView }
	| { status: "existing"; detail: QuestionDetailView }
	| { status: "conflict" }
	| { status: "notFound" }
	| { status: "aiUnavailable" }
	| { status: "aiDailyLimit" }
	| {
			status: "monthlyUsageLimitReached";
			limitKind: "recordingSeconds" | "questionCount";
			resetAtIso: string;
	  };

type AskInput = { questionId: string; text: string };

const modelIdOf = (ports: Pick<QuestionPorts, "ai">, modelId: string) =>
	ports.ai.mode === "fixture" ? `fixture:${modelId}` : modelId;

const isVisibleCandidate = (
	candidate: EvidenceCandidate,
	caller: QuestionCaller,
): boolean =>
	candidate.kind === "consultationPassage"
		? canViewConsultation(
				{
					assigneeUserId: candidate.assigneeUserId,
					organizationId: candidate.organizationId,
				},
				{ userId: caller.userId },
				caller.askScope,
			)
		: canViewReferenceDocument(
				{
					organizationId: candidate.organizationId,
					sharedToChildOrganizations: candidate.sharedToChildOrganizations,
				},
				caller.documentScope ?? caller.askScope,
				caller.organizations,
			);

export async function questionAsk(
	ports: QuestionPorts,
	caller: QuestionCaller,
	input: AskInput,
): Promise<QuestionAskResult> {
	const existing = await ports.questions.findById(
		caller.tenantId,
		input.questionId,
	);
	if (existing !== null) {
		if (existing.askedByUserId !== caller.userId) return { status: "notFound" };
		if (existing.text !== input.text) return { status: "conflict" };
		return {
			status: "existing",
			detail: await loadQuestionDetail(ports, caller, existing),
		};
	}
	const countNowIso = ports.clock.nowIso();
	let counted = false;
	if (ports.tenantUsage) {
		const outcome = await addTenantQuestionCount(ports.tenantUsage, {
			tenantId: caller.tenantId,
			nowIso: countNowIso,
		});
		if (outcome.counted && outcome.status === "limitReached")
			return {
				status: "monthlyUsageLimitReached",
				limitKind: outcome.limitKind,
				resetAtIso: outcome.resetAtIso,
			};
		counted = outcome.counted;
	}
	const refund = async (): Promise<void> => {
		if (counted && ports.tenantUsage)
			await refundTenantQuestionCount(ports.tenantUsage, {
				tenantId: caller.tenantId,
				nowIso: countNowIso,
			});
	};
	const embedded = await ports.ai.embed({
		texts: [input.text],
		subject: { kind: "question", id: input.questionId },
	});
	if (embedded.status === "failed") {
		await refund();
		return {
			status:
				embedded.reason === "dailyLimit" ? "aiDailyLimit" : "aiUnavailable",
		};
	}
	const questionVector = embedded.vectors[0];
	if (questionVector === undefined) {
		await refund();
		return { status: "aiUnavailable" };
	}

	const question: Question = {
		id: input.questionId,
		tenantId: caller.tenantId,
		askedByUserId: caller.userId,
		text: input.text,
		askedAt: ports.clock.nowIso(),
	};
	const usage: QuestionAiUsageRecord[] = [
		{
			id: ports.newId(),
			tenantId: caller.tenantId,
			operation: "embedding",
			modelId: modelIdOf(ports, embedded.modelId),
			questionId: question.id,
			inputUnits: input.text.length,
			outputUnits: 0,
			createdAt: question.askedAt,
		},
	];

	const visible = oneCandidatePerText(
		(
			await ports.evidence.searchCandidates(
				caller.tenantId,
				caller,
				questionVector,
			)
		).filter((candidate) => isVisibleCandidate(candidate, caller)),
	);
	const ranked = rankEvidence(questionVector, visible);
	const evidenceById = new Map(
		ranked.map((scored) => [scored.evidence.passageId, scored]),
	);

	let answer: QuestionAnswer = {
		questionId: question.id,
		status: "noEvidence",
		answerText: null,
		modelId: null,
		answeredAt: question.askedAt,
	};
	let citations: AnswerCitation[] = [];
	let conflictsToSave: [string, string][] = [];
	if (ranked.length > 0) {
		const sources = await ports.evidence.findCitationSources(
			caller.tenantId,
			ranked.map(({ evidence }) => ({
				kind: evidence.kind,
				passageId: evidence.passageId,
			})),
		);
		const evidence = ranked.map((scored) => ({
			id: scored.evidence.passageId,
			kind: scored.evidence.kind,
			text: scored.evidence.text,
			sourceName:
				scored.evidence.kind === "referenceDocumentPassage"
					? scored.evidence.name
					: scored.evidence.trustSource?.kind === "statement" &&
							scored.evidence.trustSource.speakerUserId
						? (sources.consultationPassages.get(scored.evidence.passageId)
								?.speakerName ?? null)
						: null,
			trustLevel: scored.evidence.trustSource
				? evidenceTrustAssess(
						scored.evidence.trustSource,
						caller.minimumExperienceYears,
					).level
				: ("low" as const),
		}));
		const answered = await ports.ai.answer({
			question: input.text,
			evidence,
			subject: { kind: "question", id: input.questionId },
		});
		if (answered.status === "failed") {
			await refund();
			return {
				status:
					answered.reason === "dailyLimit" ? "aiDailyLimit" : "aiUnavailable",
			};
		}
		const answerModelId = modelIdOf(ports, ports.ai.modelIds.answer);
		usage.push({
			id: ports.newId(),
			tenantId: caller.tenantId,
			operation: "answer",
			modelId: answerModelId,
			questionId: question.id,
			inputUnits:
				input.text.length +
				evidence.reduce((total, item) => total + item.text.length, 0),
			outputUnits: answered.answerText?.length ?? 0,
			createdAt: question.askedAt,
		});
		const citedIds = new Set(answered.citedEvidenceIds);
		const allCitedAreCandidates = [...citedIds].every((id) =>
			evidenceById.has(id),
		);
		const conflicts = evidenceConflictParse(
			answered.conflictingEvidenceIds,
			evidence.map((item) => item.id),
		);
		const trustLevels = new Map(
			evidence.map((item) => [item.id, item.trustLevel]),
		);
		const answerable =
			answered.answerable &&
			answered.answerText !== null &&
			citedIds.size > 0 &&
			allCitedAreCandidates &&
			evidenceConflictAnswerSupported([...citedIds], conflicts, trustLevels);
		if (answerable) {
			conflictsToSave = conflicts;
			const displayIds = new Set([...citedIds, ...conflicts.flat()]);
			answer = {
				questionId: question.id,
				status: "answered",
				answerText: answered.answerText,
				modelId: answerModelId,
				answeredAt: question.askedAt,
			};
			citations = ranked
				.filter((scored) => displayIds.has(scored.evidence.passageId))
				.map((scored, index) => ({
					kind: scored.evidence.kind,
					passageId: scored.evidence.passageId,
					rank: index + 1,
					score: scored.score,
				}));
		}
	}
	try {
		await ports.questions.insertWithAnswer(
			question,
			answer,
			citations,
			usage,
			conflictsToSave,
		);
	} catch (error) {
		await refund();
		throw error;
	}
	return {
		status: "created",
		detail: await loadQuestionDetail(ports, caller, question),
	};
}
