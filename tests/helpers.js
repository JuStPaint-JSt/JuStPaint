import { expect } from "./fixtures.js";

/** The theme a page starts in, unless one was chosen before (the default is Just, D-067). */
export const start_in = (page, theme) => page.addInitScript((theme) => {
	try {
		localStorage["jspaint theme"] ??= theme;
	} catch { /* a frame that the CSP blocked has no storage */ }
}, theme);

/** Opens the app in the Win98 UI with a fresh profile and waits until the canvas is ready. */
export async function openApp(page, hash = "") {
	await start_in(page, "system");
	await page.goto(`/${hash}`);
	await expect(page.locator(".main-canvas")).toBeVisible();
	// WHY: app.js finishes setting up (tools, session) after the canvas exists.
	// app-state.js globals are top-level `let`/`const` of a classic script:
	// global, but not properties of `window`.
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".tool.selected"));
}

/**
 * Opens the app in the Just UI.
 * WHY animation off by default: most tests read the zoom right after a
 * zoom action; the animation (D-037) has its own test.
 * @param {import("@playwright/test").Page} page
 * @param {string} [theme]
 * @param {{ animation?: "on" | "off" | null }} [options] null: no choice stored
 */
export async function openJust(page, theme = "just-light.css", { animation = "off" } = {}) {
	await page.addInitScript(([theme, animation]) => {
		localStorage["jspaint theme"] = theme;
		if (animation) {
			localStorage["jspaint just animations"] = animation;
		}
	}, [theme, animation]);
	await page.goto("/");
	await expect(page.locator(".main-canvas")).toBeVisible();
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".just-toolbar"));
}

/**
 * Opens a top-level menu and walks `path` (submenu labels, then the item).
 * Returns the locator of the last opened popup.
 */
export async function menu(page, top, ...path) {
	const button = page.locator(".menu-button", { hasText: top }).first();
	await button.click();
	let popup = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
	await expect(popup).toBeVisible();
	for (const label of path) {
		const item = popup.locator(`.menu-item[aria-label="${label}"]`).first();
		const submenuId = await item.getAttribute("aria-controls");
		await item.click();
		if (submenuId) {
			popup = page.locator(`[id="${submenuId}"]`);
			await expect(popup).toBeVisible();
		}
	}
	return popup;
}

/** Labels of the items directly in a popup: "Label", "Label >" (submenu), "Label (disabled)". */
export function menuLabels(popup) {
	return popup.locator(":scope > table .menu-item").evaluateAll((els) => els.map((el) => {
		const label = el.getAttribute("aria-label");
		const disabled = el.getAttribute("aria-disabled") === "true";
		const submenu = el.hasAttribute("aria-controls");
		return `${label}${submenu ? " >" : ""}${disabled ? " (disabled)" : ""}`;
	}));
}

export async function closeMenus(page) {
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
}

/** Cheap fingerprint of the main canvas pixels. */
export function canvasHash(page) {
	return page.evaluate(() => {
		// eslint-disable-next-line no-undef
		const c = main_canvas;
		const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
		let h = 0;
		for (let i = 0; i < data.length; i += 1) h = (h * 31 + data[i]) | 0;
		return `${c.width}x${c.height}:${h}`;
	});
}

/**
 * Every `step`-th pixel of the main canvas (RGBA values), for comparisons
 * with a tolerance.
 * WHY: Brave "farbles" canvas readouts (adds +-1 noise to some channels), so
 * an image that went through toDataURL and back never hashes the same.
 */
export function canvasSample(page, step = 4) {
	return page.evaluate((st) => {
		// eslint-disable-next-line no-undef
		const c = main_canvas;
		const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
		const out = [c.width, c.height];
		for (let y = 0; y < c.height; y += st) {
			for (let x = 0; x < c.width; x += st) {
				const i = (y * c.width + x) * 4;
				out.push(data[i], data[i + 1], data[i + 2], data[i + 3]);
			}
		}
		return out;
	}, step);
}

