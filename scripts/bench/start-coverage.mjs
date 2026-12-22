// Dev-only (D-048, D-051): what a start downloads and how much of it runs, the
// biggest first: candidates for loading on first use.
//   node scripts/bench/start-coverage.mjs app --theme=just-light.css
import { launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "", top: 30 });
await serve(variants);
const browser = await launch({ gpu: false });
for (const { name, url } of variants) {
	const { context, page, ready } = await open_app(browser, url, { theme: options.theme, go: false });
	const sizes = new Map();
	page.on("response", async (response) => {
		try {
			sizes.set(new URL(response.url()).pathname, (await response.body()).length);
		} catch { /* cut off or redirected */ }
	});
	await page.coverage.startJSCoverage();
	await page.coverage.startCSSCoverage();
	await ready();
	await page.waitForTimeout(3000);
	const used = new Map();
	for (const { url: file, source, functions } of await page.coverage.stopJSCoverage()) {
		const ran = new Uint8Array(source.length);
		// The outer ranges first: an inner one says more.
		const ranges = functions.flatMap((fn) => fn.ranges).sort((a, b) => (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset));
		for (const { startOffset, endOffset, count } of ranges) {
			ran.fill(count ? 1 : 0, startOffset, endOffset);
		}
		used.set(new URL(file).pathname, ran.reduce((sum, n) => sum + n, 0));
	}
	for (const { url: file, ranges } of await page.coverage.stopCSSCoverage()) {
		used.set(new URL(file).pathname, ranges.reduce((sum, { start, end }) => sum + end - start, 0));
	}
	const total = [...sizes.values()].reduce((sum, n) => sum + n, 0);
	console.log(`${name}: ${sizes.size} files, ${total} bytes`);
	for (const [file, size] of [...sizes].sort((a, b) => b[1] - a[1]).slice(0, options.top)) {
		const share = used.has(file) ? `${Math.round(100 * used.get(file) / size)} % used` : "";
		console.log(`${String(size).padStart(8)}  ${share.padStart(10)}  ${file}`);
	}
	await context.close();
}
await browser.close();
process.exit(0);
