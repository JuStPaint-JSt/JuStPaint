import { expect } from "./fixtures.js";

/** Opens the app with a fresh profile and waits until the canvas is ready. */
export async function openApp(page, hash = "") {
	await page.goto(`/${hash}`);
	await expect(page.locator(".main-canvas")).toBeVisible();
	// WHY: app.js finishes setting up (tools, session) after the canvas exists.
	// app-state.js globals are top-level `let`/`const` of a classic script:
	// global, but not properties of `window`.
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".tool.selected"));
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
