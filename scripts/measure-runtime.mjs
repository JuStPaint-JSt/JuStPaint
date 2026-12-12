#!/usr/bin/env node
// Dev-only: runtime metrics from SPEC 10 (cold start, JS heap, renderer PSS)
// plus warm start and a drawing benchmark (Optimization pass, D-033).
// Usage: node scripts/measure-runtime.mjs <dir>:<port> [<dir>:<port> ...]
//   --bench-only: skip start/heap/PSS, run only warm start + drawing benchmark
//   --theme=<stylesheet>: start in this theme (with the dev flag for the Just
//     themes, D-036), e.g. --theme=just-light.css; default: the app default
//   e.g. node scripts/measure-runtime.mjs oldjspaint:8701 ref/jspaint-1.1.0:8702 app:8703
// For each target it serves <dir> with python on 127.0.0.1:<port>, drives
// Brave Origin (headless, fresh profile) and prints one JSON line.
// Method (repeat it exactly when comparing):
//  - every request outside the origin is aborted (like the test network guard);
//  - cold start: browser cache disabled (CDP Network.setCacheDisabled), time
//    from navigation start to "canvas interactive" (canvas present + a tool
//    selected + document complete), median of RUNS fresh contexts;
//  - JS heap: CDP Performance.getMetrics JSHeapUsedSize after a forced GC,
//    after load and after 50 brush strokes;
//  - PSS: /proc/<pid>/smaps_rollup of every renderer process of this browser
//    (found via the process tree); "renderer" = the largest one, all listed;
//  - warm start: one context loads the app, waits until the Service Worker
//    controls the page and has finished installing (precache), then reloads
//    RUNS times; median "canvas interactive" time of the reloads (this is
//    the real start of the installed app: SW cache + V8 code cache). Targets
//    without a Service Worker report null;
//  - drawing benchmark: in-page synthetic pointer/key events (no Playwright
//    round trips in the timed part), median of BENCH_RUNS fresh contexts,
//    for each canvas size in BENCH_SIZES (set via the stored width/height):
//    BENCH_STROKES brush strokes of 20 moves, BENCH_FILLS full-canvas fills
//    (alternating left/right button), then BENCH_UNDOS undos and as many
//    redos (Ctrl+Z / Ctrl+Y). Times in ms, measured with performance.now()
//    and closed by one requestAnimationFrame so the frame is included.
import { chromium } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RUNS = 5;
const STROKES = 50;
const BRAVE = "/usr/bin/brave-origin";
const BENCH_RUNS = 3;
const BENCH_SIZES = [[683, 384], [1920, 1080]]; // upstream default, full HD
const BENCH_STROKES = 100;
const BENCH_FILLS = 30;
const BENCH_UNDOS = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function pssKiB(pid) {
	try {
		const m = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+) kB/m);
		return m ? Number(m[1]) : null;
	} catch {
		return null;
	}
}

/** Renderer processes descending from the browser that uses `profileDir`. */
function rendererPids(profileDir) {
	const ps = execFileSync("ps", ["-eo", "pid=,ppid=,args="], { encoding: "utf8" })
		.trim().split("\n").map((line) => {
			const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
			return { pid: Number(m[1]), ppid: Number(m[2]), args: m[3] };
		});
	const root = ps.find((p) => p.args.includes(profileDir) && !p.args.includes("--type="));
	if (!root) return [];
	const descendants = new Set([root.pid]);
	let grew = true;
	while (grew) {
		grew = false;
		for (const p of ps) {
			if (descendants.has(p.ppid) && !descendants.has(p.pid)) {
				descendants.add(p.pid);
				grew = true;
			}
		}
	}
	return ps.filter((p) => descendants.has(p.pid) && p.args.includes("--type=renderer")).map((p) => p.pid);
}

const THEME = process.argv.find((a) => a.startsWith("--theme="))?.slice("--theme=".length);

async function newGuardedPage(browser, origin) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	if (THEME) {
		await context.addInitScript((theme) => {
			localStorage["jspaint dev just"] = "true";
			localStorage["jspaint theme"] = theme;
		}, THEME);
	}
	await context.route("**/*", (route) => {
		const url = new URL(route.request().url());
		if (url.origin === origin || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
		return route.abort("blockedbyclient");
	});
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	return { context, page, cdp };
}

