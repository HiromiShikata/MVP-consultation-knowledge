import type {
	D1Database,
	ExecutionContext,
	Fetcher,
	R2Bucket,
	ScheduledController,
} from "@cloudflare/workers-types";
import { createKnowledgeApp } from "./src/adapter/endpoint/rest/createKnowledgeApp";
import type { AppDeps } from "./src/adapter/endpoint/rest/createKnowledgeApp";
import { D1ReferenceDocumentRepository } from "./src/adapter/repository/referenceDocumentRepository";
import { D1TenantAuditLogRepository } from "./src/adapter/repository/d1/D1TenantAuditLogRepository";
import { D1InvitationRepository } from "./src/adapter/repository/d1/D1InvitationRepository";
import { D1OrganizationRepository } from "./src/adapter/repository/d1/D1OrganizationRepository";
import { D1RoleRepository } from "./src/adapter/repository/d1/D1RoleRepository";
import { D1SessionRepository } from "./src/adapter/repository/d1/D1SessionRepository";
import { D1TenantRepository } from "./src/adapter/repository/d1/D1TenantRepository";
import { D1UserRepository } from "./src/adapter/repository/d1/D1UserRepository";
import { D1UserRoleGrantRepository } from "./src/adapter/repository/d1/D1UserRoleGrantRepository";
import {
	D1ConsultationRecordingRepository,
	R2ConsultationObjectStore,
} from "./src/adapter/repository/consultationRecordingRepository";
import {
	D1AiUsageRepository,
	D1ConsultationPassageEmbeddingRepository,
	D1ConsultationPassageMaskRepository,
	D1ConsultationPassageRepository,
	D1ConsultationSummaryRepository,
} from "./src/adapter/repository/d1/D1ConsultationReviewRepository";
import { hashPassword, verifyPassword } from "./src/domain/entity/UserPassword";
import { ConsultationPurge } from "./src/domain/usecase/consultationPurge";
import { D1ConsultationRepository } from "./src/adapter/repository/consultationRepository";
import { createD1QuestionRepositories } from "./src/adapter/repository/d1/D1QuestionRepository";
import { D1EvidenceVectorSync } from "./src/adapter/repository/d1/D1EvidenceVectorSync";
import {
	CloudflareEvidenceVectorIndex,
	type VectorizeIndexLike,
} from "./src/adapter/vectorize/CloudflareEvidenceVectorIndex";
import type { EvidenceVectorIndex } from "./src/domain/usecase/evidenceVectorIndex";
import {
	createConsultationAi,
	parseConsultationAiMode,
} from "./src/adapter/ai/createConsultationAi";
import { reserveNeuronBudget } from "./src/adapter/ai/neuronReservation";
import type { WorkersAiRun } from "./src/adapter/ai/WorkersAiConsultationAi";
import { embedConsultationPassages } from "./src/domain/usecase/consultationTranscription";
import type { ConsultationIndexOutcome } from "./src/domain/usecase/ConsultationStatusChange";
import { hashToken } from "./src/domain/usecase/tokenHash";
import { D1UserEmailVerificationRepository } from "./src/adapter/repository/d1/D1UserEmailVerificationRepository";
import {
	createKnowledgeExtraDeps,
	dailyNeuronLimitOf,
	notifyNeuronLimitRefusal,
	type KnowledgeWorkerEnvironment,
} from "./src/adapter/endpoint/worker/createKnowledgeExtraDeps";
import { runScheduledWork } from "./src/adapter/endpoint/worker/runScheduledWork";
import { drainTenantDataExports } from "./src/adapter/endpoint/worker/drainTenantDataExports";

type Bindings = {
	DB: D1Database;
	ASSETS: Fetcher;
	OBJECTS: R2Bucket;
	AI?: { run: WorkersAiRun };
	AI_MODE?: string;
	NODE_ENV?: string;
	/** Absent where no Vectorize index is configured; the keyword search then reads D1 directly. */
	EVIDENCE_VECTORS?: VectorizeIndexLike;
};

/** The cron that only drains the evidence vector outbox; every other cron runs the daily work. */
export const EVIDENCE_VECTOR_DRAIN_CRON = "*/5 * * * *";

type WorkerEnvironment = Bindings & KnowledgeWorkerEnvironment;

type AssetRequest = Parameters<Fetcher["fetch"]>[0];

function evidenceIndexOf(
	env: WorkerEnvironment,
): EvidenceVectorIndex | undefined {
	return env.EVIDENCE_VECTORS === undefined
		? undefined
		: new CloudflareEvidenceVectorIndex(env.EVIDENCE_VECTORS);
}

