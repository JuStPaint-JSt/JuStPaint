// Dev-only (D-104): how long a start takes until the app is painted and its tools are there: the page alone, in a browser that
// runs already, and all of it, with no browser running: from the start of the program. An older copy or JS Paint beside it.
//   node scripts/bench/closed-start.mjs jspaint=ref/jspaint-1.1.0 just=app --rounds=9
// Without a window (`--headless=new`, the real GPU), as Playwright starts it: a fresh profile of Brave Origin shows a page of its own in
// one first. So a real start, which has to make a window too, takes a little longer. The browser's files are in memory from the rounds
// before: the first start after a restart of the computer is slower still.
import { spawn } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { generate } from "../gen-sw.mjs";
import { GPU, read_args } from "./common.mjs";

const { variants, options } = read_args({ rounds: 9, tmp: "/tmp", theme: "" });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon" };
const folder = mkdtempSync(join(options.tmp, "jst-start-"));
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** Added to a copy of the app: tells when it is there. */
const TELL = (theme) => `
(function () {
	try { ${theme ? `localStorage["jspaint theme"] = ${JSON.stringify(theme)};` : ""} localStorage["canvas noise notice off"] = "1"; localStorage["jspaint just welcome shown"] = "1"; } catch (e) { /* none */ }
	var tools = 0;
	new MutationObserver(function (_, observer) {
		if (document.querySelector(".just-toolbar, .tool.selected")) { observer.disconnect(); tools = performance.now(); }
	}).observe(document, { childList: true, subtree: true });
	var timer = setInterval(function () {
		var paint = performance.getEntriesByName("first-contentful-paint")[0];
		if (!tools || !paint) { return; }
		clearInterval(timer);
		var ready = Math.max(tools, paint.startTime);
		navigator.sendBeacon("report", JSON.stringify({ at: performance.timeOrigin + ready, page: ready, cached: !!(navigator.serviceWorker && navigator.serviceWorker.controller) }));
	}, 20);
})();
`;

/** Resolves with the next report of a page. */
let report = () => { };
let port = 8900;
for (const variant of variants) {
	const dir = join(folder, variant.name);
	cpSync(variant.dir, dir, { recursive: true });
	appendFileSync(join(dir, "src/error-handling-basic.js"), TELL(options.theme));
	if (existsSync(join(dir, "sw.js"))) {
		generate(dir).write();
	}
	createServer((request, response) => {
		if (request.method === "POST") {
			let body = "";
			request.on("data", (part) => { body += part; });
			request.on("end", () => { response.writeHead(204).end(); report(JSON.parse(body)); });
			return;
		}
		const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
		const file = join(dir, path.endsWith("/") ? `${path}index.html` : path);
		if (!existsSync(file)) { response.writeHead(404).end(); return; }
		// (As GitHub Pages: ten minutes in the browser's cache.)
		response.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": file.endsWith("sw.js") ? "no-cache" : "max-age=600" }).end(readFileSync(file));
	}).listen(port, "127.0.0.1");
	Object.assign(variant, { port: port + 440, url: `http://127.0.0.1:${port++}/`, profile: join(folder, `profile-${variant.name}`), page: [], closed: [], cached: false });
	mkdirSync(variant.profile);
}
const FLAGS = [...GPU, "--headless=new", "--no-startup-window", "--window-size=1280,800", "--no-first-run", "--password-store=basic", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"];
/** All that were started: whatever happens, none stays when the script ends. */
const started = [];
const start = ({ profile, port }) => {
	const child = spawn("/usr/bin/brave-origin", [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, ...FLAGS], { detached: true, stdio: "ignore" });
	started.push(child);
	return child;
};
/** Opens the app in a tab as soon as the browser answers. */
const open_tab = async ({ port, url }) => {
	for (;;) {
		try {
			return await (await fetch(`http://127.0.0.1:${port}/json/new?${url}`, { method: "PUT" })).json();
		} catch {
			await sleep(5);
		}
	}
};
const stop = async (child) => {
	const ended = new Promise((done) => { child.on("exit", done); });
	process.kill(-child.pid, "SIGTERM");
	await Promise.race([ended, sleep(4000)]);
	await sleep(500);
};
/** @param {() => any} open */
const wait_for = async (name, open) => {
	const told = new Promise((resolve) => { report = resolve; });
	const from = Date.now();
	const opened = await open();
	const result = await Promise.race([told, sleep(8000)]);
	if (!result) { throw new Error(`${name}: nothing came in 8 s`); }
	return { opened, ms: result.at - from, ...result };
};
const click = (variant) => wait_for(variant.name, () => {
	const child = start(variant);
	open_tab(variant);
	return child;
});
process.on("exit", () => {
	started.forEach((child) => { try { process.kill(-child.pid, "SIGTERM"); } catch { /* gone */ } });
	rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

// The first start of all installs the app, and is not counted.
for (const variant of variants) {
	const { opened: child } = await click(variant);
	await sleep(4500);
	await stop(child);
}
for (let round = 0; round < options.rounds; round++) {
	for (const variant of round % 2 ? variants : [...variants].reverse()) {
		const { opened: child, ms } = await click(variant);
		variant.closed.push(ms);
		await sleep(600);
		await stop(child);
	}
}
for (const variant of variants) {
	start(variant);
}
await sleep(3000);
for (let round = 0; round < options.rounds + 2; round++) {
	for (const variant of round % 2 ? variants : [...variants].reverse()) {
		const { opened: tab, page, cached } = await wait_for(variant.name, () => open_tab(variant));
		if (round > 1) { variant.page.push(page); variant.cached = cached; } // (the first two warm up)
		await sleep(300);
		await fetch(`http://127.0.0.1:${variant.port}/json/close/${tab.id}`);
	}
}
const say = (list) => { const [low, middle, high] = [0, list.length >> 1, list.length - 1].map((i) => Math.round([...list].sort((a, b) => a - b)[i])); return `${middle} (${low}-${high})`; };
for (const { name, page, closed, cached } of variants) {
	console.log(`${name.padEnd(10)} browser running, the page: ${say(page)} ms   no browser running, all of it: ${say(closed)} ms   files from the ${cached ? "Service Worker" : "HTTP cache"}`);
}
process.exit(0);
