import type { ConsultationAi } from "../../domain/usecase/consultationPorts";
import { FixtureConsultationAi } from "./FixtureConsultationAi";
import {
	type WorkersAiDependencies,
	WorkersAiConsultationAi,
} from "./WorkersAiConsultationAi";

export type ConsultationAiMode = "fixture" | "workersAi";

export const parseConsultationAiMode = (
	value: string | undefined,
): ConsultationAiMode => {
	if (value === "fixture" || value === "workersAi") return value;
	throw new Error(
		`AI_MODE must be "fixture" or "workersAi", got ${JSON.stringify(value)}`,
	);
};

export const assertConsultationAiModeAllowed = (
	mode: ConsultationAiMode,
	nodeEnv: string | undefined,
): void => {
	if (mode === "fixture" && nodeEnv === "production")
		throw new Error("AI_MODE=fixture is not allowed when NODE_ENV=production");
};

export const createConsultationAi = (input: {
	mode: ConsultationAiMode;
	nodeEnv: string | undefined;
	workersAi: WorkersAiDependencies | null;
}): ConsultationAi => {
	assertConsultationAiModeAllowed(input.mode, input.nodeEnv);
	if (input.mode === "fixture") return new FixtureConsultationAi();
	if (input.workersAi === null)
		throw new Error("AI_MODE=workersAi requires the AI binding");
	return new WorkersAiConsultationAi(input.workersAi);
};
