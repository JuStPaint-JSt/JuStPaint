#!/usr/bin/env node
// Dev-only: profiles fast strokes on a big picture (Q46).
// Usage: node scripts/profile-strokes.mjs <port> <theme|-> <width> <height> [tool] [trace.json]
//   e.g. HEADED=1 node scripts/profile-strokes.mjs 8720 just-light.css 3000 2000 Brush captures/q46.json
// Serve app/ on <port> first. HEADED=1 opens a Brave window on Wayland (real
// frame pacing); headless (--enable-gpu) uses the GPU too, but its frame swap
// costs ~10 ms even on a small picture, so it overstates the GPU time.
// Method: 1920x1000 viewport, the picture size from the stored width/height,
// windows over the canvas closed, 12 strokes of 15 moves 8 ms apart with
// 60 ms between strokes (Playwright input = the browser's input pipeline),
// then 2.5 s for the autosave. Prints the Event Timing durations (input ->
// next frame) of pointerdown/up, long tasks, and the history length; with a
// trace path it saves a Chromium trace (analyze it in DevTools, or count
// GPU-thread tasks per pointerdown/up).
/* global magnification, main_canvas, undos */
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const [port, theme, W, H, tool = "Brush", trace = ""] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headed = !!process.env.HEADED;
const browser = await chromium.launch({
	executablePath: "/usr/bin/brave-origin",
	headless: !headed,
	args: headed ? ["--ozone-platform=wayland"] : ["--enable-gpu"],
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1000 } });
await context.addInitScript(([theme, w, h]) => {
	if (theme !== "-") {
		localStorage["jspaint dev just"] = "true";
		localStorage["jspaint theme"] = theme;
	}
	localStorage.setItem("width", JSON.stringify(+w));
	localStorage.setItem("height", JSON.stringify(+h));
	window.__events = [];
	window.__long = [];
	new PerformanceObserver((list) => {
		for (const e of list.getEntries()) window.__events.push({ name: e.name, duration: e.duration, handler: e.processingEnd - e.processingStart });
	}).observe({ type: "event", durationThreshold: 16, buffered: true });
	new PerformanceObserver((list) => {
		for (const e of list.getEntries()) window.__long.push({ t: e.startTime, d: e.duration });
	}).observe({ type: "longtask", buffered: true });
}, [theme, W, H]);
const page = await context.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("console error:", m.text()); });
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(([w, h]) => typeof main_canvas !== "undefined" &&
	main_canvas.width === +w && main_canvas.height === +h, [W, H], { timeout: 20000 });
await sleep(1500);
// (A fresh profile shows Brave's fingerprinting notice over the canvas.)
await page.evaluate(() => document.querySelectorAll(".os-window").forEach((w) => w.offsetParent && w.querySelector(".window-close-button")?.click()));
if (theme !== "-" && tool === "Brush") {
	await page.locator(".just-group-brushes .just-split-main").click();
} else if (theme !== "-" && tool !== "Pencil") {
	await page.locator(`.just-group-tools .just-button[aria-label="${tool}"]`).click();
}
await page.mouse.move(5, 500);
const box = await page.locator(".main-canvas").boundingBox();
console.log(`picture ${W}x${H}, shown ${Math.round(box.width)}x${Math.round(box.height)}, zoom ${await page.evaluate(() => magnification)}, ${tool}, ${headed ? "headed" : "headless"}`);
const cdp = await context.newCDPSession(page);
if (trace) {
	await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,blink,gpu,cc,viz", transferMode: "ReturnAsStream" });
}
await page.evaluate(() => { window.__events.length = 0; window.__long.length = 0; window.__t0 = performance.now(); });
const undos_before = await page.evaluate(() => undos.length);
for (let s = 0; s < 12; s++) {
	const x0 = box.x + 40 + (s * 97) % (box.width - 300);
	const y0 = box.y + 40 + (s * 53) % (box.height - 200);
	await page.mouse.move(x0, y0);
	await page.mouse.down();
	for (let i = 1; i <= 15; i++) {
		await page.mouse.move(x0 + i * 15, y0 + i * 8);
		await sleep(8);
	}
	await page.mouse.up();
	await sleep(60);
}
await sleep(2500);
const r = await page.evaluate(() => ({ events: window.__events, long: window.__long, t0: window.__t0, undos: undos.length }));
console.log(`strokes in history: ${r.undos - undos_before} of 12`);
for (const name of ["pointerdown", "pointerup"]) {
	const es = r.events.filter((e) => e.name === name);
	if (!es.length) continue;
	const d = es.map((e) => e.duration).sort((a, b) => a - b);
	const h = es.map((e) => e.handler).sort((a, b) => a - b);
	console.log(`${name}: input -> frame median ${d[d.length >> 1].toFixed(0)} ms, max ${d.at(-1).toFixed(0)}; handler median ${h[h.length >> 1].toFixed(1)} ms, max ${h.at(-1).toFixed(1)} (only events >= 16 ms)`);
}
console.log("long tasks (start:ms):", r.long.map((l) => `${(l.t - r.t0).toFixed(0)}:${l.d.toFixed(0)}`).join(" ") || "none");
if (trace) {
	const done = new Promise((resolve) => cdp.on("Tracing.tracingComplete", resolve));
	await cdp.send("Tracing.end");
	const { stream } = await done;
	const chunks = [];
	for (let eof = false; !eof;) {
		const part = await cdp.send("IO.read", { handle: stream });
		chunks.push(part.data);
		eof = part.eof;
	}
	writeFileSync(trace, chunks.join(""));
}
await browser.close();
