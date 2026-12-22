// Dev-only (D-033, D-051): frame times of zooming, scrolling, a stroke and a
// dragged selection in the Just UI, on a CPU slowed down like an old laptop;
// and how often one zoom step makes the browser lay out the page.
//   node scripts/bench/frames.mjs old=/tmp/v170/app new=app --slowdown=4
import { launch, open_app, percentile, median, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "just-light.css", slowdown: 4, rounds: 2 });
await serve(variants);
const browser = await launch();
const line = (label, times) => `   ${label}: ${times.length} frames, median ${median(times).toFixed(1)}, 95 % under ${percentile(times, 0.95).toFixed(1)}, longest ${Math.max(...times).toFixed(0)} ms`;
for (let round = 1; round <= options.rounds; round++) {
	for (const { name, url } of variants) {
		const { context, page } = await open_app(browser, url, { theme: options.theme, animations: "on" });
		await page.evaluate(async () => {
			const { resize_canvas_and_save_dimensions } = await import("/src/functions.js");
			resize_canvas_and_save_dimensions(3072, 2048);
			window.frame_times = [];
			let last = 0;
			const tick = (now) => {
				if (last) {
					window.frame_times.push(now - last);
				}
				last = now;
				requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
		});
		const cdp = await context.newCDPSession(page);
		await cdp.send("Performance.enable");
		const layouts = async () => (await cdp.send("Performance.getMetrics")).metrics.find((metric) => metric.name === "LayoutCount").value;
		const set_zoom = (zoom) => page.evaluate(async (zoom) => { (await import("/src/functions.js")).set_magnification(zoom); }, zoom);
		await set_zoom(1.2);
		await page.waitForTimeout(500);
		const before = await layouts();
		await set_zoom(1.7);
		await page.waitForTimeout(200);
		console.log(`${name}, round ${round}: ${await layouts() - before} layouts per zoom step`);

		await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown });
		const take = () => page.evaluate(() => window.frame_times.splice(0));
		const animate = async (zooms) => {
			for (const zoom of zooms) {
				await page.evaluate(async (zoom) => { (await import("/src/just/just-zoom.js")).zoom_to(zoom); }, zoom);
				await page.waitForTimeout(350);
			}
		};
		await take();
		await animate([3.3, 1.1, 2.7, 1]);
		console.log(line("zoom above 100 %", await take()));
		await animate([0.3]);
		await take();
		await animate([0.9, 0.25, 0.8, 0.3]);
		console.log(line("zoom below 100 %", await take()));
		await page.evaluate(async () => { (await import("/src/functions.js")).select_all(); });
		await page.waitForTimeout(800);
		await page.mouse.move(800, 500);
		await page.mouse.down();
		await take();
		for (let i = 0; i < 60; i++) {
			await page.mouse.move(800 + 100 * Math.sin(i / 8), 500 + 60 * Math.cos(i / 8));
		}
		console.log(line("dragging the whole picture", await take()));
		await page.mouse.up();
		await context.close();
	}
}
await browser.close();
process.exit(0);
