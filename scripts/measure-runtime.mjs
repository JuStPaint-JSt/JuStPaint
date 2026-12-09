#!/usr/bin/env node
// Dev-only: runtime metrics from SPEC 10 (cold start, JS heap, renderer PSS).
// Usage: node scripts/measure-runtime.mjs <dir>:<port> [<dir>:<port> ...]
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
//    (found via the process tree); "renderer" = the largest one, all listed.
import { chromium } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RUNS = 5;
const STROKES = 50;
const BRAVE = "/usr/bin/brave-origin";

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

async function newGuardedPage(browser, origin) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	await context.route("**/*", (route) => {
		const url = new URL(route.request().url());
		if (url.origin === origin || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
		return route.abort("blockedbyclient");
	});
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	return { context, page, cdp };
}

const READY = () => document.readyState === "complete" &&
	document.querySelector(".main-canvas") && document.querySelector(".tool.selected");

async function measure(dir, port) {
	const server = spawn("python", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", dir], { stdio: "ignore" });
	await sleep(800);
	const origin = `http://127.0.0.1:${port}`;
	const browser = await chromium.launch({ executablePath: BRAVE });
	try {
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

		await page.locator(".tool[title=Brush]").click();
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
			jsHeapKiB: { afterLoad: heapAfterLoad, after50Strokes: heapAfterStrokes },
			rendererPssKiB: pss[0]?.pssKiB ?? null,
			allRenderersPssKiB: pss,
		};
	} finally {
		await browser.close();
		server.kill();
	}
}

const targets = process.argv.slice(2);
if (!targets.length) {
	console.error("usage: node scripts/measure-runtime.mjs <dir>:<port> ...");
	process.exit(2);
}
for (const t of targets) {
	const [dir, port] = t.split(":");
	console.log(JSON.stringify(await measure(dir, Number(port))));
}
