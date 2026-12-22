/* global main_ctx, selection */
// Dev-only (D-055): zooming, a stroke and a moved selection in the Just UI, by
// picture size: the graphics card's cache has an edge that small pictures
// never reach. No slowdown: the card is what is measured.
//   node scripts/bench/big-picture.mjs old=/tmp/v180/app new=app --sizes=3000x3000,3700x3200,6000x4000
import { launch, open_app, percentile, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "just-light.css", sizes: "3000x3000,3700x3200,6000x4000" });
await serve(variants);
for (const size of options.sizes.split(",")) {
	const [width, height] = size.split("x").map(Number);
	for (const { name, url } of variants) {
		const browser = await launch();
		const { page } = await open_app(browser, url, { theme: options.theme, animations: "on", viewport: { width: 1920, height: 960 } });
		const engine = (name, ...args) => page.evaluate(async ([name, args]) => { (await import("/src/functions.js"))[name](...args); }, [name, args]);
		await engine("resize_canvas_and_save_dimensions", width, height);
		await page.evaluate(([width, height]) => {
			for (let i = 0; i < 600; i++) {
				main_ctx.strokeStyle = `hsl(${i * 7} 70% 50%)`;
				main_ctx.beginPath();
				main_ctx.moveTo((i * 97) % width, (i * 57) % height);
				main_ctx.lineTo((i * 331) % width, (i * 283) % height);
				main_ctx.stroke();
			}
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
		}, [width, height]);
		await page.waitForTimeout(1000);
		const results = [];
		const measure = async (label, action) => {
			await page.waitForTimeout(700);
			await page.evaluate(() => { window.frame_times.length = 0; });
			await action();
			const times = await page.evaluate(() => window.frame_times.slice());
			results.push(`${label} ${times.length} frames, 95 % under ${percentile(times, 0.95).toFixed(0)}, longest ${Math.max(...times).toFixed(0)} ms`);
		};
		const wheel = async (direction) => {
			await page.keyboard.down("Control");
			for (let i = 0; i < 4; i++) {
				await page.mouse.wheel(0, direction * 100);
				await page.waitForTimeout(60);
			}
			await page.keyboard.up("Control");
			await page.waitForTimeout(260);
		};
		const drag = async () => {
			await page.mouse.move(800, 420);
			await page.mouse.down();
			for (let i = 0; i < 50; i++) {
				await page.mouse.move(800 + 4 * i, 420 + 60 * Math.sin(i / 6));
			}
			await page.mouse.up();
		};
		await page.mouse.move(960, 520);
		await engine("set_magnification", 0.9);
		await measure("zoom out", () => wheel(1));
		await engine("set_magnification", 0.2);
		await measure("zoom in", () => wheel(-1));
		await engine("set_magnification", 0.2);
		await measure("stroke", drag);
		await engine("select_all");
		await measure("move all", drag);
		await page.evaluate(() => selection);
		await engine("set_magnification", 0.9);
		await page.mouse.move(960, 520);
		await measure("zoom out, all selected", () => wheel(1));
		console.log(`${size} ${name}: ${results.join(" | ")}`);
		await browser.close();
	}
}
process.exit(0);
