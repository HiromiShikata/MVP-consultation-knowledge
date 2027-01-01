import type { D1Database } from "@cloudflare/workers-types";
import {
	parseDailyNeuronLimit,
	type reserveNeuronBudget,
} from "./neuronReservation";

export type ReserveAiNeuronsInput = {
	db: D1Database;
	neurons: number;
	now: string;
	limitSetting: string | undefined;
};

export type ReserveAiNeuronsDeps = {
	reserveNeuronBudget: typeof reserveNeuronBudget;
	logError: (message: string, detail?: string) => void;
};

export async function reserveAiNeurons(
	input: ReserveAiNeuronsInput,
	deps: ReserveAiNeuronsDeps,
): Promise<boolean> {
	const { db, neurons, now, limitSetting } = input;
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
	try {
		return await deps.reserveNeuronBudget(db, neurons, now, limit);
	} catch (error) {
		deps.logError(
			"AI neuron budget reservation failed",
			error instanceof Error ? error.message : String(error),
		);
		return false;
	}
}
