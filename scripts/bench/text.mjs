/* global text_tool_font, textbox:writable */
// Dev-only: typing in an open text box. What one letter costs the page, how long until it is on the
// screen, and the memory a box with giant letters takes.
//   node scripts/bench/text.mjs old=/tmp/v200/app new=app --cpu=4 --only=giant --rounds=3
import { browser_memory, launch, median, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ cpu: 1, port: 8895, rounds: 1, only: "" });
await serve(variants, options.port);

const WORDS = "The quick brown fox jumps over the lazy dog. ";
/** name: letters there already, their size, the size of the picture, letters typed, in how many styles, theme */
const CASES = {
	"short, 20 letters": { there: 20, size: 14, picture: [683, 384], keys: 30 },
	"long, 1500 letters": { there: 1500, size: 14, picture: [1600, 1000], keys: 30 },
	"long, 1500 letters in 150 styles": { there: 1500, size: 14, picture: [1600, 1000], keys: 30, styles: 150 },
	"long, 1500 letters, classic": { there: 1500, size: 14, picture: [1600, 1000], keys: 30, theme: "modern.css" },
	"giant, 8 letters of 1638 pt": { there: 8, size: 1638, picture: [1600, 1000], keys: 8 },
	"giant, 300 letters of 256 pt": { there: 300, size: 256, picture: [1600, 1000], keys: 10 },
};
const results = {};
for (let round = 0; round < options.rounds; round++) {
	for (const [title, { there, size, picture, keys, styles = 1, theme = "just-light.css" }] of Object.entries(CASES)) {
		if (!title.includes(options.only)) {
			continue;
		}
		for (const { name, url } of variants) {
			const browser = await launch();
			const { page, context } = await open_app(browser, url, { theme });
			await page.evaluate(async ([w, h]) => {
				(await import("/src/functions.js")).resize_canvas_and_save_dimensions(w, h);
				(await import("/src/functions.js")).select_tool((await import("/src/functions.js")).get_tool_by_id("TOOL_TEXT"));
			}, picture);
			await page.waitForTimeout(1200); // (the editor and the list of the fonts)
			await page.evaluate(async ([text, size, styles, width]) => {
				text_tool_font.size = size;
				const { OnCanvasTextBox } = await import("/src/OnCanvasTextBox.js");
				const { family } = text_tool_font;
				const part = Math.ceil(text.length / styles);
				const runs = Array.from({ length: styles }, (_, i) => ({
					text: text.slice(i * part, (i + 1) * part), family, size, bold: i % 2 === 1, italic: false, underline: false, strikethrough: false, color: "rgb(0, 0, 0)",
				}));
				textbox = new OnCanvasTextBox(20, 20, width, 100, text, runs);
			}, [WORDS.repeat(Math.ceil(there / WORDS.length)).slice(0, there), size, styles, picture[0] - 60]);
			await page.waitForFunction(() => !textbox.late_image);
			await page.evaluate(() => {
				const [element] = textbox.$editor;
				element.focus();
				element.setSelectionRange?.(element.value.length, element.value.length);
			});
			await page.waitForTimeout(500);
			const cdp = await context.newCDPSession(page);
			await cdp.send("Performance.enable");
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });
			const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]));
			const before = await metrics();
			const delays = [];
			for (let i = 0; i < keys; i++) {
				// From the key until the frame after the letter is on the canvas.
				const waiting = page.evaluate(() => new Promise((done) => {
					document.addEventListener("keydown", () => {
						const start = performance.now();
						const look = () => (textbox.late_image ? requestAnimationFrame(look) : requestAnimationFrame(() => { done(performance.now() - start); }));
						requestAnimationFrame(look);
					}, { once: true, capture: true });
				}));
				await page.waitForTimeout(20);
				await page.keyboard.press("abcdefgh"[i % 8]);
				delays.push(await waiting);
			}
			const after = await metrics();
			// A quick typist: 30 letters without waiting; how long until all of them are there.
			const burst = await page.evaluate(() => { window.burst = 0; document.addEventListener("keydown", () => { window.burst ||= performance.now(); }, { capture: true }); }).then(async () => {
				await Promise.all(Array.from({ length: Math.min(keys, 30) }, (_, i) => page.keyboard.press("ijklmnop"[i % 8])));
				return page.evaluate(() => new Promise((done) => {
					const look = () => (textbox.late_image ? requestAnimationFrame(look) : done(performance.now() - window.burst));
					look();
				}));
			});
			await page.waitForTimeout(700);
			const memory = browser_memory();
			const per_key = (key) => 1000 * (after[key] - before[key]) / keys;
			(results[title] ??= {})[name] ??= [];
			results[title][name].push({
				task: per_key("TaskDuration"),
				script: per_key("ScriptDuration"),
				layout: per_key("LayoutDuration") + per_key("RecalcStyleDuration"),
				delay: median(delays),
				worst: Math.max(...delays),
				burst,
				memory: memory.all,
				buffers: memory.gpu_buffers,
				canvas: await page.evaluate(() => textbox.canvas.width * textbox.canvas.height * 4 / 2 ** 20),
			});
			await browser.close();
		}
	}
}
console.log(`CPU ${options.cpu}x slower, ${options.rounds} rounds, medians. Per letter: main thread ms (script, layout), delay until shown ms (worst); 30 at once ms; memory of the browser, MB PSS / GPU buffers / the box's canvas`);
for (const [title, by] of Object.entries(results)) {
	console.log(title);
	for (const [name, list] of Object.entries(by)) {
		const m = (key, digits = 0) => median(list.map((r) => r[key])).toFixed(digits);
		console.log(`  ${name.padEnd(6)} ${m("task", 1).padStart(6)} (${m("script", 1)}, ${m("layout", 1)})   ${m("delay").padStart(5)} (${m("worst")})   ${m("burst").padStart(6)}   ${m("memory")} / ${m("buffers")} / ${m("canvas")}`);
	}
}
process.exit(0);
