#!/usr/bin/env node
// Dev-only: the README screenshots in docs/images (D-040) and the picture the browser
// shows when it offers to install the app (the manifest's, a PNG).
// Usage: node scripts/screenshots.mjs
// Serves app/ with python on 127.0.0.1:8711, drives Brave Origin (headless,
// fresh profile, 1280x800, no request outside the origin) and, for each UI,
// draws the same demo picture with the app's own tools (bucket, shapes,
// brush, airbrush - no outside images), then captures the page alone: no
// desktop, window frame, user or file names. Each PNG is written as a
// lossless WebP with ImageMagick 7 (`magick`), as the gen-icons script does.
import { chromium } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BRAVE = "/usr/bin/brave-origin";
const PORT = 8711; // tests use 8710, manual dev 8700
const ORIGIN = `http://127.0.0.1:${PORT}`;
const OUT = "docs/images";
const CANVAS = [760, 440];

const INSTALL_PICTURE = "app/images/meta/main-screenshot.png";

// (The dark ones are shown when GitHub uses its dark theme.)
const SHOTS = [
	{ file: "just-light", theme: "just-light.css" },
	{ file: "just-dark", theme: "just-dark.css" },
	{ file: "win98-classic", theme: "classic.css" },
	{ file: "win98-dark", theme: "dark.css" },
];

const server = spawn("python", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", "app"], { stdio: "ignore" });
const tmp = mkdtempSync(join(tmpdir(), "jst-shots-"));
try {
	await waitForServer();
	const browser = await chromium.launch({ executablePath: BRAVE });
	for (const shot of SHOTS) {
		const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
		await context.route((url) => !url.href.startsWith(ORIGIN), (route) => route.abort());
		await context.addInitScript((theme) => {
			localStorage["jspaint theme"] = theme;
			localStorage["jspaint just animations"] = "off";
			// The one-time Brave notice would cover the picture.
			localStorage["canvas noise notice off"] = "1";
		}, shot.theme);
		const page = await context.newPage();
		await page.goto(`${ORIGIN}/`);
		await page.waitForFunction(() => document.readyState === "complete" &&
			typeof selected_tool !== "undefined" && document.querySelector(".tool.selected, .just-toolbar"));
		await drawDemo(page);
		// Pointer beside the picture, over nothing: no tooltip, no hover effect.
		await page.mouse.move(1240, 700);
		await page.waitForTimeout(300);
		const png = join(tmp, `${shot.file}.png`);
		await page.screenshot({ path: png });
		const webp = join(OUT, `${shot.file}.webp`);
		execFileSync("magick", [png, "-define", "webp:lossless=true", "-define", "webp:method=6", webp]);
		console.log(`${webp}: ${statSync(webp).size} B`);
		if (shot === SHOTS[0]) {
			execFileSync("magick", [png, "-colors", "256", "-define", "png:compression-level=9", `PNG8:${INSTALL_PICTURE}`]);
			console.log(`${INSTALL_PICTURE}: ${statSync(INSTALL_PICTURE).size} B`);
		}
		await context.close();
	}
	await browser.close();
} finally {
	server.kill();
	rmSync(tmp, { recursive: true, force: true });
}

async function waitForServer() {
	for (let i = 0; i < 50; i++) {
		try {
			await fetch(`${ORIGIN}/`);
			return;
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
	}
	throw new Error("server did not start");
}

/**
 * A small landscape, drawn like a user would: tool, color, mouse.
 * @param {import("@playwright/test").Page} page
 */
async function drawDemo(page) {
	await page.evaluate(async ([w, h]) => {
		const { resize_canvas_without_saving_dimensions } = await import("/src/functions.js");
		resize_canvas_without_saving_dimensions(w, h);
	}, CANVAS);
	await page.waitForTimeout(300);
	const box = await page.locator(".main-canvas").boundingBox();
	const scale = box.width / CANVAS[0];
	/** canvas pixels -> page coordinates */
	const at = (x, y) => [box.x + x * scale, box.y + y * scale];
	const use = (tool, color, size) => page.evaluate(async ([tool, color, size]) => {
		const { select_tool } = await import("/src/functions.js");
		/* eslint-disable no-undef */
		select_tool(get_tool_by_id(tool));
		selected_colors.foreground = color;
		if (size) {
			brush_size = airbrush_size = stroke_size = size;
		}
		$(window).trigger("option-changed");
		/* eslint-enable no-undef */
	}, [tool, color, size]);
	const drag = async (points, steps = 8) => {
		await page.mouse.move(...at(...points[0]));
		await page.mouse.down();
		for (const point of points.slice(1)) {
			await page.mouse.move(...at(...point), { steps });
		}
		await page.mouse.up();
	};
	const click = async (x, y) => {
		await page.mouse.click(...at(x, y));
	};

	// Sky, ground, sun.
	await use("TOOL_FILL", "#9fd3f2");
	await click(20, 20);
	await use("TOOL_LINE", "#2f7d32", 2);
	await drag([[0, 360], [759, 360]]);
	await use("TOOL_FILL", "#66bb6a");
	await click(380, 420);
	await use("TOOL_ELLIPSE", "#f9a825", 2);
	await drag([[600, 40], [690, 130]]);
	await use("TOOL_FILL", "#ffeb3b");
	await click(645, 85);
	// House: walls, roof, door, window.
	await use("TOOL_RECTANGLE", "#5d4037", 2);
	await drag([[170, 230], [350, 360]]);
	await use("TOOL_FILL", "#ffcc80");
	await click(200, 300);
	await use("TOOL_LINE", "#5d4037", 2);
	await drag([[155, 232], [260, 150]]);
	await drag([[260, 150], [365, 232]]);
	await drag([[155, 232], [365, 232]]);
	await use("TOOL_FILL", "#c62828");
	await click(260, 200);
	await use("TOOL_RECTANGLE", "#5d4037", 2);
	await drag([[240, 290], [280, 360]]);
	await use("TOOL_FILL", "#8d6e63");
	await click(260, 330);
	await use("TOOL_RECTANGLE", "#5d4037", 2);
	await drag([[190, 255], [225, 285]]);
	await use("TOOL_FILL", "#e3f2fd");
	await click(207, 270);
	// Clouds (airbrush), a path and flowers (brush).
	await use("TOOL_AIRBRUSH", "#ffffff", 24);
	for (const [x, y] of [[90, 70], [130, 60], [170, 75], [380, 95], [420, 85]]) {
		await drag([[x, y], [x + 25, y + 4], [x + 5, y + 8]], 12);
	}
	await use("TOOL_BRUSH", "#a1887f", 10);
	await drag([[260, 362], [300, 390], [360, 410], [430, 440]], 10);
	for (const [color, x, y] of [["#e91e63", 470, 380], ["#ffffff", 510, 395], ["#7e57c2", 555, 375], ["#e91e63", 600, 400], ["#ffffff", 120, 395], ["#7e57c2", 80, 410]]) {
		await use("TOOL_BRUSH", "#33691e", 3);
		await drag([[x, y + 22], [x, y]]);
		await use("TOOL_BRUSH", color, 12);
		await drag([[x - 1, y], [x + 1, y]], 2);
	}
	await use("TOOL_PENCIL", "#000000");
}
