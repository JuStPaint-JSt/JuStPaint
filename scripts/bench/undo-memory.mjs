/* global get_tool_by_id */
// Dev-only (D-047, D-051): memory after N brush strokes on a big picture. The
// GPU buffers matter most: no process's PSS shows them.
//   node scripts/bench/undo-memory.mjs jspaint=ref/jspaint-1.1.0 new=app --strokes=50
import { available_memory, browser_memory, launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "", strokes: 50, width: 3072, height: 2048 });
await serve(variants);
for (const { name, url } of variants) {
	const browser = await launch();
	const { page } = await open_app(browser, url, { theme: options.theme });
	await page.evaluate(async ([width, height]) => {
		const { resize_canvas_and_save_dimensions, select_tool, set_magnification } = await import("/src/functions.js");
		resize_canvas_and_save_dimensions(width, height);
		set_magnification(0.3);
		select_tool(get_tool_by_id("TOOL_BRUSH"));
	}, [options.width, options.height]);
	await page.waitForTimeout(1500);
	const free = available_memory();
	const report = (strokes) => {
		const { renderer, gpu_buffers, all } = browser_memory();
		console.log(`${name}, ${strokes} strokes: renderer ${renderer.toFixed(0)} MB | GPU buffers ${gpu_buffers.toFixed(0)} MB | all processes ${all.toFixed(0)} MB | taken from the machine since the start ${(free - available_memory()).toFixed(0)} MB`);
	};
	report(0);
	const box = await page.locator(".main-canvas").boundingBox();
	for (let i = 1; i <= options.strokes; i++) {
		const y = box.y + 20 + (i * 5) % (box.height - 40);
		await page.mouse.move(box.x + 100, y);
		await page.mouse.down();
		await page.mouse.move(box.x + 300, y + 5, { steps: 3 });
		await page.mouse.up();
		if (i === Math.round(options.strokes / 5) || i === options.strokes) {
			await page.waitForTimeout(1500);
			report(i);
		}
	}
	await browser.close();
}
process.exit(0);
