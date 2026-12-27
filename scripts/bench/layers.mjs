/* global $canvas_area, main_canvas, main_ctx, magnification */
// Dev-only: what layers cost on a big picture (D-094): the frames of a stroke, the wait after it, and the
// change to another layer, on a slowed-down processor. The number of layers: --counts=1,2,5 (1: a plain picture).
//   node scripts/bench/layers.mjs new=app --slower=4 --width=3000 --height=2000
import { launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ slower: 4, width: 3000, height: 2000, counts: "1,2,5", rounds: 2 });
await serve(variants, 8885);
const browser = await launch();
const sorted = (list) => [...list].sort((a, b) => a - b);
const median = (list) => sorted(list)[Math.floor(list.length / 2)];
const p95 = (list) => sorted(list)[Math.floor(list.length * 0.95)];

for (const { name, url } of variants) {
	for (const count of String(options.counts).split(",").map(Number)) {
		const frames = [];
		const waits = [];
		const choices = [];
		for (let round = 0; round < options.rounds; round++) {
			const { context, page } = await open_app(browser, url, { theme: "just-light.css", viewport: { width: 1366, height: 768 } });
			await page.evaluate(async ({ width, height, count }) => {
				const f = window.f = await import("/src/functions.js");
				const { empty_picture } = await import("/src/picture-snapshots.js").catch(() => ({}));
				f.resize_canvas_and_save_dimensions(width, height);
				const paint = (seed) => f.undoable({ name: "Rectangle" }, () => {
					for (let i = 0; i < 300; i++) {
						main_ctx.fillStyle = `hsl(${i * 37 + seed * 50} 80% 60%)`;
						main_ctx.fillRect((i * 97 + seed * 400) % width, i * 61 % height, 90, 60);
					}
				});
				paint(0);
				for (let i = 1; i < count; i++) {
					f.change_layers("New layer", (layers) => ({ ...layers, list: [...layers.list, { hidden: false, picture: empty_picture(width, height) }], active: layers.list.length }));
					paint(i);
				}
				if (count > 1) { f.select_layer(Math.floor(count / 2)); }
				f.select_tool(f.get_tool_by_id("TOOL_BRUSH"));
				(await import("/src/just/just-zoom.js")).reset_zoom();
			}, { ...options, count });
			await page.waitForTimeout(700);
			const cdp = await context.newCDPSession(page);
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slower });
			const { x, y } = await page.evaluate(() => { const { left, top, width, height } = $canvas_area[0].getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 }; });
			for (let stroke = 0; stroke < 3; stroke++) {
				await page.mouse.move(x - 200, y + stroke * 40);
				await page.mouse.down();
				await page.evaluate(() => {
					window.frames = [];
					let last = performance.now();
					const tick = (now) => {
						window.frames.push(now - last);
						last = now;
						window.ticking = requestAnimationFrame(tick);
					};
					window.ticking = requestAnimationFrame(tick);
				});
				for (let i = 1; i <= 40; i++) {
					const next = new Promise((done) => { setTimeout(done, 12); });
					await page.mouse.move(x - 200 + i * 10, y + stroke * 40 + Math.sin(i / 4) * 40);
					await next;
				}
				frames.push(...await page.evaluate(() => { cancelAnimationFrame(window.ticking); return window.frames.slice(2); }));
				await page.evaluate(() => {
					window.addEventListener("pointerup", () => {
						const start = performance.now();
						requestAnimationFrame(() => requestAnimationFrame(() => { window.wait = performance.now() - start; }));
					}, { once: true, capture: true });
				});
				await page.mouse.up();
				await page.waitForTimeout(400);
				waits.push(await page.evaluate(() => window.wait));
			}
			if (count > 1) {
				choices.push(await page.evaluate(() => new Promise((done) => {
					const start = performance.now();
					window.f.select_layer(0);
					requestAnimationFrame(() => requestAnimationFrame(() => { done(performance.now() - start); }));
				})));
			}
			await context.close();
		}
		console.log(`${name}, ${count} layer${count > 1 ? "s" : " "}: a frame of a stroke ${median(frames).toFixed(1)} ms, 95 % under ${p95(frames).toFixed(1)}; after a stroke ${median(waits).toFixed(0)} ms${choices.length ? `; another layer ${median(choices).toFixed(0)} ms` : ""}`);
	}
}
await browser.close();
process.exit();
