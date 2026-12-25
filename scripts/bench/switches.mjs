// Dev-only (D-082): what Settings > "Animations" and "Remember recent drawings" cost, both on or both
// off: the same visit with ten big drawings in the autosave, File > Recent and History opened.
// Memory of every browser process, GPU buffers, JS heap, what was loaded.
//   node scripts/bench/switches.mjs new=app --rounds=5
import { browser_memory, launch, open_app, read_args, serve, spread } from "./common.mjs";

const { variants, options } = read_args({ theme: "just-light.css", rounds: 5 });
await serve(variants);
const results = {};
for (let round = 0; round < options.rounds; round++) {
	for (const { name, url } of variants) {
		for (const on of round % 2 ? [true, false] : [false, true]) {
			const result = results[`${name}, ${on ? "on" : "off"}`] ??= { all: [], gpu_buffers: [], heap: [], requests: [], menu: [] };
			const browser = await launch();
			const { context, page } = await open_app(browser, url, { theme: options.theme, animations: on ? "on" : "off", viewport: { width: 1300, height: 850 } });
			let requests = 0;
			await page.evaluate(async (on) => {
				localStorage["jspaint recent drawings"] = on ? "0" : "off";
				const { autosave_store } = await import("./src/storage.js");
				const canvas = new OffscreenCanvas(3000, 2000);
				const ctx = canvas.getContext("2d");
				for (let i = 0; i < 10; i++) {
					ctx.fillStyle = `hsl(${i * 36} 70% 50%)`;
					ctx.fillRect(0, 0, 3000, 2000);
					for (let j = 0; j < 300; j++) {
						ctx.fillStyle = `hsl(${j * 7} 60% 50%)`;
						ctx.fillRect((j * 577) % 3000, (j * 331) % 2000, 90, 60);
					}
					await autosave_store.set(`image#bench${i}`, await canvas.convertToBlob(), { name: `${i}.png`, format: "image/png", saved: true });
				}
			}, on);
			await page.reload();
			await page.waitForFunction(() => document.querySelector(".just-toolbar"));
			await page.waitForTimeout(1000);
			page.on("request", () => { requests++; });
			for (let i = 0; i < 3; i++) {
				result.menu.push(await page.evaluate(() => new Promise((resolve) => {
					const start = performance.now();
					document.querySelector(".just-menu-row .menu-button").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
					requestAnimationFrame(() => setTimeout(() => { resolve(performance.now() - start); }));
				})));
				await page.waitForTimeout(300);
				await page.locator('.menu-item[aria-label="Recent"]').click({ force: true });
				await page.waitForTimeout(700);
				await page.keyboard.press("Escape");
				await page.keyboard.press("Escape");
				await page.keyboard.press("Escape");
			}
			await page.evaluate(async () => { (await import("./src/functions.js")).show_document_history(); });
			await page.waitForTimeout(1200);
			const cdp = await context.newCDPSession(page);
			await cdp.send("HeapProfiler.collectGarbage");
			await cdp.send("Performance.enable");
			const { metrics } = await cdp.send("Performance.getMetrics");
			result.heap.push(metrics.find(({ name }) => name === "JSHeapUsedSize").value / 2 ** 20);
			await page.waitForTimeout(400);
			const { all, gpu_buffers } = browser_memory();
			result.all.push(all);
			result.gpu_buffers.push(gpu_buffers);
			result.requests.push(requests);
			await browser.close();
		}
	}
}
for (const [name, { all, gpu_buffers, heap, requests, menu }] of Object.entries(results)) {
	console.log(`${name}: all processes ${spread(all)} MB | GPU buffers ${spread(gpu_buffers)} MB | JS heap ${spread(heap, 2)} MB | files loaded ${spread(requests)} | File menu ${spread(menu)} ms`);
}
process.exit(0);
