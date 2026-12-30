import type { D1Database } from "@cloudflare/workers-types";
import type { readAccountNeuronUsage } from "./accountNeuronUsage";
import type { reserveNeuronBudget } from "./neuronReservation";

export type ReserveAiNeuronsInput = {
	db: D1Database;
	neurons: number;
	now: string;
	limit: number;
	accountId: string | undefined;
	token: string | undefined;
};

export type ReserveAiNeuronsDeps = {
	readAccountNeuronUsage: typeof readAccountNeuronUsage;
	reserveNeuronBudget: typeof reserveNeuronBudget;
	logError: (message: string, detail: string) => void;
};

export async function reserveAiNeurons(
	input: ReserveAiNeuronsInput,
	deps: ReserveAiNeuronsDeps,
): Promise<boolean> {
	const { db, neurons, now, limit, accountId, token } = input;
	if (limit === 0) return false;
	if (
		(accountId !== undefined || token !== undefined) &&
		(!accountId || !token)
	)
		return false;
	try {
		const accountNeurons =
			accountId && token
				? await deps.readAccountNeuronUsage(accountId, token, now)
				: undefined;
		return await deps.reserveNeuronBudget(db, neurons, now, {
			limit,
			accountNeurons,
		});
	} catch (error) {
		deps.logError(
			"AI neuron budget reservation failed",
			error instanceof Error ? error.message : String(error),
		);
		return false;
	}
}