function createDeps(env: WorkerEnvironment): AppDeps {
	const consultation = new D1ConsultationRepository(env.DB);
	const recording = new D1ConsultationRecordingRepository(env.DB);
	const objects = new R2ConsultationObjectStore(env.OBJECTS);
	const aiUsage = new D1AiUsageRepository(env.DB);
	const passages = new D1ConsultationPassageRepository(env.DB);
	const masks = new D1ConsultationPassageMaskRepository(env.DB);
	const summaries = new D1ConsultationSummaryRepository(env.DB);
	const passageEmbeddings = new D1ConsultationPassageEmbeddingRepository(
		env.DB,
	);
	const consultationRepositoriesConsultations = {
		...consultation.consultations,
		purgeExpired: async (tenantId: string, nowIso: string) => {
			const expired = await consultation.consultations.listExpiredObjectKeys(
				tenantId,
				nowIso,
			);
			const ids = expired.map((item) => item.consultationId);
			await consultation.consultations.purgeByIds(tenantId, ids, nowIso);
			return ids;
		},
	};
	const mode = parseConsultationAiMode(env.AI_MODE);
	const ai = createConsultationAi({
		mode,
		nodeEnv: env.NODE_ENV,
		workersAi:
			mode === "workersAi" && env.AI
				? {
						run: env.AI.run.bind(env.AI),
						reserveNeurons: async (neurons) => {
							const now = new Date();
							const reserved = await reserveNeuronBudget(
								env.DB,
								neurons,
								now.toISOString(),
								dailyNeuronLimitOf(env),
							);
							if (!reserved) await notifyNeuronLimitRefusal(env, now);
							return reserved;
						},
						logError: (message, detail) => console.error(message, detail),
					}
				: null,
	});
	const consultationRepositories = {
		consultations: consultationRepositoriesConsultations,
		participants: consultation.participants,
		consents: consultation.consents,
		recordings: recording.recordings,
		chunks: recording.chunks,
		screenCaptures: recording.screenCaptures,
		passages,
		masks,
		summaries,
		passageEmbeddings,
		aiUsage,
		objects,
	};
	return {
		users: new D1UserRepository(env.DB),
		sessions: new D1SessionRepository(env.DB),
		invitations: new D1InvitationRepository(env.DB),
		organizations: new D1OrganizationRepository(env.DB),
		roles: new D1RoleRepository(env.DB),
		grants: new D1UserRoleGrantRepository(env.DB),
		tenants: new D1TenantRepository(env.DB),
		auditLogs: new D1TenantAuditLogRepository(env.DB),
		clock: { nowIso: () => new Date().toISOString() },
		newSessionToken: () => crypto.randomUUID(),
		newInvitationToken: () => crypto.randomUUID(),
		hashToken,
		hashPassword,
		verifyPassword,
		consultation,
		referenceDocuments: new D1ReferenceDocumentRepository(env.DB),
		ai,
		newId: () => crypto.randomUUID(),
		questionRepositories: createD1QuestionRepositories(
			env.DB,
			evidenceIndexOf(env),
		),
		consultationRepositories,
		indexConsultationPassages: async (
			target,
		): Promise<ConsultationIndexOutcome> => {
			const result = await embedConsultationPassages(
				{
					ai,
					clock: { nowIso: () => new Date().toISOString() },
					newId: () => crypto.randomUUID(),
					repositories: {
						aiUsage,
						passageEmbeddings,
					},
				},
				{
					tenantId: target.tenantId,
					consultationId: target.id,
					passages: (await passages.listByConsultation(target.id, 1000, 0))
						.items,
				},
			);
			if (result.status === "ok") return "ok";
			return result.reason === "dailyLimit" ? "aiDailyLimit" : "aiUnavailable";
		},
	};
}

const handler = {
	async fetch(request: Request, env: WorkerEnvironment, ctx: ExecutionContext) {
		if (new URL(request.url).pathname.startsWith("/api/")) {
			const extra = await createKnowledgeExtraDeps(env, new Date());
			return createKnowledgeApp(createDeps(env), extra).fetch(
				request,
				env,
				ctx,
			);
		}
		const assetUrl = new URL(request.url);
		assetUrl.pathname = "/";
		return env.ASSETS.fetch(
			new Request(assetUrl, request) as unknown as AssetRequest,
		);
	},
	async scheduled(controller: ScheduledController, env: WorkerEnvironment) {
		if (controller.cron === EVIDENCE_VECTOR_DRAIN_CRON) {
			const index = evidenceIndexOf(env);
			if (index !== undefined)
				await new D1EvidenceVectorSync(env.DB, index).runUntilCaughtUp(
					5,
					new Date().toISOString(),
				);
			try {
				await drainTenantDataExports(
					await createKnowledgeExtraDeps(env, new Date()),
				);
			} catch (error) {
				console.error("tenantDataExportDrainFailed", error);
			}
			return;
		}
		const deps = createDeps(env);
		const extra = await createKnowledgeExtraDeps(env, new Date());
		await runScheduledWork({
			nowIso: new Date().toISOString(),
			extra,
			verifications: new D1UserEmailVerificationRepository(env.DB),
			evidenceVectors: evidenceIndexOf(env),
			runConsultationPurge: async () => {
				const tenants = await deps.tenants.list();
				const result = await ConsultationPurge(
					{
						consultations: deps.consultation.consultations,
						recordings: deps.consultation.recordings,
					},
					{
						tenantIds: tenants.map((tenant) => tenant.id),
						nowIso: new Date().toISOString(),
						objects: new R2ConsultationObjectStore(env.OBJECTS),
					},
				);
				if (result.failures.length > 0) {
					for (const failure of result.failures)
						console.error("consultationPurgeFailed", failure);
					throw new Error(
						`consultationPurgeFailed: ${result.failures.length} consultation(s)`,
					);
				}
			},
		});
	},
};

export default handler;
