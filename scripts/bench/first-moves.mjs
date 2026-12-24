// Dev-only: how long the tools that look at the picture hold up the window, on a big
// picture, from the first move on (D-063 Am. 3, docs/MEASURE.md 3.9).
//   node scripts/bench/first-moves.mjs old=<folder> new=app [--rounds=2]
/* global main_ctx */
import { launch, median, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ rounds: 2, width: 4096, height: 3072 });
await serve(variants);
const browser = await launch();
const TOOLS = [["Free-form select", "TOOL_FREE_FORM_SELECT", "left"], ["Eraser, right button", "TOOL_ERASER", "right"], ["Color picker", "TOOL_PICK_COLOR", "left"], ["Magnifier, hovering", "TOOL_MAGNIFIER", null]];

/** @type {Record<string, Record<string, { first: number[], each: number[] }>>} */
const results = {};
for (let round = 0; round < options.rounds; round++) {
	for (const { name, url } of variants) {
		for (const [label, tool_id, button] of TOOLS) {
			const { context, page } = await open_app(browser, url, { theme: "classic.css" });
			await page.evaluate(async ([tool_id, width, height]) => {
				const { get_tool_by_id, resize_canvas_without_saving_dimensions, select_tool } = await import("/src/functions.js");
				resize_canvas_without_saving_dimensions(width, height);
				main_ctx.fillStyle = "#cde";
				main_ctx.fillRect(0, 0, width, height);
				main_ctx.fillStyle = "#246";
				main_ctx.fillRect(100, 100, 900, 500);
				const tool = get_tool_by_id(tool_id);
				select_tool(tool);
				window.times = [];
				const key = tool.erase_color ? "erase_color" : tool.paint ? "paint" : "drawPreviewAboveGrid";
				const original = tool[key];
				tool[key] = function (...args) {
					const start = performance.now();
					original.apply(this, args);
					window.times.push(performance.now() - start);
				};
			}, [tool_id, options.width, options.height]);
			await page.waitForTimeout(400);
			const box = await page.locator(".main-canvas").boundingBox();
			await page.mouse.move(box.x + 120, box.y + 120);
			if (button) {
				await page.mouse.down({ button });
			}
			for (let i = 1; i <= 25; i++) {
				await page.mouse.move(box.x + 120 + i * 12, box.y + 120 + i * 6);
				await page.waitForTimeout(16);
			}
			if (button) {
				await page.mouse.up({ button });
			}
			const times = await page.evaluate(() => window.times);
			const result = (results[label] ??= {})[name] ??= { first: [], each: [] };
			result.first.push(times[0] + times[1] + times[2]);
			result.each.push(median(times));
			await context.close();
		}
	}
}
console.log(`${options.width}x${options.height}, median of ${options.rounds}: the first 3 moves together, and one move (ms)\n`);
for (const [label, by_name] of Object.entries(results)) {
	console.log(label.padEnd(22), ...Object.entries(by_name).map(([name, { first, each }]) => `${name} ${median(first).toFixed(0).padStart(4)}, ${median(each).toFixed(1).padStart(5)}`.padEnd(24)));
}
await browser.close();
process.exit(0);
