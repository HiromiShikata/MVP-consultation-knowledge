export const errorKindOf = (error: unknown): string =>
	error instanceof Error ? error.name : "nonError";
