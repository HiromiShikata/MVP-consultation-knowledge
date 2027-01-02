import type { TenantContract } from "../entity/TenantContract";

export type TenantAccess = {
	consultationsAndQuestions: boolean;
	billingAndExport: boolean;
};

export function TenantAccessResolve(input: {
	contract: TenantContract | null;
	nowIso: string;
}): TenantAccess {
	const contract = input.contract;
	if (!contract)
		return { consultationsAndQuestions: true, billingAndExport: true };
	switch (contract.status) {
		case "active":
		case "cancelScheduled":
			return { consultationsAndQuestions: true, billingAndExport: true };
		case "awaitingPayment":
		case "paymentFailed":
			return { consultationsAndQuestions: false, billingAndExport: true };
		case "ended": {
			const deletionScheduledAtIso = contract.deletionScheduledAtIso;
			return {
				consultationsAndQuestions: false,
				billingAndExport:
					deletionScheduledAtIso !== null &&
					input.nowIso < deletionScheduledAtIso,
			};
		}
	}
}
