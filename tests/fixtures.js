// Shared test fixture: network guard + console error collector.
// Every test that uses `test` from this file fails if
//  - the page (or its iframes/workers) requests a host outside the origin
//    that is not in KNOWN_EXTERNAL_HOSTS (all such requests are aborted), or
//  - a console error / uncaught exception happens that was not caused by
//    one of those aborted requests.
import fs from "node:fs";
import path from "node:path";
import { test as base, expect } from "@playwright/test";
import { KNOWN_EXTERNAL_HOSTS } from "./known-external.js";

// Dev-only: `COVERAGE=1 npm test` writes V8 block coverage of the main page
// of every test to captures/coverage/ (merged by scripts/coverage-report.mjs).
// Used to find code no test ever runs (D-033 item 5); off by default.
const COVERAGE_DIR = process.env.COVERAGE ? path.resolve("captures/coverage") : null;

export const test = base.extend({
	page: async ({ page }, use, testInfo) => {
		if (!COVERAGE_DIR) return use(page);
		await page.coverage.startJSCoverage({ resetOnNavigation: false });
		await use(page);
		let entries;
		try {
			entries = await page.coverage.stopJSCoverage();
		} catch {
			return; // the test closed the page itself
		}
		fs.mkdirSync(COVERAGE_DIR, { recursive: true });
		const kept = entries.filter((e) => e.url.includes("/src/")).map(({ url, source, functions }) => ({ url, source, functions }));
		fs.writeFileSync(path.join(COVERAGE_DIR, `${testInfo.testId}-${testInfo.retry}.json`), JSON.stringify(kept));
	},
	guard: [async ({ context, baseURL }, use) => {
		const origin = new URL(baseURL).origin;
		const external = []; // every aborted request URL
		const errors = [];

		await context.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (url.origin === origin || url.protocol === "data:" || url.protocol === "blob:") {
				return route.continue();
			}
			external.push(url.href);
			return route.abort("blockedbyclient");
		});
		const isAbortedExternal = (msgUrl) => msgUrl && external.includes(msgUrl);
		context.on("page", (page) => attach(page));
		function attach(page) {
			page.on("console", (msg) => {
				if (msg.type() !== "error") return;
				// WHY: an aborted external request logs "Failed to load resource";
				// the request itself is judged by the host check below, not here.
				if (/Failed to load resource/.test(msg.text()) && isAbortedExternal(msg.location().url)) return;
				errors.push(`${msg.text()} @ ${msg.location().url}:${msg.location().lineNumber}`);
			});
			page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
		}
		for (const page of context.pages()) attach(page);

		// WHY: Brave farbles canvas reads in the test browser too, so the
		// "Fingerprinting Protection" notice (D-035) would cover every test.
		// Its own test clears this key.
		await context.addInitScript(() => {
			try {
				localStorage.setItem("canvas noise notice off", "1");
				localStorage.setItem("jspaint just welcome shown", "1"); // (D-076: its own tests clear it)
			} catch {
				// no localStorage (about:blank)
			}
		});

		const guard = { external, errors, allowErrors: [] };
		await use(guard);

		const unknown = [...new Set(external.map((u) => new URL(u).host))]
			.filter((host) => !(host in KNOWN_EXTERNAL_HOSTS));
		expect(unknown, `requests outside the origin (not in tests/known-external.js): ${external.join(", ")}`).toEqual([]);
		const unexpected = errors.filter((e) => !guard.allowErrors.some((re) => re.test(e)));
		expect(unexpected, "console errors").toEqual([]);
	}, { auto: true }],
});

export { expect };
