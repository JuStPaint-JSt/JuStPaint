// Dev-only test config (D-015): Playwright drives the installed Brave Origin.
// No browser is downloaded; `executablePath` points at the system binary.
import { defineConfig } from "@playwright/test";

// Tests only; 8700 stays free for manual dev. TEST_PORT: for two runs at once.
const PORT = Number(process.env.TEST_PORT) || 8710;

export default defineConfig({
	testDir: "tests",
	fullyParallel: true,
	workers: 2,
	retries: 0,
	reporter: [["list"]],
	timeout: 60_000,
	use: {
		baseURL: `http://127.0.0.1:${PORT}/`,
		viewport: { width: 1280, height: 800 },
		launchOptions: {
			executablePath: "/usr/bin/brave-origin",
		},
		acceptDownloads: true,
	},
	webServer: {
		command: `python -m http.server ${PORT} --bind 127.0.0.1 --directory app`,
		url: `http://127.0.0.1:${PORT}/`,
		reuseExistingServer: false,
		stdout: "ignore",
		stderr: "ignore",
	},
});
