import { describe, expect, it } from "vitest";
import type {
	Consultation,
	ConsultationConsent,
	ConsultationParticipant,
	ConsultationStatus,
} from "../consultation/types";
import {
	ConsultationConsentDecide,
	ConsultationParticipantRemove,
} from "./consultationConsent";
import type { ConsultationManagementRepositories } from "./consultationManagementPorts";

const consultation = (status: ConsultationStatus): Consultation => ({
	id: "c1",
	tenantId: "t",
	organizationId: "o",
	assigneeUserId: "u",
	title: "t",
	scheduledAt: "2026-12-28T00:00:00.000Z",
	plannedMicrophone: "builtin",
	plannedCaptureSource: "fullScreen",
	status,
	failureCode: null,
	createdByUserId: "u",
	createdAt: "2026-12-28T00:00:00.000Z",
	retentionUntilAt: "2029-12-28T00:00:00.000Z",
	confirmedAt: null,
	confirmedByUserId: null,
	purgedAt: null,
});

const participants: ConsultationParticipant[] = [
	{ id: "p1", consultationId: "c1", displayName: "A", position: 1 },
	{ id: "p2", consultationId: "c1", displayName: "B", position: 2 },
];

function repos(consents: ConsultationConsent[], latestId = "notice-2") {
	const upserted: ConsultationConsent[] = [];
	const deleted: string[] = [];
	const value = {
		privacyNotices: { findLatest: async () => ({ id: latestId }) },
		participants: {
			findById: async (_c: string, id: string) =>
				participants.find((p) => p.id === id) ?? null,
			listByConsultation: async () => participants,
			delete: async (_c: string, id: string) => {
				deleted.push(id);
			},
		},
		consents: {
			listByConsultation: async () => consents,
			upsert: async (row: ConsultationConsent) => {
				upserted.push(row);
			},
		},
	} as unknown as ConsultationManagementRepositories;
	return { value, upserted, deleted };
}

const granted: ConsultationConsent = {
	participantId: "p1",
	decision: "granted",
	privacyNoticeVersionId: "notice-2",
	decidedByUserId: "u",
	decidedAt: "2026-12-27T00:00:00.000Z",
};
const NOW = "2026-12-28T00:00:00.000Z";

