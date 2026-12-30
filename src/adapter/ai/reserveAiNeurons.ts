import type { D1Database } from "@cloudflare/workers-types";
import type { readAccountNeuronUsage } from "./accountNeuronUsage";
import {
	parseDailyNeuronLimit,
	type reserveNeuronBudget,
} from "./neuronReservation";

export type ReserveAiNeuronsInput = {
	db: D1Database;
	neurons: number;
	now: string;
	limitSetting: string | undefined;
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
	const { db, neurons, now, limitSetting, accountId, token } = input;
	const limit = parseDailyNeuronLimit(limitSetting);
	if (limitSetting !== undefined) {
		const trimmed = limitSetting.trim();
		if (limit === 0 && !(trimmed !== "" && Number(trimmed) === 0)) {
			deps.logError(
				"AI daily neuron limit setting is invalid",
				"AI_DAILY_NEURON_LIMIT must be a number from 0 to 9000",
			);
			return false;
		}
	}
	if (limit === 0) return false;
	if (
		(accountId !== undefined || token !== undefined) &&
		(!accountId || !token)
	) {
		deps.logError(
			"AI account usage settings are incomplete",
			"set both AI_ACCOUNT_USAGE_ACCOUNT_ID and AI_ACCOUNT_USAGE_TOKEN",
		);
		return false;
	}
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
