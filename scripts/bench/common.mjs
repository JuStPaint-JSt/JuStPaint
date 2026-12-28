/* global selected_tool */
// Dev-only: shared by the measurement scripts in this folder (D-051).
// Each takes app folders to compare as `name=folder`, so an older version is
// easy to put next to the current one:
//   git archive v1.7.0 app | tar x -C /tmp/v170   ->   old=/tmp/v170/app new=app
// WHY interleaved and medians: a busy machine shifts whole minutes, not one
// variant. Run them with nothing else going on.
import { spawn, execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const BRAVE = "/usr/bin/brave-origin";
/** The real GPU, as in a normal window: without it memory and frames say little. */
export const GPU = ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl-egl", "--enable-gpu-rasterization"];

/** Splits argv into `name=folder` variants and `--key=value` options. */
export function read_args(defaults = {}) {
	const args = process.argv.slice(2);
	const options = { ...defaults };
	const variants = [];
	for (const arg of args) {
		const [key, value] = arg.replace(/^--/, "").split(/=(.*)/s);
		if (arg.startsWith("--")) {
			options[key] = typeof defaults[key] === "number" ? Number(value) : value ?? true;
		} else {
			variants.push({ name: key, dir: resolve(value ?? key) });
		}
	}
	return { variants: variants.length ? variants : [{ name: "app", dir: resolve("app") }], options };
}

/** Serves every variant on a port of its own; stops them when the script ends. */
export async function serve(variants, first_port = 8840) {
	variants.forEach((variant, i) => {
		variant.url = `http://127.0.0.1:${first_port + i}/`;
		const server = spawn("python", ["-m", "http.server", String(first_port + i), "--bind", "127.0.0.1", "--directory", variant.dir], { stdio: "ignore" });
		process.on("exit", () => { server.kill(); });
	});
	await new Promise((done) => { setTimeout(done, 800); });
}

export const launch = ({ gpu = true, args = [] } = {}) => chromium.launch({ executablePath: BRAVE, args: [...(gpu ? GPU : []), ...args] });

/**
 * Opens the app. `theme` "": the version's own default, the Win98 UI before 2.0
 * and Just since; name one to compare across that line. Works for JS Paint 1.1.0
 * too (requests to other hosts are cut off).
 */
export async function open_app(browser, url, { theme = "", viewport = { width: 1600, height: 900 }, init, animations = "off", go = true, scale = 1, phone = false } = {}) {
	const context = await browser.newContext({ viewport, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: scale, isMobile: phone, hasTouch: phone });
	const page = await context.newPage();
	const host = new URL(url).host;
	await context.route((address) => address.protocol.startsWith("http") && address.host !== host, (route) => route.abort());
	await page.addInitScript(([theme, animations]) => {
		localStorage["canvas noise notice off"] = "1";
		localStorage["jspaint just welcome shown"] = "1";
		localStorage["jspaint just animations"] = animations;
		if (theme) {
			localStorage["jspaint theme"] = theme;
			localStorage["jspaint dev just"] = String(theme.startsWith("just")); // (versions before 2.0)
		}
	}, [theme, animations]);
	if (init) {
		await page.addInitScript(init);
	}
	const ready = async () => {
		await page.goto(url);
		await page.waitForFunction(() => typeof selected_tool !== "undefined" && selected_tool && document.querySelector(".just-toolbar, .tool.selected"));
	};
	if (go) {
		await ready();
	}
	return { context, page, ready };
}

/**
 * Memory of all processes of the browser this script started, in MB: `all`
 * (PSS), by type, and `gpu_buffers`: canvases and layers live there, in
 * ordinary RAM on an integrated GPU, and no PSS shows them (D-047).
 */
export function browser_memory() {
	const rows = execSync("ps -eo pid=,ppid=").toString().trim().split("\n").map((line) => line.trim().split(/\s+/).map(Number));
	const pids = [];
	const walk = (parent) => {
		for (const [pid, ppid] of rows) {
			if (ppid === parent) {
				pids.push(pid);
				walk(pid);
			}
		}
	};
	walk(process.pid);
	const memory = { all: 0, renderer: 0, gpu_process: 0, processes: 0, gpu_buffers: 0 };
	const clients = new Set();
	for (const pid of pids) {
		try {
			const command = readFileSync(`/proc/${pid}/cmdline`, "utf8");
			if (!/brave|chrom/i.test(command)) {
				continue;
			}
			const pss = Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"))[1]) / 1024;
			memory.all += pss;
			memory.processes++;
			if (command.includes("--type=renderer")) {
				memory.renderer = Math.max(memory.renderer, pss);
			} else if (command.includes("--type=gpu-process")) {
				memory.gpu_process += pss;
			}
			for (const fd of readdirSync(`/proc/${pid}/fdinfo`)) {
				const info = readFileSync(`/proc/${pid}/fdinfo/${fd}`, "utf8");
				const id = /drm-client-id:\s+(\d+)/.exec(info)?.[1];
				if (id && !clients.has(id)) {
					clients.add(id);
					memory.gpu_buffers += Number(/drm-resident-system\d*:\s+(\d+)/.exec(info)?.[1] ?? 0) / 1024;
				}
			}
		} catch { /* the process ended */ }
	}
	return memory;
}

/** What is free on the whole machine, in MB. */
export const available_memory = () => Number(/MemAvailable:\s+(\d+)/.exec(readFileSync("/proc/meminfo", "utf8"))[1]) / 1024;

export const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
export const percentile = (list, part) => [...list].sort((a, b) => a - b)[Math.floor(list.length * part)];
/** "median (min-max)" */
export const spread = (list, digits = 0) => `${median(list).toFixed(digits)} (${Math.min(...list).toFixed(digits)}-${Math.max(...list).toFixed(digits)})`;
