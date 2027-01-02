export type TenantAccessStop = {
	kind: "awaitingPayment" | "paymentFailed" | "ended";
	deletionScheduledAtIso: string | null;
};
