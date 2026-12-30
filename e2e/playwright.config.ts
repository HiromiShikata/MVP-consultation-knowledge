import { defineConfig } from "@playwright/test";

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error("BASE_URL is required");

export default defineConfig({
	fullyParallel: true,
	reporter: [["list"]],
	use: { baseURL },
	projects: [
		{
			name: "api",
			testDir: "./backend/acceptance",
			testMatch: /api-.*\.spec\.ts$/,
		},
		{
			name: "ui",
			testDir: "./acceptance",
			testMatch: /ui-.*\.spec\.ts$/,
			use: {
				browserName: "chromium",
				launchOptions: {
					args: [
						"--use-fake-device-for-media-stream",
						"--use-fake-ui-for-media-stream",
						"--auto-select-desktop-capture-source=Entire screen",
					],
				},
			},
		},
	],
});
