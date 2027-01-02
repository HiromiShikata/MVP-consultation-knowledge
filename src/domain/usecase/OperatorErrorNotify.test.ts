import { describe, expect, test } from "vitest";
import type { OperatorErrorDailyCount } from "../entity/OperatorErrorDailyCount";
import type { MailSender } from "./adapter-interface/MailSender";
import type {
	OperatorErrorOccurrence,
	OperatorErrorStateRepository,
} from "./adapter-interface/repository/OperatorErrorStateRepository";
import {
	OperatorErrorDailySummaryFlush,
	OperatorErrorNotify,
	OperatorScheduledPartFailureNotify,
} from "./OperatorErrorNotify";

const OPERATOR_EMAIL = "operator@example.com";
const OCCURRED_ISO = "2026-12-31T10:00:00.000Z";
const NEXT_DAY_ISO = "2027-01-01T09:00:00.000Z";
const KIND = "GET /consultations/:id TypeError";

const createStates = () => {
	const firstUtcDateByKind = new Map<string, string>();
	const countByKindAndDate = new Map<string, number>();
	const keyOf = (kind: string, utcDate: string) => `${kind}\n${utcDate}`;
	const states: OperatorErrorStateRepository = {
		recordOccurrence: async ({ kind, utcDate }: OperatorErrorOccurrence) => {
			const isFirstOfKind = !firstUtcDateByKind.has(kind);
			if (isFirstOfKind) firstUtcDateByKind.set(kind, utcDate);
			const key = keyOf(kind, utcDate);
			countByKindAndDate.set(key, (countByKindAndDate.get(key) ?? 0) + 1);
			return { isFirstOfKind };
		},
		listCountsBefore: async (kind, utcDate) =>
			[...countByKindAndDate]
				.flatMap(
					([key, count]): (OperatorErrorDailyCount & { kind: string })[] => {
						const [countKind, countDate] = key.split("\n");
						return countKind === kind && countDate < utcDate
							? [{ kind: countKind, utcDate: countDate, count }]
							: [];
					},
				)
				.sort((a, b) => a.utcDate.localeCompare(b.utcDate))
				.map(({ utcDate, count }) => ({ utcDate, count })),
		subtractCount: async (kind, utcDate, count) => {
			const key = keyOf(kind, utcDate);
			const remaining = (countByKindAndDate.get(key) ?? 0) - count;
			if (remaining <= 0) countByKindAndDate.delete(key);
			else countByKindAndDate.set(key, remaining);
		},
		listKinds: async () => [...firstUtcDateByKind.keys()].sort(),
	};
	return { states, countByKindAndDate };
};

const createMailbox = (failingSubjectPart?: string) => {
	const sent: { to: string; subject: string; text: string }[] = [];
	const mailSender: MailSender = {
		send: async (message) => {
			if (failingSubjectPart && message.subject.includes(failingSubjectPart))
				throw new Error("mail provider rejected the message");
			sent.push(message);
		},
	};
	return { sent, mailSender };
};