// A selected tool button: the Win98 Tool Box or the Just toolbar.
const READY = () => document.readyState === "complete" &&
	document.querySelector(".main-canvas") &&
	document.querySelector(".tool.selected, .just-toolbar [aria-pressed='true']");

async function warmStart(browser, origin) {
	const { context, page } = await newGuardedPage(browser, origin);
	try {
		await page.goto(`${origin}/`);
		await page.waitForFunction(READY, null, { polling: "raf" });
		const hasSW = await page.evaluate(async () => {
			if (!("serviceWorker" in navigator)) return false;
			const reg = await navigator.serviceWorker.getRegistration();
			if (!reg) return false;
			await navigator.serviceWorker.ready;
			return true;
		});
		if (!hasSW) return null;
		await page.reload();
		await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
		const runs = [];
		for (let i = 0; i < RUNS; i += 1) {
			await page.reload();
			await page.waitForFunction(READY, null, { polling: "raf" });
			runs.push(Math.round(await page.evaluate(() => performance.now())));
		}
		return { median: median(runs), runs };
	} finally {
		await context.close();
	}
}

/** Runs in the page: times strokes, fills, undo and redo. */
async function drawingBench({ strokes, fills, undos }) {
	const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector(".main-canvas"));
	// The Win98 Tool Box button, or its Just toolbar counterpart.
	const just_tool = { "Brush": ".just-group-brushes .just-split-main", "Fill With Color": ".just-group-tools [data-tooltip='Fill']" };
	const tool = (title) => /** @type {HTMLElement} */ (document.querySelector(`.tool[title="${title}"], ${just_tool[title]}`)).click();
	const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
	const pointer = (type, target, x, y, button) => {
		const rect = canvas.getBoundingClientRect();
		target.dispatchEvent(new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			isPrimary: true,
			clientX: rect.left + x,
			clientY: rect.top + y,
			button: type === "pointermove" ? -1 : button,
			buttons: type === "pointerup" ? 0 : (button === 2 ? 2 : 1),
		}));
	};
	const click = (x, y, button) => {
		pointer("pointerdown", canvas, x, y, button);
		pointer("pointerup", canvas, x, y, button);
	};
	const key = (k) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey: true, bubbles: true, cancelable: true }));
	const w = Math.min(canvas.width, 600) - 60;
	const h = Math.min(canvas.height, 360) - 40;
	const time = async (fn) => {
		const t0 = performance.now();
		fn();
		await frame();
		return Math.round(performance.now() - t0);
	};

	tool("Brush");
	const strokesMs = await time(() => {
		for (let s = 0; s < strokes; s += 1) {
			const x = 10 + ((s * 37) % w);
			const y = 10 + ((s * 53) % h);
			pointer("pointerdown", canvas, x, y, 0);
			for (let m = 1; m <= 20; m += 1) pointer("pointermove", canvas, x + m * 2, y + m, 0);
			pointer("pointerup", canvas, x + 40, y + 20, 0);
		}
	});
	tool("Fill With Color");
	const fillsMs = await time(() => {
		for (let f = 0; f < fills; f += 1) click(w + 30, h + 20, f % 2 ? 2 : 0);
	});
	const undoMs = await time(() => {
		for (let u = 0; u < undos; u += 1) key("z");
	});
	const redoMs = await time(() => {
		for (let u = 0; u < undos; u += 1) key("y");
	});
	return { strokesMs, fillsMs, undoMs, redoMs };
}

