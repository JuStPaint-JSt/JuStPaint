/* global $G, main_canvas, selected_colors */
// Dev-only: the pointer over the entries of Outline, Fill, Size and the colors while a big shape is open.
// First each entry alone: ms from the pointer to the end of the frame that shows it (`draw`: of it the drawing).
// Then up and down the list without a stop: frames.
//   node scripts/bench/try-on.mjs new=app --cpu=4 --size=3000x2000 --shape=Oval
import { launch, median, open_app, read_args, serve, spread } from "./common.mjs";
const { variants, options } = read_args({ cpu: 4, port: 8893, size: "3000x2000", shape: "Oval", rounds: 3, zoom: 0 });
await serve(variants, options.port);
const browser = await launch({ gpu: true });
/** @type {Record<string, Record<string, { seen: number[], draw: number[] }>>} */
const all = {};
const sweeps = {};
for (let round = 0; round < options.rounds; round++) {
	for (const { name, url } of variants) {
		const { page, context } = await open_app(browser, url, { theme: "just-light.css" });
		await page.evaluate(async ([size, zoom]) => {
			const f = await import("/src/functions.js");
			const [width, height] = size.split("x").map(Number);
			f.resize_canvas_and_save_dimensions(width, height);
			if (zoom) { f.set_magnification(zoom); }
			Object.assign(selected_colors, { foreground: "#000000", background: "#0000ff" });
			$G.trigger("option-changed");
		}, [options.size, options.zoom]);
		await page.locator(`.just-shape[data-tooltip="${options.shape}"]`).click();
		const box = await page.evaluate(() => { const { left, top, width, height } = main_canvas.getBoundingClientRect(); return [left, top, width, height]; });
		const area = await page.locator(".canvas-area").boundingBox();
		const [right, bottom] = [Math.min(box[0] + box[2] * 0.95, area.x + area.width - 40), Math.min(box[1] + box[3] * 0.95, area.y + area.height - 40)];
		await page.mouse.move(Math.max(box[0], area.x) + 20, Math.max(box[1], area.y) + 20);
		await page.mouse.down();
		await page.mouse.move(right, bottom, { steps: 4 });
		await page.mouse.up();
		await page.evaluate(async () => {
			const { path_shapes } = await import("/src/just/just-shapes.js");
			const { tools } = await import("/src/tools.js");
			window.draws = [];
			for (const tool of new Set([...tools, ...path_shapes.map(({ tool }) => tool)])) {
				const { draw_shape } = tool;
				if (draw_shape) {
					tool.draw_shape = (...args) => {
						const from = performance.now();
						draw_shape(...args);
						window.draws.push(performance.now() - from);
					};
				}
			}
			window.seen = [];
			const channel = new MessageChannel();
			let from = 0;
			channel.port1.onmessage = () => { window.seen.push(performance.now() - from); };
			// (After the frame in which it was drawn: the first one with a texture waits for its code.)
			const wait = (/** @type {number} */ count, /** @type {number} */ tries) => {
				requestAnimationFrame(() => {
					if (window.draws.length > count) { channel.port2.postMessage(0); } else if (tries) { wait(count, tries - 1); }
				});
			};
			document.addEventListener("pointerenter", (event) => {
				if (/** @type {Element} */ (event.target).matches?.(".just-flyout-item, .just-color")) {
					from = event.timeStamp;
					wait(window.draws.length, 200);
				}
			}, true);
		});
		const cdp = await context.newCDPSession(page);
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });
		const look = async (key, element) => {
			await page.evaluate(() => { window.draws.length = window.seen.length = 0; });
			await element.hover();
			await page.waitForFunction(() => window.seen.length > 0, null, { timeout: 5000 }).catch(() => { });
			await page.waitForTimeout(150);
			const { draws, seen } = await page.evaluate(() => ({ draws: window.draws, seen: window.seen }));
			const entry = (all[key] ??= {})[name] ??= { seen: [], draw: [] };
			entry.seen.push(seen[0] ?? NaN);
			entry.draw.push(draws[0] ?? NaN);
		};
		for (const list of ["Outline", "Fill", "Size"]) {
			await page.locator(`.just-toolbar [data-tooltip="${list}"]`).last().click();
			const items = page.locator(".just-flyout:visible .just-flyout-item");
			await page.waitForTimeout(400);
			const count = await items.count();
			for (const pass of list === "Fill" ? ["first", "again"] : [""]) {
				for (let i = 0; i < count; i++) {
					await look(`${list}: ${await items.nth(i).locator(".just-flyout-label").textContent()} ${pass}`, items.nth(i));
				}
			}
			const first = await items.first().boundingBox();
			const last = await items.last().boundingBox();
			await page.evaluate(() => {
				window.stamps = [];
				window.go = true;
				const tick = (/** @type {number} */ time) => {
					window.stamps.push(time);
					if (window.go) { requestAnimationFrame(tick); }
				};
				requestAnimationFrame(tick);
			});
			for (let i = 0; i < 120; i++) {
				const part = 0.5 - 0.5 * Math.cos(i / 10);
				page.mouse.move(first.x + 40, first.y + 10 + (last.y - first.y) * part).catch(() => { });
				await new Promise((done) => { setTimeout(done, 16); });
			}
			const stamps = await page.evaluate(() => { window.go = false; return window.stamps; });
			const gaps = stamps.slice(1).map((time, i) => time - stamps[i]);
			((sweeps[list] ??= {})[name] ??= []).push({ fps: 1000 * gaps.length / (stamps.at(-1) - stamps[0]), worst: Math.max(...gaps) });
			await page.keyboard.press("Escape");
			await page.waitForTimeout(200);
		}
		await look("Color: green", page.locator('.just-color[data-tooltip="Green"]'));
		await context.close();
	}
}
console.log(`cpu ${options.cpu}x slower, picture ${options.size}, ${options.shape}: ms until it is seen / of it the drawing`);
for (const [key, by] of Object.entries(all)) {
	console.log(key.padEnd(32), Object.entries(by).map(([name, { seen, draw }]) => `${name}: ${spread(seen)} / ${spread(draw)}`).join("    "));
}
for (const [list, by] of Object.entries(sweeps)) {
	console.log(`up and down ${list}:`.padEnd(32), Object.entries(by).map(([name, r]) => `${name}: ${median(r.map(({ fps }) => fps)).toFixed(0)} fps, slowest frame ${median(r.map(({ worst }) => worst)).toFixed(0)} ms`).join("    "));
}
await browser.close();
process.exit(0);
