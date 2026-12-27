// Dev-only: what one animation of the Just UI costs, by action - the page's
// main thread (style, layout, paint...), the browser's other threads and late
// frames, with Settings > "Animations" on and off.
//   node scripts/bench/animation-trace.mjs old=/tmp/v/app new=app --slowdown=6
import { launch, median, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "just-light.css", rounds: 3, slowdown: 6, only: "", animations: "" });
await serve(variants);
const wait = (page, ms) => page.waitForTimeout(ms);
/** Each action runs four times; what it needs before is not measured. */
const actions = {
	"menu opens, closes": async (page) => {
		await page.locator(".just-menu-row .menu-button").first().click();
		await wait(page, 400);
		await page.keyboard.press("Escape");
		await page.keyboard.press("Escape");
		await wait(page, 250);
	},
	"list opens, closes": async (page) => {
		await page.locator(".just-split-more").nth(1).click();
		await wait(page, 400);
		await page.keyboard.press("Escape");
		await wait(page, 250);
	},
	"Text, Fill, Pencil": async (page) => {
		for (const name of ["Text", "Fill", "Pencil"]) {
			await page.locator(`.just-group-tools .just-button[aria-label="${name}"]`).click();
			await wait(page, 350);
		}
	},
	"window opens, closes": async (page) => {
		await page.keyboard.press("Control+e");
		await wait(page, 400);
		await page.keyboard.press("Escape");
		await wait(page, 300);
	},
	"Settings and back": async (page) => {
		await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
		await wait(page, 450);
		await page.keyboard.press("Escape");
		await wait(page, 300);
	},
	"layers come and go": async (page) => {
		for (let i = 0; i < 2; i++) {
			await page.locator(".just-layers-button").click();
			await wait(page, 400);
		}
	},
	"window 1180 -> 700 -> 1180": async (page) => {
		for (let i = 0; i <= 48; i++) {
			await page.setViewportSize({ width: 1180 - 20 * (i < 24 ? i : 48 - i), height: 850 });
			await wait(page, 16);
		}
		await wait(page, 350);
	},
	"pointer over the toolbar": async (page) => {
		for (let x = 60; x < 1100; x += 26) {
			await page.mouse.move(x, 75 + (x % 3) * 14);
			await wait(page, 20);
		}
		await page.mouse.move(600, 600);
		await wait(page, 250);
	},
};
const results = {};
const browser = await launch();
for (let round = 0; round < options.rounds; round++) {
	for (const { name, url } of variants) {
		for (const animations of options.animations ? [options.animations] : round % 2 ? ["on", "off"] : ["off", "on"]) {
			const { context, page } = await open_app(browser, url, { theme: options.theme, animations, viewport: { width: 1180, height: 850 } });
			const cdp = await context.newCDPSession(page);
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown });
			await page.evaluate(() => {
				window.frame_times = [];
				window.count_frames = (on) => {
					let last = 0;
					const tick = (now) => {
						if (last) {
							window.frame_times.push(now - last);
						}
						last = now;
						window.ticker = requestAnimationFrame(tick);
					};
					window.frame_times.length = 0;
					cancelAnimationFrame(window.ticker);
					if (on) {
						window.ticker = requestAnimationFrame(tick);
					}
				};
			});
			await wait(page, 1000);
			for (const [action, run] of Object.entries(actions)) {
				if (options.only && !action.includes(options.only)) {
					continue;
				}
				await run(page); // (the first time also builds things)
				// WHY apart: counting frames makes the page work in every one of them,
				// also in those an animation leaves to the GPU.
				await page.evaluate(() => { window.count_frames(true); });
				await run(page);
				await run(page);
				const times = await page.evaluate(() => window.frame_times.slice());
				await page.evaluate(() => { window.count_frames(false); });
				await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "toplevel", "__metadata"] });
				for (let i = 0; i < 4; i++) {
					await run(page);
				}
				const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
				const names = new Map(traceEvents.filter((event) => event.name === "thread_name").map((event) => [`${event.pid}/${event.tid}`, event.args.name]));
				const sum = {};
				const add = (key, ms) => { sum[key] = (sum[key] ?? 0) + ms / 4; };
				for (const event of traceEvents) {
					const thread = names.get(`${event.pid}/${event.tid}`);
					if (event.ph !== "X" || !event.dur) {
						continue;
					}
					const ms = (event.tdur ?? event.dur) / 1000;
					if (thread === "CrRendererMain" && /^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|Commit|FunctionCall|FireAnimationFrame|HitTest)$/.test(event.name)) {
						add(event.name, ms);
					} else if (event.name === "RasterTask") {
						add("RasterTask", ms);
					} else if (event.name === "ThreadControllerImpl::RunTask" || event.name === "ThreadPool_RunTask") {
						add(thread === "CrRendererMain" ? "= main" : thread === "CrGpuMain" || thread === "VizCompositorThread" ? "= gpu" : "= other", ms);
					}
				}
				if (options.why) { // which animations the page itself has to run, and why
					const why = {};
					const target = {};
					for (const event of traceEvents.filter((event) => event.name === "Animation" && event.cat.includes("devtools.timeline"))) {
						const id = event.id2?.local ?? event.id;
						const data = event.args?.data ?? {};
						if (data.nodeName) {
							target[id] = `${data.nodeName} ${data.displayName || "animate()"}`;
						}
						if (data.compositeFailed) {
							const key = `${target[id]}: ${data.compositeFailed} ${data.unsupportedProperties ?? ""}`;
							why[key] = (why[key] ?? 0) + 1;
						}
					}
					console.log(action, animations, why);
				}
				sum.frames = traceEvents.filter((event) => event.name === "Commit" && names.get(`${event.pid}/${event.tid}`) === "CrRendererMain").length / 4;
				sum["late %"] = times.filter((time) => time > 20).length / times.length * 100;
				sum.longest = Math.max(...times);
				for (const [key, value] of Object.entries(sum)) {
					(((results[action] ??= {})[`${name} ${animations}`] ??= {})[key] ??= []).push(value);
				}
			}
			await context.close();
		}
	}
}
await browser.close();
const columns = ["= main", "UpdateLayoutTree", "Layout", "PrePaint", "Paint", "Layerize", "Commit", "RasterTask", "= gpu", "= other", "frames", "late %", "longest"];
console.log(`CPU slowed down ${options.slowdown} times, ${options.rounds} rounds, ms per action, medians`);
for (const [action, rows] of Object.entries(results)) {
	console.log(`\n${action}`);
	console.table(Object.fromEntries(Object.entries(rows).map(([key, row]) => [key, Object.fromEntries(columns.map((column) => [column, row[column] ? Number(median(row[column]).toFixed(1)) : 0]))])));
}
process.exit(0);
