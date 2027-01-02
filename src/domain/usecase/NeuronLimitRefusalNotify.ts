import type { MailSender } from "./adapter-interface/MailSender";

export type NeuronLimitNoticeStates = {
	/** Resolves true only for the first claim of a given UTC day. */
	claimUtcDay(utcDate: string, notifiedAtIso: string): Promise<boolean>;
};

export async function NeuronLimitRefusalNotify(input: {
	paidSignUpEnabled: boolean;
	operatorEmail: string;
	occurredAt: string;
	noticeStates: NeuronLimitNoticeStates;
	mailSender: MailSender;
}): Promise<void> {
	if (!input.paidSignUpEnabled) return;
	const utcDate = new Date(input.occurredAt).toISOString().slice(0, 10);
	const claimed = await input.noticeStates.claimUtcDay(
		utcDate,
		input.occurredAt,
	);
	if (!claimed) return;
	await input.mailSender.send({
		to: input.operatorEmail,
		subject: `AI の 1 日の上限に達しました（UTC ${utcDate}）`,
		text: `AI の 1 日の利用上限に達したため、UTC ${utcDate} の AI を使う要求を以後拒否しています。上限は AI_DAILY_NEURON_LIMIT で変更できます。この通知は同じ UTC 日に 1 回だけ送ります。`,
	});
}
