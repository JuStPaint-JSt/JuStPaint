// Dev-only (D-051): the start of an installed copy, whose files all come from the Service Worker's cache: until the
// toolbar is there, and until the page is first painted. Each round opens a new tab in the same browser.
//   node scripts/bench/warm-start.mjs old=/tmp/v310/app new=app --rounds=15 --slowdown=1 --theme=just-light.css
import { launch, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ rounds: 15, slowdown: 1, theme: "just-light.css", stop: false });
await serve(variants);
const browser = await launch({ gpu: true });
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const variant of variants) {
	variant.context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });
	await variant.context.addInitScript((theme) => {
		Object.assign(localStorage, { "canvas noise notice off": "1", "jspaint just welcome shown": "1", "jspaint theme": theme });
		new MutationObserver((_, observer) => {
			if (document.querySelector(".just-toolbar, .tool.selected")) { observer.disconnect(); window.toolbar_at = performance.now(); }
		}).observe(document, { childList: true, subtree: true });
	}, options.theme);
	const page = await variant.context.newPage();
	await page.goto(variant.url);
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.waitForTimeout(2500);
	await page.close();
	Object.assign(variant, { toolbar: [], paint: [], files: 0 });
}
for (let round = 0; round < options.rounds + 2; round++) {
	for (const variant of round % 2 ? variants : [...variants].reverse()) {
		const page = await variant.context.newPage();
		const cdp = await variant.context.newCDPSession(page);
		if (options.slowdown > 1) { await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown }); }
		await page.goto(variant.url);
		await page.waitForFunction(() => window.toolbar_at && performance.getEntriesByName("first-contentful-paint")[0]);
		await page.waitForTimeout(250);
		const m = await page.evaluate(() => ({ toolbar: window.toolbar_at, paint: performance.getEntriesByName("first-contentful-paint")[0].startTime, files: performance.getEntriesByType("resource").length, controlled: Boolean(navigator.serviceWorker.controller) }));
		if (!m.controlled) { throw new Error(`${variant.name}: not from the Service Worker`); }
		if (round > 1) { variant.toolbar.push(m.toolbar); variant.paint.push(m.paint); variant.files = m.files; } // (the first two warm up)
		await page.close();
	}
}
for (const { name, toolbar, paint, files } of variants) {
	const say = (list) => `${Math.round(median(list))} (${Math.round(Math.min(...list))}-${Math.round(Math.max(...list))}) ms`;
	console.log(`${name.padEnd(8)} toolbar ${say(toolbar)}   first paint ${say(paint)}   ${files} files`);
}
await browser.close();
process.exit(0);
