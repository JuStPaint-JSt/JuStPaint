/* global $canvas_area, main_canvas */
// Dev-only: fingers on the screen of a slow phone (the processor slowed down): how long the frames
// take while two of them zoom and move a picture, and while one draws (D-090, D-093).
//   node scripts/bench/phone.mjs old=/tmp/v230/app new=app --slower=4 --width=1080 --height=2400
import { launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ slower: 4, width: 1080, height: 2400, rounds: 3 });
await serve(variants, 8880);
const browser = await launch();
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const p95 = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.95)];

/** Sends a touch about every 16 ms, and takes the time of every frame meanwhile. */
async function gesture(page, touch, name, points_at, moves = 60) {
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
	const send = (type, points) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
	const first = points_at(0);
	for (let i = 1; i <= first.length; i++) {
		await send("touchStart", first.slice(0, i));
	}
	for (let i = 1; i <= moves; i++) {
		const next = new Promise((done) => { setTimeout(done, 16); });
		await send("touchMove", points_at(i / moves));
		await next;
	}
	await send("touchEnd", []);
	const frames = await page.evaluate(() => { cancelAnimationFrame(window.ticking); return window.frames.slice(2); });
	return { name, frames };
}

const results = new Map();
for (let round = 0; round < options.rounds; round++) {
	for (const { name: variant, url } of variants) {
		const { context, page } = await open_app(browser, url, { theme: "just-light.css", viewport: { width: 360, height: 740 }, scale: 3, phone: true });
		await page.evaluate(async ({ width, height }) => {
			const { resize_canvas_and_save_dimensions } = await import("/src/functions.js");
			resize_canvas_and_save_dimensions(width, height);
			const ctx = main_canvas.getContext("2d");
			for (let i = 0; i < 400; i++) {
				ctx.fillStyle = `hsl(${i * 37} 80% 60%)`;
				ctx.fillRect(i * 97 % width, i * 61 % height, 90, 60);
			}
			(await import("/src/just/just-zoom.js")).reset_zoom();
		}, options);
		await page.waitForTimeout(500);
		const touch = await context.newCDPSession(page);
		await touch.send("Emulation.setCPUThrottlingRate", { rate: options.slower });
		const { x, y } = await page.evaluate(() => { const { left, top, width, height } = $canvas_area[0].getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 }; });
		const parts = [
			await gesture(page, touch, "zoom in", (part) => [[x - 20 - part * 120, y], [x + 20 + part * 120, y + part * 60]]),
			await gesture(page, touch, "move", (part) => [[x - 60 + part * 90, y - part * 120], [x + 60 + part * 90, y - part * 120]]),
			await gesture(page, touch, "zoom out", (part) => [[x - 140 + part * 120, y], [x + 140 - part * 120, y]]),
			await gesture(page, touch, "draw", (part) => [[x - 100 + part * 200, y + Math.sin(part * 20) * 60]]),
		];
		for (const { name, frames } of parts) {
			const key = `${variant}: ${name}`;
			results.set(key, [...results.get(key) ?? [], ...frames]);
		}
		await context.close();
	}
}
for (const [name, frames] of [...results].sort()) {
	console.log(`${name.padEnd(22)} frame ${median(frames).toFixed(1)} ms, 95 % under ${p95(frames).toFixed(1)}, longest ${Math.max(...frames).toFixed(0)} (${frames.length} frames)`);
}
await browser.close();
process.exit();
