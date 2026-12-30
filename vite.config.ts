import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
	plugins: [react()],
	test: {
		projects: [
			{
				extends: true,
				test: {
					name: "node",
					environment: "node",
					include: ["**/*.test.ts"],
					setupFiles: ["./vitest.setup.ts"],
				},
			},
			{
				extends: true,
				test: {
					name: "dom",
					environment: "jsdom",
					include: ["**/*.test.tsx"],
					setupFiles: ["./vitest.setup.ts"],
				},
			},
		],
	},
	build: { outDir: "dist" },
});
