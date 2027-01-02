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

export type NeuronReservation = "reserved" | "limitReached" | "unavailable";

export type ReserveAiNeuronsDeps = {
	reserveNeuronBudget: typeof reserveNeuronBudget;
	logError: (message: string, detail?: string) => void;
};

export async function reserveAiNeurons(
	input: ReserveAiNeuronsInput,
	deps: ReserveAiNeuronsDeps,
): Promise<NeuronReservation> {
	const { db, neurons, now, limitSetting } = input;
	if (limitSetting === undefined || limitSetting.trim() === "") {
		deps.logError(
			"AI daily neuron limit setting is missing",
			"AI_DAILY_NEURON_LIMIT is unset or empty; AI stays off until it is set",
		);
		return "unavailable";
	}
	const limit = parseDailyNeuronLimit(limitSetting);
	if (limit === 0) {
		if (Number(limitSetting) !== 0) {
			deps.logError(
				"AI daily neuron limit setting is invalid",
				"AI_DAILY_NEURON_LIMIT must be a number from 0 to 9000",
			);
		}
		return "unavailable";
	}
	try {
		return (await deps.reserveNeuronBudget(db, neurons, now, limit))
			? "reserved"
			: "limitReached";
	} catch (error) {
		deps.logError(
			"AI neuron budget reservation failed",
			error instanceof Error ? error.message : String(error),
		);
		return "unavailable";
	}
}
