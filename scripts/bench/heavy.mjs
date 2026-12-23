// Dev-only: how long Fill and Invert color take on a big picture, as the user runs
// them: after a stroke, with the Undo step, until it can be seen (D-063,
// docs/MEASURE.md 3.8).
// WHY not until a pixel can be read back: in Chromium the first read after a
// drawImage takes as long as reading the whole picture, which nobody waits for.
//   node scripts/bench/heavy.mjs old=<folder> new=app [--runs=3] [--slower=4]
/* exported fill_color, shift */
/* global main_ctx, fill_color:writable, shift:writable */
import { launch, median, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ runs: 3, slower: 1, width: 6000, height: 4000 });
await serve(variants);
const browser = await launch();
const JOBS = ["Fill, a big area", "Fill, a closed area of 300 px", "Fill, a closed area of 600 px, in its corner", "Fill, a noisy photo, tolerance 20 %", "Fill with Shift: replace a color", "Invert color"];

/** @type {Record<string, Record<string, number[]>>} */
const results = Object.fromEntries(JOBS.map((job) => [job, Object.fromEntries(variants.map(({ name }) => [name, []]))]));
for (const { name, url } of variants) {
	const { page, context } = await open_app(browser, url, { theme: "just-light.css" });
	page.on("pageerror", (error) => { console.log("page error:", String(error).slice(0, 200)); });
	await page.evaluate(async ([width, height]) => {
		const { get_tool_by_id, image_invert_colors, resize_canvas_without_saving_dimensions, select_tool, set_magnification, undo } = await import("/src/functions.js");
		const { set_fill_tolerance } = await import("/src/image-manipulation.js");
		const { make_canvas } = await import("/src/helpers.js");
		resize_canvas_without_saving_dimensions(width, height);
		set_magnification(0.15);
		const drawing = make_canvas(width, height);
		drawing.ctx.fillStyle = "#fff";
		drawing.ctx.fillRect(0, 0, width, height);
		drawing.ctx.strokeStyle = "#c33";
		drawing.ctx.lineWidth = 9;
		for (let i = 1; i < 60; i++) {
			drawing.ctx.beginPath();
			drawing.ctx.ellipse((i * 977) % width, (i * 613) % height, 90 + i * 9, 60 + i * 5, i, 0, 5.8);
			drawing.ctx.stroke();
		}
		drawing.ctx.strokeStyle = "#000";
		drawing.ctx.lineWidth = 60; // (closed off from the ellipses)
		drawing.ctx.fillRect(700, 700, 660, 660);
		drawing.ctx.strokeRect(700, 700, 660, 660);
		drawing.ctx.fillRect(3700, 1700, 360, 360);
		drawing.ctx.strokeRect(3700, 1700, 360, 360);
		// Noise over a slow change of color, as in a photo of the sky.
		const noise = new ImageData(512, 512);
		let seed = 1;
		for (let i = 0; i < noise.data.length; i++) {
			seed = (seed * 1103515245 + 12345) & 0x7fffffff;
			noise.data[i] = i % 4 === 3 ? 255 : 100 + (seed >> 16) % 60;
		}
		const tile = make_canvas(512, 512);
		tile.ctx.putImageData(noise, 0, 0);
		const photo = make_canvas(width, height);
		photo.ctx.fillStyle = photo.ctx.createPattern(tile, "repeat");
		photo.ctx.fillRect(0, 0, width, height);
		const fill = get_tool_by_id("TOOL_FILL");
		select_tool(fill);
		const stroke = make_canvas(100, 100);
		stroke.ctx.fillRect(40, 40, 20, 20);
		const frame = () => new Promise((resolve) => {
			requestAnimationFrame(() => { // (then after the frame is drawn)
				const { port1, port2 } = new MessageChannel();
				port1.onmessage = resolve;
				port2.postMessage(null);
			});
		});
		const frames = async (count) => {
			for (let i = 0; i < count; i++) {
				await frame();
			}
		};
		window.jobs = {
			"Fill, a big area": [drawing, () => { fill.pointerdown(main_ctx, 5, 5); }],
			"Fill, a closed area of 300 px": [drawing, () => { fill.pointerdown(main_ctx, 3850, 1850); }],
			"Fill, a closed area of 600 px, in its corner": [drawing, () => { fill.pointerdown(main_ctx, 740, 1320); }],
			"Fill, a noisy photo, tolerance 20 %": [photo, () => { set_fill_tolerance(20); fill.pointerdown(main_ctx, 5, 5); set_fill_tolerance(0); }],
			"Fill with Shift: replace a color": [drawing, () => { shift = true; fill.pointerdown(main_ctx, 5, 5); shift = false; }],
			"Invert color": [drawing, () => { image_invert_colors(); }],
		};
		window.run_job = async (job) => {
			const [picture, run] = window.jobs[job];
			main_ctx.drawImage(picture, 0, 0);
			main_ctx.drawImage(stroke, 3000, 2000);
			await frames(6);
			fill_color = "#3399ff";
			const start = performance.now();
			run();
			await frames(2);
			const time = performance.now() - start;
			undo();
			await frames(6);
			return time;
		};
	}, [options.width, options.height]);
	if (options.slower > 1) {
		await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: options.slower });
	}
	for (let i = 0; i < options.runs; i++) {
		for (const job of JOBS) {
			results[job][name].push(await page.evaluate((job) => window.run_job(job), job));
		}
	}
	await context.close();
}
console.log(`${options.width}x${options.height}, median of ${options.runs}, processor ${options.slower}x slower\n`);
for (const job of JOBS) {
	console.log(job.padEnd(46), ...variants.map(({ name }) => `${name} ${median(results[job][name]).toFixed(0).padStart(5)} ms`.padEnd(18)));
}
await browser.close();
process.exit(0);
