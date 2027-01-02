import type { D1Database } from "@cloudflare/workers-types";
import type { R2BucketObjectLike } from "../../repository/r2/R2ObjectStorage";
import { describe, expect, it, vi } from "vitest";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { TenantDataRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import type { UserEmailVerificationRepository } from "../../../domain/usecase/adapter-interface/repository/UserEmailVerificationRepository";
import type { OperatorErrorStateRepository } from "../../../domain/usecase/adapter-interface/repository/OperatorErrorStateRepository";
import { paidDepsOf, type KnowledgeExtraDeps } from "../rest/featureDeps";
import { encodeBase64Url } from "../../identity/encoding";
import { createKnowledgeExtraDeps } from "./createKnowledgeExtraDeps";
import { runScheduledWork } from "./runScheduledWork";

const nowIso = "2026-12-31T00:00:00.000Z";
const fakeDb = {} as unknown as D1Database;
const fakeBucket = {} as unknown as R2BucketObjectLike;
const fakeKey = encodeBase64Url(new Uint8Array(32).fill(7));

const verificationsSpy = () => {
	const cutoffs: string[] = [];
	const verifications = {
		deleteExpiredWithoutSignUpBefore: async (cutoff: string) => {
			cutoffs.push(cutoff);
		},
	} as unknown as UserEmailVerificationRepository;
	return { verifications, cutoffs };
};

const paidExtraWith = async (options: {
	tenantDataFails: boolean;
	sent: Parameters<MailSender["send"]>[0][];
}): Promise<KnowledgeExtraDeps> => {
	const extra = await createKnowledgeExtraDeps(
		{
			DB: fakeDb,
			OBJECTS: fakeBucket,
			SECRET_ENCRYPTION_KEY: fakeKey,
			CODE_HASH_KEY: fakeKey,
			SES_REGION: "ap-northeast-1",
			SES_ACCESS_KEY_ID: "test-access-key-id",
			SES_SECRET_ACCESS_KEY: "test-secret-access-key",
			AI_DAILY_NEURON_LIMIT: "100",
			MAIL_FROM_ADDRESS: "noreply@example.com",
			OPERATOR_EMAIL: "operator@example.com",
			PAID_SIGN_UP_ENABLED: "true",
			APP_BASE_URL: "https://knowledge.example.com",
			STRIPE_SECRET_KEY: "stripe-test-secret-value",
			STRIPE_WEBHOOK_SECRET: "stripe-test-webhook-value",
			PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "980",
			PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1078",
			PAID_PLAN_MONTHLY_RECORDING_MINUTES: "120",
			PAID_PLAN_MONTHLY_QUESTION_COUNT: "200",
			PAID_PLAN_STRIPE_PRICE_ID: "price_test",
			PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_test",
		},
		new Date(nowIso),
	);
	const paid = paidDepsOf(extra as KnowledgeExtraDeps);
	if (paid === null) throw new Error("expected paid deps");
	const tenantData = {
		listTenantIdsDueForDeletion: async () => {
			if (options.tenantDataFails) throw new Error("tenant store unavailable");
			return [];
		},
	} as unknown as TenantDataRepository;
	const states = {
		listKinds: async () => [],
	} as unknown as OperatorErrorStateRepository;
	const mailSender: MailSender = {
		send: async (message) => {
			options.sent.push(message);
		},
	};
	return {
		...paid,
		audit: { ...paid.audit, tenantData },
		operatorErrors: { ...paid.operatorErrors, states, mailSender },
		attemptLimits: {
			reserve: async () => ({
				allowed: true as const,
				windowStartIso: "1970-01-01T00:00:00.000Z",
			}),
			release: async () => undefined,
			deleteWindowsStartedBefore: async () => undefined,
		},
	};
};

describe("runScheduledWork", () => {
	it("runs only the consultation purge when no extra deps exist", async () => {
		const { verifications, cutoffs } = verificationsSpy();
		const runConsultationPurge = vi.fn(async () => undefined);
		await runScheduledWork({
			nowIso,
			extra: undefined,
			verifications,
			runConsultationPurge,
		});
		expect(runConsultationPurge).toHaveBeenCalledTimes(1);
		expect(cutoffs).toEqual([]);
	});

	it("keeps running the other parts when one fails, then reports that failure", async () => {
		const sent: Parameters<MailSender["send"]>[0][] = [];
		const extra = await paidExtraWith({ tenantDataFails: true, sent });
		const { verifications, cutoffs } = verificationsSpy();
		const runConsultationPurge = vi.fn(async () => undefined);
		await expect(
			runScheduledWork({
				nowIso,
				extra,
				verifications,
				runConsultationPurge,
			}),
		).rejects.toThrow("tenant store unavailable");
		expect(runConsultationPurge).toHaveBeenCalledTimes(1);
		expect(cutoffs).toHaveLength(1);
		expect(
			sent.some(
				(message) =>
					message.subject.includes("TenantDataPurge") &&
					message.to === "operator@example.com",
			),
		).toBe(true);
	});

	it("reports every failing part together as one aggregate error", async () => {
		const sent: Parameters<MailSender["send"]>[0][] = [];
		const extra = await paidExtraWith({ tenantDataFails: true, sent });
		const { verifications, cutoffs } = verificationsSpy();
		const error = await runScheduledWork({
			nowIso,
			extra,
			verifications,
			runConsultationPurge: async () => {
				throw new Error("consultation store unavailable");
			},
		}).catch((reason: unknown) => reason);
		expect(error).toBeInstanceOf(AggregateError);
		expect((error as AggregateError).errors).toHaveLength(2);
		expect(cutoffs).toHaveLength(1);
	});
});
