// Dev-only (D-056): what the Just UI's animations cost - the same half minute of
// clicking with Settings > "Animations" on and off: memory of every browser
// process, their CPU time, frames, and how soon a click shows and works.
//   node scripts/bench/animations.mjs new=app --rounds=5 --slowdown=1
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { browser_memory, launch, open_app, read_args, serve, spread } from "./common.mjs";

const { variants, options } = read_args({ theme: "just-light.css", rounds: 5, slowdown: 1 });
await serve(variants);
const TICKS = Number(execSync("getconf CLK_TCK"));
/** CPU time (ms) of every process of the browser this script started. */
const cpu_time = () => {
	const rows = execSync("ps -eo pid=,ppid=").toString().trim().split("\n").map((line) => line.trim().split(/\s+/).map(Number));
	let ticks = 0;
	const walk = (parent) => {
		for (const [pid, ppid] of rows) {
			if (ppid === parent) {
				try {
					const fields = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
					if (/brave|chrom/i.test(readFileSync(`/proc/${pid}/cmdline`, "utf8"))) {
						ticks += Number(fields[11]) + Number(fields[12]);
					}
				} catch { /* the process ended */ }
				walk(pid);
			}
		}
	};
	walk(process.pid);
	return ticks * 1000 / TICKS;
};
const results = {};
for (let round = 0; round < options.rounds; round++) {
	for (const { name, url } of variants) {
		for (const animations of round % 2 ? ["on", "off"] : ["off", "on"]) {
			const key = `${name}, animations ${animations}`;
			const result = results[key] ??= { cpu: [], memory: [], gpu: [], late: [], menu: [], item: [], tool: [] };
			const browser = await launch();
			const { context, page } = await open_app(browser, url, { theme: options.theme, animations, viewport: { width: 1300, height: 850 } });
			await page.evaluate(() => {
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
				/** From an input until the frame after which `done()` holds (ms). */
				window.time_until = (act, done) => new Promise((resolve) => {
					const start = performance.now();
					act();
					const look = () => {
						if (done()) {
							setTimeout(() => { resolve(performance.now() - start); });
						} else {
							requestAnimationFrame(look);
						}
					};
					requestAnimationFrame(look);
				});
			});
			const cdp = await context.newCDPSession(page);
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown });
			await page.waitForTimeout(1500);
			await page.evaluate(() => { window.frame_times.length = 0; });
			const before = cpu_time();
			const tool = (name) => page.locator(`.just-group-tools .just-button[aria-label="${name}"]`).click();
			for (let i = 0; i < 4; i++) {
				// A click on File: until the menu is in a frame, and until an item in the middle takes clicks.
				const [menu, item] = await page.evaluate(async () => {
					const button = document.querySelector(".just-menu-row .menu-button");
					const popup = [...document.querySelectorAll(".menu-popup")].find((popup) => popup.id === button.getAttribute("aria-controls")) ?? document.querySelector(".menu-popup");
					let item;
					const shown = await window.time_until(() => {
						button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
						button.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" }));
						const start = performance.now();
						item = new Promise((resolve) => {
							const look = () => {
								const row = popup.querySelectorAll(".menu-item")[4];
								const box = row.getBoundingClientRect();
								if (box.width && row.contains(document.elementFromPoint(box.x + 40, box.y + box.height / 2))) {
									resolve(performance.now() - start);
								} else {
									requestAnimationFrame(look);
								}
							};
							look();
						});
					}, () => popup.style.display !== "none");
					return [shown, await item];
				});
				result.menu.push(menu);
				result.item.push(item);
				await page.waitForTimeout(300);
				await page.keyboard.press("Escape");
				await page.keyboard.press("Escape");
				await page.waitForTimeout(150);
				await page.locator(".just-split-more").nth(1).click();
				await page.waitForTimeout(300);
				await page.keyboard.press("Escape");
				result.tool.push(await page.evaluate(() => window.time_until(() => { document.querySelector('.just-group-tools [aria-label="Text"]').click(); }, () => !document.querySelector(".just-text-bar").hidden)));
				await page.waitForTimeout(300);
				await tool("Fill");
				await page.waitForTimeout(300);
				await tool("Pencil");
				await page.waitForTimeout(300);
				await page.keyboard.press("Control+e");
				await page.waitForTimeout(300);
				await page.keyboard.press("Escape");
				await page.waitForTimeout(250);
				await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
				await page.waitForTimeout(400);
				await page.keyboard.press("Escape");
				await page.waitForTimeout(200);
				for (const width of [780, 1300]) { // the toolbar folds and unfolds
					await page.setViewportSize({ width, height: 850 });
					await page.waitForTimeout(400);
				}
			}
			result.cpu.push(cpu_time() - before);
			const times = await page.evaluate(() => window.frame_times.slice());
			result.late.push(times.filter((time) => time > 20).length / times.length * 100);
			await page.waitForTimeout(500);
			await cdp.send("HeapProfiler.collectGarbage");
			await page.waitForTimeout(500);
			const memory = browser_memory();
			result.memory.push(memory.all);
			result.gpu.push(memory.gpu_buffers);
			await browser.close();
		}
	}
}
console.log(`CPU slowed down ${options.slowdown} times, ${options.rounds} rounds; median (min-max)`);
for (const [key, { cpu, memory, gpu, late, menu, item, tool }] of Object.entries(results)) {
	console.log(`${key}: CPU time ${spread(cpu)} ms | memory ${spread(memory)} MB + GPU buffers ${spread(gpu)} MB | late frames ${spread(late, 1)} % | menu shows after ${spread(menu)} ms, takes clicks after ${spread(item)} ms | text bar shows after ${spread(tool)} ms`);
}
process.exit(0);