async function bench(browser, origin) {
	const result = {};
	for (const [width, height] of BENCH_SIZES) {
		const runs = [];
		for (let i = 0; i < BENCH_RUNS; i += 1) {
			const { context, page } = await newGuardedPage(browser, origin);
			await context.addInitScript(([w, h]) => {
				localStorage.setItem("width", JSON.stringify(w));
				localStorage.setItem("height", JSON.stringify(h));
			}, [width, height]);
			await page.goto(`${origin}/`);
			await page.waitForFunction(READY, null, { polling: "raf" });
			await page.waitForFunction(([w, h]) => {
				const c = document.querySelector(".main-canvas");
				return c.width === w && c.height === h;
			}, [width, height]);
			await sleep(1000);
			runs.push(await page.evaluate(drawingBench, { strokes: BENCH_STROKES, fills: BENCH_FILLS, undos: BENCH_UNDOS }));
			await context.close();
		}
		const pick = (k) => ({ median: median(runs.map((r) => r[k])), runs: runs.map((r) => r[k]) });
		result[`${width}x${height}`] = { strokesMs: pick("strokesMs"), fillsMs: pick("fillsMs"), undoMs: pick("undoMs"), redoMs: pick("redoMs") };
	}
	return result;
}

async function measure(dir, port, benchOnly) {
	const server = spawn("python", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", dir], { stdio: "ignore" });
	await sleep(800);
	const origin = `http://127.0.0.1:${port}`;
	const browser = await chromium.launch({ executablePath: BRAVE });
	try {
		const warm = await warmStart(browser, origin);
		const drawing = await bench(browser, origin);
		if (benchOnly) {
			return { target: dir, date: new Date().toISOString(), browser: browser.version(), warmStartMs: warm, drawing };
		}
		const cold = [];
		for (let i = 0; i < RUNS; i += 1) {
			const { context, page, cdp } = await newGuardedPage(browser, origin);
			await cdp.send("Network.enable");
			await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
			await page.goto(`${origin}/`);
			await page.waitForFunction(READY, null, { polling: "raf" });
			cold.push(Math.round(await page.evaluate(() => performance.now())));
			await context.close();
		}

		const { context, page, cdp } = await newGuardedPage(browser, origin);
		await cdp.send("Performance.enable");
		await page.goto(`${origin}/`);
		await page.waitForFunction(READY, null, { polling: "raf" });
		await sleep(2000); // let deferred work settle
		const heap = async () => {
			await cdp.send("HeapProfiler.collectGarbage");
			const { metrics } = await cdp.send("Performance.getMetrics");
			return Math.round(metrics.find((m) => m.name === "JSHeapUsedSize").value / 1024);
		};
		const heapAfterLoad = await heap();

		await page.locator(".tool[title=Brush], .just-group-brushes .just-split-main").click();
		const box = await page.locator(".main-canvas").boundingBox();
		for (let s = 0; s < STROKES; s += 1) {
			const x = box.x + 10 + ((s * 37) % (box.width - 20));
			const y = box.y + 10 + ((s * 53) % (box.height - 20));
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + 40, y + 25, { steps: 8 });
			await page.mouse.up();
		}
		await sleep(1000);
		const heapAfterStrokes = await heap();

		// Playwright starts Chromium with --user-data-dir=<tmp profile>.
		const ps = execFileSync("ps", ["-eo", "args="], { encoding: "utf8" });
		const dirs = [...ps.matchAll(/--user-data-dir=(\S+)/g)].map((m) => m[1]).filter((d) => d.includes("playwright"));
		const pids = [...new Set(dirs.flatMap((d) => rendererPids(d)))];
		const pss = pids.map((pid) => ({ pid, pssKiB: pssKiB(pid) })).filter((p) => p.pssKiB !== null)
			.sort((a, b) => b.pssKiB - a.pssKiB);

		await context.close();
		return {
			target: dir,
			date: new Date().toISOString(),
			browser: browser.version(),
			coldStartMs: { median: median(cold), runs: cold },
			warmStartMs: warm,
			jsHeapKiB: { afterLoad: heapAfterLoad, after50Strokes: heapAfterStrokes },
			rendererPssKiB: pss[0]?.pssKiB ?? null,
			allRenderersPssKiB: pss,
			drawing,
		};
	} finally {
		await browser.close();
		server.kill();
	}
}

const benchOnly = process.argv.includes("--bench-only");
const targets = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!targets.length) {
	console.error("usage: node scripts/measure-runtime.mjs <dir>:<port> ...");
	process.exit(2);
}
for (const t of targets) {
	const [dir, port] = t.split(":");
	console.log(JSON.stringify(await measure(dir, Number(port), benchOnly)));
}
