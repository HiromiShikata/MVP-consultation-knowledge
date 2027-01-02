import type { BillingContract } from "../../settings-billing/domain/BillingView";

export type TenantAccessStopKind =
	"awaitingPayment" | "paymentFailed" | "ended";

export const tenantAccessStopKindOf = (
	contract: BillingContract | null,
): TenantAccessStopKind | null => {
	if (contract === null) return null;
	switch (contract.status) {
		case "active":
		case "cancelScheduled":
			return null;
		case "awaitingPayment":
			return "awaitingPayment";
		case "paymentFailed":
			return "paymentFailed";
		case "ended":
			return "ended";
	}
};
