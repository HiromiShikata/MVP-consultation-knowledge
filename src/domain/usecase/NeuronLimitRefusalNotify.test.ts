import { describe, expect, it, vi } from "vitest";
import type { MailSender } from "./adapter-interface/MailSender";
import { NeuronLimitRefusalNotify } from "./NeuronLimitRefusalNotify";

const OPERATOR_EMAIL = "operator@example.com";
const DAY_ONE_MORNING = "2026-12-31T10:00:00.000Z";
const DAY_ONE_LATE = "2026-12-31T23:59:59.000Z";
const DAY_TWO_MIDNIGHT = "2027-01-01T00:00:00.000Z";
const DAY_TWO_NOON = "2027-01-01T12:00:00.000Z";

// Fake of the persisted "notice already sent for this UTC day" state.
// claimUtcDay returns true only for the first call of a given UTC day.
const createNoticeStates = () => {
	const claimed = new Set<string>();
	return {
		claimUtcDay: vi.fn(async (utcDate: string) => {
			if (claimed.has(utcDate)) return false;
			claimed.add(utcDate);
			return true;
		}),
	};
};

const createMailSender = () => {
	const send = vi.fn(
		async (_message: { to: string; subject: string; text: string }) => {},
	);
	const sender: MailSender = { send };
	return { sender, send };
};

const refuse = (
	occurredAt: string,
	paidSignUpEnabled: boolean,
	deps: {
		noticeStates: ReturnType<typeof createNoticeStates>;
		mailSender: MailSender;
	},
) =>
	NeuronLimitRefusalNotify({
		paidSignUpEnabled,
		operatorEmail: OPERATOR_EMAIL,
		occurredAt,
		noticeStates: deps.noticeStates,
		mailSender: deps.mailSender,
	});

describe("NeuronLimitRefusalNotify (assumed contract)", () => {
	it("C5: sends the operator email exactly once for the first refusal of a UTC day", async () => {
		const noticeStates = createNoticeStates();
		const { sender, send } = createMailSender();
		await refuse(DAY_ONE_MORNING, true, { noticeStates, mailSender: sender });
		expect(send).toHaveBeenCalledTimes(1);
		expect(send.mock.calls[0]?.[0].to).toBe(OPERATOR_EMAIL);
	});

	it("C5: sends no further email for later refusals on the same UTC day", async () => {
		const noticeStates = createNoticeStates();
		const { sender, send } = createMailSender();
		await refuse(DAY_ONE_MORNING, true, { noticeStates, mailSender: sender });
		await refuse("2026-12-31T12:00:00.000Z", true, {
			noticeStates,
			mailSender: sender,
		});
		await refuse(DAY_ONE_LATE, true, { noticeStates, mailSender: sender });
		expect(send).toHaveBeenCalledTimes(1);
		for (const [message] of send.mock.calls)
			expect(message.to).toBe(OPERATOR_EMAIL);
	});

	it("C5: sends one email again for a refusal on the next UTC day", async () => {
		const noticeStates = createNoticeStates();
		const { sender, send } = createMailSender();
		await refuse(DAY_ONE_MORNING, true, { noticeStates, mailSender: sender });
		await refuse(DAY_ONE_LATE, true, { noticeStates, mailSender: sender });
		await refuse(DAY_TWO_MIDNIGHT, true, { noticeStates, mailSender: sender });
		expect(send).toHaveBeenCalledTimes(2);
		await refuse(DAY_TWO_NOON, true, { noticeStates, mailSender: sender });
		expect(send).toHaveBeenCalledTimes(2);
	});

	it("C5: the UTC day boundary, not the local day, decides the next notice", async () => {
		const noticeStates = createNoticeStates();
		const { sender, send } = createMailSender();
		await refuse("2026-12-31T23:30:00.000Z", true, {
			noticeStates,
			mailSender: sender,
		});
		await refuse("2027-01-01T00:30:00.000Z", true, {
			noticeStates,
			mailSender: sender,
		});
		expect(send).toHaveBeenCalledTimes(2);
	});

	it("C6: sends no operator email for a refused reservation while paid sign-up is off", async () => {
		const noticeStates = createNoticeStates();
		const { sender, send } = createMailSender();
		await refuse(DAY_ONE_MORNING, false, { noticeStates, mailSender: sender });
		await refuse(DAY_ONE_LATE, false, { noticeStates, mailSender: sender });
		await refuse(DAY_TWO_MIDNIGHT, false, {
			noticeStates,
			mailSender: sender,
		});
		expect(send).not.toHaveBeenCalled();
	});
});