describe("ConsultationConsentDecide", () => {
	it.each([
		{ name: "same decision", decision: "granted" as const, ok: true },
		{ name: "different decision", decision: "declined" as const, ok: false },
	])("handles an insert race with a $name", async ({ decision, ok }) => {
		const stored = { ...granted };
		let reads = 0;
		const { value } = repos([]);
		value.consents = {
			listByConsultation: async () => {
				reads += 1;
				return reads === 1 ? [] : [stored];
			},
			insertIfAbsent: async () => false,
			upsert: async () => undefined,
		};
		const result = await ConsultationConsentDecide(value, {
			consultation: consultation("registered"),
			participantId: "p1",
			decision,
			privacyNoticeVersionId: "notice-2",
			actorUserId: "u",
			nowIso: NOW,
		});
		if (ok) {
			expect(result).toEqual({ ok: true, consent: stored, changed: false });
		} else {
			expect(result).toEqual({
				ok: false,
				reason: "consentAlreadyDecided",
			});
		}
	});

	it("allows only one winner when opposite decisions race", async () => {
		const stored: ConsultationConsent[] = [];
		let reads = 0;
		let releaseReads!: () => void;
		const bothRead = new Promise<void>((resolve) => {
			releaseReads = resolve;
		});
		const value = repos([]).value;
		value.consents = {
			listByConsultation: async () => {
				reads += 1;
				if (reads === 2) releaseReads();
				await bothRead;
				return [...stored];
			},
			upsert: async (row: ConsultationConsent) => {
				stored.push(row);
			},
		};
		const input = (decision: "granted" | "declined") => ({
			consultation: consultation("registered"),
			participantId: "p1",
			decision,
			privacyNoticeVersionId: "notice-2",
			actorUserId: "u",
			nowIso: NOW,
		});
		const results = await Promise.all([
			ConsultationConsentDecide(value, input("granted")),
			ConsultationConsentDecide(value, input("declined")),
		]);
		expect(results.filter((result) => result.ok)).toHaveLength(1);
		expect(results.filter((result) => !result.ok)).toHaveLength(1);
		expect(results.find((result) => !result.ok)).toEqual({
			ok: false,
			reason: "consentAlreadyDecided",
		});
		expect(stored).toHaveLength(1);
		const later = await ConsultationConsentDecide(
			value,
			input(stored[0].decision === "granted" ? "declined" : "granted"),
		);
		expect(later).toEqual({ ok: false, reason: "consentAlreadyDecided" });
	});

	it("rejects a sequential decision that differs from the stored decision", async () => {
		const { value } = repos([]);
		const stored: ConsultationConsent[] = [];
		value.consents = {
			listByConsultation: async () => stored,
			upsert: async (row: ConsultationConsent) => void stored.push(row),
		};
		const input = (decision: "granted" | "declined") => ({
			consultation: consultation("registered"),
			participantId: "p1",
			decision,
			privacyNoticeVersionId: "notice-2",
			actorUserId: "u",
			nowIso: NOW,
		});
		expect(
			await ConsultationConsentDecide(value, input("declined")),
		).toMatchObject({ ok: true });
		expect(await ConsultationConsentDecide(value, input("granted"))).toEqual({
			ok: false,
			reason: "consentAlreadyDecided",
		});
		expect(stored[0]?.decision).toBe("declined");
	});

	it.each([
		{
			name: "records a new decision on a registered consultation",
			status: "registered" as const,
			consents: [],
			participantId: "p1",
			decision: "granted" as const,
			notice: "notice-2",
			ok: true,
			changed: true,
		},
		{
			name: "answers 200 without change for the same decision",
			status: "awaitingReview" as const,
			consents: [granted],
			participantId: "p1",
			decision: "granted" as const,
			notice: "notice-2",
			ok: true,
			changed: false,
		},
		{
			name: "rejects a different decision with consentAlreadyDecided",
			status: "registered" as const,
			consents: [granted],
			participantId: "p1",
			decision: "declined" as const,
			notice: "notice-2",
			ok: false,
			reason: "consentAlreadyDecided",
		},
		{
			name: "rejects an old notice version with privacyNoticeChanged",
			status: "registered" as const,
			consents: [],
			participantId: "p1",
			decision: "granted" as const,
			notice: "notice-1",
			ok: false,
			reason: "privacyNoticeChanged",
		},
		{
			name: "rejects a new decision after registration with stateConflict",
			status: "recording" as const,
			consents: [],
			participantId: "p1",
			decision: "granted" as const,
			notice: "notice-2",
			ok: false,
			reason: "stateConflict",
		},
		{
			name: "returns notFound for an unknown participant",
			status: "registered" as const,
			consents: [],
			participantId: "missing",
			decision: "granted" as const,
			notice: "notice-2",
			ok: false,
			reason: "notFound",
		},
	])(
		"$name",
		async ({
			status,
			consents,
			participantId,
			decision,
			notice,
			ok,
			reason,
			changed,
		}) => {
			const { value, upserted } = repos(consents);
			const result = await ConsultationConsentDecide(value, {
				consultation: consultation(status),
				participantId,
				decision,
				privacyNoticeVersionId: notice,
				actorUserId: "u",
				nowIso: NOW,
			});
			expect(result.ok).toBe(ok);
			if (result.ok) {
				expect(result.changed).toBe(changed);
				expect(upserted).toHaveLength(changed ? 1 : 0);
			} else expect(result.reason).toBe(reason);
		},
	);
});

describe("ConsultationParticipantRemove", () => {
	it.each([
		{
			name: "removes a declined or undecided participant",
			status: "registered" as const,
			consents: [] as ConsultationConsent[],
			participantId: "p2",
			ok: true,
			deleted: true,
		},
		{
			name: "answers ok without deleting an unknown participant",
			status: "registered" as const,
			consents: [] as ConsultationConsent[],
			participantId: "missing",
			ok: true,
			deleted: false,
		},
		{
			name: "refuses a granted participant",
			status: "registered" as const,
			consents: [granted],
			participantId: "p1",
			ok: false,
			reason: "consentAlreadyDecided",
		},
		{
			name: "refuses removal after registration",
			status: "recording" as const,
			consents: [] as ConsultationConsent[],
			participantId: "p2",
			ok: false,
			reason: "stateConflict",
		},
	])(
		"$name",
		async ({ status, consents, participantId, ok, deleted, reason }) => {
			const { value, deleted: removed } = repos(consents);
			const result = await ConsultationParticipantRemove(value, {
				consultation: consultation(status),
				participantId,
			});
			expect(result.ok).toBe(ok);
			expect(removed.length > 0).toBe(deleted ?? false);
			if (!result.ok) expect(result.reason).toBe(reason);
		},
	);

	it("refuses to remove the last remaining participant", async () => {
		const { value, deleted } = repos([]);
		const single = {
			...value,
			participants: {
				...value.participants,
				listByConsultation: async () => [participants[0]],
			},
		} as unknown as ConsultationManagementRepositories;
		const result = await ConsultationParticipantRemove(single, {
			consultation: consultation("registered"),
			participantId: "p1",
		});
		expect(result).toEqual({ ok: false, reason: "stateConflict" });
		expect(deleted).toHaveLength(0);
	});
});