describe("OperatorErrorNotify", () => {
	test("the first error of a kind is mailed at once with its diagnostics", async () => {
		const { states } = createStates();
		const { sent, mailSender } = createMailbox();

		await OperatorErrorNotify(
			{ mailSender, operatorEmail: OPERATOR_EMAIL, states },
			{
				method: "GET",
				routePath: "/consultations/:id",
				error: new TypeError("cannot read field"),
				occurredAtIso: OCCURRED_ISO,
			},
		);

		expect(sent).toHaveLength(1);
		expect(sent[0].to).toBe(OPERATOR_EMAIL);
		expect(sent[0].subject).toBe("[相談ナレッジ] 想定外のエラー: TypeError");
		expect(sent[0].text).toContain("発生日時（UTC）: 2026-12-31T10:00:00.000Z");
		expect(sent[0].text).toContain("メソッド: GET");
		expect(sent[0].text).toContain("ルートパターン: /consultations/:id");
		expect(sent[0].text).toContain("ステータス: 500");
		expect(sent[0].text).toContain("エラーの種類: TypeError");
		expect(sent[0].text).toContain("エラーメッセージ: cannot read field");
	});

	test("later errors of the same kind are not mailed and are summarized on the next UTC day", async () => {
		const { states } = createStates();
		const { sent, mailSender } = createMailbox();
		const deps = { mailSender, operatorEmail: OPERATOR_EMAIL, states };
		const occurrence = {
			method: "GET",
			routePath: "/consultations/:id",
			error: new TypeError("cannot read field"),
		};

		await OperatorErrorNotify(deps, {
			...occurrence,
			occurredAtIso: OCCURRED_ISO,
		});
		await OperatorErrorNotify(deps, {
			...occurrence,
			occurredAtIso: OCCURRED_ISO,
		});
		await OperatorErrorNotify(deps, {
			...occurrence,
			occurredAtIso: "2026-12-31T23:59:00.000Z",
		});
		expect(sent).toHaveLength(1);

		await OperatorErrorNotify(deps, {
			...occurrence,
			occurredAtIso: NEXT_DAY_ISO,
		});
		expect(sent).toHaveLength(1);

		await OperatorErrorDailySummaryFlush(deps, { nowIso: NEXT_DAY_ISO });

		expect(sent).toHaveLength(2);
		expect(sent[1].subject).toBe(`[相談ナレッジ] 1日の集計: ${KIND}`);
		expect(sent[1].text).toBe("2026-12-31（UTC）: 3 件");
	});

	test("a flush sends each day once and leaves nothing to send on the next run", async () => {
		const { states, countByKindAndDate } = createStates();
		const { sent, mailSender } = createMailbox();
		const deps = { mailSender, operatorEmail: OPERATOR_EMAIL, states };
		await OperatorErrorNotify(deps, {
			method: "GET",
			routePath: "/consultations/:id",
			error: new TypeError("first"),
			occurredAtIso: OCCURRED_ISO,
		});
		await OperatorErrorNotify(deps, {
			method: "GET",
			routePath: "/consultations/:id",
			error: new TypeError("second"),
			occurredAtIso: OCCURRED_ISO,
		});

		const first = await OperatorErrorDailySummaryFlush(deps, {
			nowIso: NEXT_DAY_ISO,
		});
		const second = await OperatorErrorDailySummaryFlush(deps, {
			nowIso: NEXT_DAY_ISO,
		});

		expect(first).toEqual({ sentKinds: [KIND] });
		expect(second).toEqual({ sentKinds: [] });
		expect(sent).toHaveLength(2);
		expect(countByKindAndDate.size).toBe(0);
	});

	test.each([
		{
			name: "an email address in the error message",
			error: new TypeError("could not reach victim@example.com"),
			detail: undefined,
			secrets: ["victim@example.com"],
		},
		{
			name: "a password and a session token in the error message",
			error: new TypeError(
				"login failed: password=hunter2 session_token=tok-abc",
			),
			detail: undefined,
			secrets: ["hunter2", "tok-abc"],
		},
		{
			name: "a bearer token and a Stripe secret key in the detail",
			error: new Error("webhook failed"),
			detail: "Authorization: Bearer abc.def.ghi sk_live_abc123",
			secrets: ["abc.def.ghi", "sk_live_abc123"],
		},
		{
			name: "a query parameter carrying a verification code",
			error: new TypeError(
				"request to /verify?code=987654&email=victim@example.com",
			),
			detail: undefined,
			secrets: ["987654", "victim@example.com"],
		},
	])(
		"the mail carries no personal data or credential for $name",
		async ({ error, detail, secrets }) => {
			const { states } = createStates();
			const { sent, mailSender } = createMailbox();

			await OperatorErrorNotify(
				{ mailSender, operatorEmail: OPERATOR_EMAIL, states },
				{
					method: "POST",
					routePath: "/sign-up/email",
					error,
					occurredAtIso: OCCURRED_ISO,
					detail,
				},
			);

			expect(sent).toHaveLength(1);
			for (const secret of secrets) expect(sent[0].text).not.toContain(secret);
			expect(sent[0].text).toContain("[REDACTED]");
		},
	);

	test("a scheduled part failure mail carries the part name and error name but not the error message", async () => {
		const { sent, mailSender } = createMailbox();

		await OperatorScheduledPartFailureNotify(
			{ mailSender, operatorEmail: OPERATOR_EMAIL },
			{
				partName: "stripe-event-sweep",
				error: new TypeError("victim@example.com secret-detail-xyz"),
			},
		);

		expect(sent).toHaveLength(1);
		expect(sent[0].subject).toBe(
			"[相談ナレッジ] 定期処理が失敗: stripe-event-sweep",
		);
		expect(sent[0].text).toContain("エラーの種類: TypeError");
		expect(sent[0].text).not.toContain("victim@example.com");
		expect(sent[0].text).not.toContain("secret-detail-xyz");
	});

	test("a failed summary mail keeps its counts and does not stop the other kinds", async () => {
		const { states, countByKindAndDate } = createStates();
		const { sent, mailSender } = createMailbox("GET /consultations/:id");
		const deps = { mailSender, operatorEmail: OPERATOR_EMAIL, states };
		await OperatorErrorNotify(deps, {
			method: "GET",
			routePath: "/consultations/:id",
			error: new TypeError("a"),
			occurredAtIso: OCCURRED_ISO,
		});
		await OperatorErrorNotify(deps, {
			method: "DELETE",
			routePath: "/users/:id",
			error: new RangeError("b"),
			occurredAtIso: OCCURRED_ISO,
		});
		await OperatorErrorNotify(deps, {
			method: "DELETE",
			routePath: "/users/:id",
			error: new RangeError("b"),
			occurredAtIso: OCCURRED_ISO,
		});

		await expect(
			OperatorErrorDailySummaryFlush(deps, { nowIso: NEXT_DAY_ISO }),
		).rejects.toThrow("operator error summary failed: 1 error(s)");

		expect(sent.map(({ subject }) => subject)).toEqual([
			"[相談ナレッジ] 想定外のエラー: TypeError",
			"[相談ナレッジ] 想定外のエラー: RangeError",
			"[相談ナレッジ] 1日の集計: DELETE /users/:id RangeError",
		]);
		expect(countByKindAndDate.get(`${KIND}\n2026-12-31`)).toBe(1);
		expect(
			countByKindAndDate.has("DELETE /users/:id RangeError\n2026-12-31"),
		).toBe(false);
	});
});
