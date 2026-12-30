import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(() => cleanup());
vi.mock("@storybook/react", async () => {
	const actual =
		await vi.importActual<typeof import("@storybook/react")>(
			"@storybook/react",
		);
	return {
		...actual,
		composeStories: (stories: Record<string, unknown>) => ({
			Default: stories.Default,
		}),
	};
});

(globalThis as typeof globalThis & { vi: typeof vi }).vi = vi;