/** Keeps the whole picture in the page, for changeOfPicture(): sending a million numbers out took 10 s a time. */
export function keepPicture(page) {
	return page.evaluate(() => { window.kept_picture = main_canvas.getContext("2d").getImageData(0, 0, main_canvas.width, main_canvas.height); });
}
/** Largest difference of a channel since keepPicture() (Infinity if the size differs). */
export function changeOfPicture(page) {
	return page.evaluate(() => {
		const { width, height, data } = window.kept_picture;
		if (width !== main_canvas.width || height !== main_canvas.height) { return Infinity; }
		const now = main_canvas.getContext("2d").getImageData(0, 0, width, height).data;
		return data.reduce((max, value, i) => Math.max(max, Math.abs(value - now[i])), 0);
	});
}

/** Largest per-channel difference between two samples (Infinity if sizes differ). */
export function maxDifference(a, b) {
	if (a.length !== b.length || a[0] !== b[0] || a[1] !== b[1]) return Infinity;
	let max = 0;
	for (let i = 2; i < a.length; i += 1) max = Math.max(max, Math.abs(a[i] - b[i]));
	return max;
}

/** Drags on the main canvas between two points given in canvas fractions. */
export async function dragOnCanvas(page, from = [0.2, 0.2], to = [0.5, 0.5]) {
	const box = await page.locator(".main-canvas").boundingBox();
	const x = (f) => box.x + box.width * f;
	const y = (f) => box.y + box.height * f;
	await page.mouse.move(x(from[0]), y(from[1]));
	await page.mouse.down();
	await page.mouse.move(x((from[0] + to[0]) / 2), y((from[1] + to[1]) / 2), { steps: 5 });
	await page.mouse.move(x(to[0]), y(to[1]), { steps: 5 });
	await page.mouse.up();
}

export async function clickOnCanvas(page, at, options = {}) {
	const box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1], options);
}

export async function selectTool(page, title) {
	await page.locator(`.tool[title="${title}"]`).click();
}

/** Visible window (dialog) titles. */
export function windowTitles(page) {
	return page.locator(".window:visible .window-title").allTextContents();
}

/**
 * Reads the autosave of the current #local: session (D-034: a PNG Blob in
 * IndexedDB, stored as { image, saved } since D-035) in the page. "bytes": "size:hash" of the Blob (exact), or null.
 * "difference": the largest channel difference from the canvas; Infinity
 * if there is no autosave or its size differs.
 * WHY not exact pixels: Brave "farbles" canvas reads, so two reads of the
 * same big canvas can differ by 1 in a few hundred values.
 * WHY one function with a mode: the app's CSP forbids eval in the page.
 */
function inspectAutosave(page, mode) {
	return page.evaluate(async (mode) => {
		const key = `image#${location.hash.replace(/^#local:/, "")}`;
		const db = await new Promise((resolve, reject) => {
			const request = indexedDB.open("justpaint");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		let blob;
		try {
			if (db.objectStoreNames.contains("autosaves")) {
				blob = await new Promise((resolve, reject) => {
					const request = db.transaction("autosaves").objectStore("autosaves").get(key);
					request.onsuccess = () => resolve(request.result?.image);
					request.onerror = () => reject(request.error);
				});
			}
		} finally {
			db.close();
		}
		if (mode === "bytes") {
			if (!blob) return null;
			const bytes = new Uint8Array(await blob.arrayBuffer());
			let hash = 2166136261; // FNV-1a
			for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
			return `${bytes.length}:${hash >>> 0}`;
		}
		if (!blob) return Infinity;
		const bitmap = await createImageBitmap(blob, { colorSpaceConversion: "none" });
		/* eslint-disable no-undef */
		if (bitmap.width !== main_canvas.width || bitmap.height !== main_canvas.height) return Infinity;
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const ctx = canvas.getContext("2d");
		ctx.drawImage(bitmap, 0, 0);
		const stored = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
		const shown = main_ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
		/* eslint-enable no-undef */
		let max = 0;
		for (let i = 0; i < stored.length; i++) max = Math.max(max, Math.abs(stored[i] - shown[i]));
		return max;
	}, mode);
}

/** The stored autosave as "size:hash" of its bytes (exact), or null. */
export function readAutosave(page) {
	return inspectAutosave(page, "bytes");
}

/** Waits until the autosave of the current #local: session equals the canvas. */
export async function waitForAutosave(page, options = {}) {
	await expect.poll(() => inspectAutosave(page, "difference"), options).toBeLessThanOrEqual(1);
}
