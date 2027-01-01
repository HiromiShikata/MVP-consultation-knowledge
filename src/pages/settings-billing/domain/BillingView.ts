export type BillingContractStatus =
	"awaitingPayment" | "active" | "paymentFailed" | "cancelScheduled" | "ended";

export type BillingUsage = {
	recordingSeconds: number;
	questionCount: number;
};

export type BillingLimit = {
	recordingMinutes: number;
	questionCount: number;
};

export type BillingContract = {
	status: BillingContractStatus;
	planId: string;
	currentPeriodStartIso: string | null;
	currentPeriodEndIso: string | null;
	cancelRequestedAtIso: string | null;
	deletionScheduledAtIso: string | null;
	monthlyAmountIncludingTaxYen: number;
	monthlyAmountExcludingTaxYen: number;
	usage: BillingUsage;
	limit: BillingLimit;
};

export type BillingPayment = {
	stripeInvoiceId: string;
	result: "succeeded" | "failed";
	amountIncludingTaxYen: number;
	occurredAtIso: string;
};

export type BillingResponse = {
	contract: BillingContract | null;
	payments: BillingPayment[];
};

export type BillingActions = {
	cancel: boolean;
	withdraw: boolean;
	portal: boolean;
	checkout: boolean;
};

export const billingActionsOf = (
	status: BillingContractStatus | null,
): BillingActions => ({
	cancel: status === "active",
	withdraw: status === "cancelScheduled",
	portal:
		status === "active" ||
		status === "cancelScheduled" ||
		status === "paymentFailed",
	checkout: status === "awaitingPayment" || status === "ended",
});

export const hoursLabel = (hours: number) => String(Number(hours.toFixed(1)));

export const recordingHoursUsedLabel = (recordingSeconds: number) =>
	hoursLabel(recordingSeconds / 3600);

export const recordingHoursLimitLabel = (recordingMinutes: number) =>
	hoursLabel(recordingMinutes / 60);

export const nextRenewalIso = (periodEndIso: string) =>
	new Date(Date.parse(periodEndIso) + 1).toISOString();

export const yenLabel = (amountYen: number) =>
	`${amountYen.toLocaleString("ja-JP")}円`;
