// The app's keys act on the picture and the tools; they must not fire while
// the user works in a window (dialog), in the Just Settings page or in a
// text field (owner's bug report 2026-12-20: Ctrl+"+" in Settings showed the
// brush size preview).
// App globals, read inside page.evaluate():
/* global brush_size, get_tool_by_id, magnification, selected_tool, selection, undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, openApp, openJust } from "./helpers.js";

/** Brush tool, one stroke (so there is something to undo), no selection. */
async function prepare(page) {
	await page.evaluate(async () => {
		const { select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_BRUSH"));
	});
	await dragOnCanvas(page, [0.1, 0.1], [0.3, 0.2]);
}

const state = (page) => page.evaluate(() => ({
	tool: selected_tool.id,
	brush: brush_size,
	undos: undos.length,
	selection: Boolean(selection),
	zoom: magnification,
}));

/** Every key below would change the state if the app handled it. */
const KEYS = ["Control+Equal", "Control+Minus", "Control+NumpadAdd", "Control+x", "s", "z", "Equal", "Minus", "NumpadAdd", "Control+z", "Control+a", "Delete", "p", "e", "t"];

/**
 * Presses KEYS with the focus at `focus` and checks nothing happened.
 * @param {import("@playwright/test").Page} page
 * @param {() => Promise<void>} focus
 */
async function expectKeysIgnored(page, focus) {
	const before = await state(page);
	for (const key of KEYS) {
		await focus();
		await page.keyboard.press(key);
		expect(await state(page), `${key} acted`).toEqual(before);
	}
}

/**
 * A click on a window's title, as a user would, then a wait until the
 * focus is in it (os-gui moves the focus there a moment after the click).
 */
async function focusWindow(win) {
	await win.locator(".window-title").click();
	await expect.poll(() => win.evaluate((w) => w.contains(document.activeElement))).toBe(true);
}

const WIN98_WINDOWS = [
	["About JuStPaint", "show_about_paint", ".about-paint"],
	["Document History", "show_document_history", ".history-window"],
	["Attributes", "image_attributes", ".dialog-window"],
	["Stretch and Skew", "image_stretch_and_skew", ".dialog-window"],
];

for (const family of ["win98", "just"]) {
	for (const [name, fn, selector] of WIN98_WINDOWS) {
		// In Just, Attributes and Stretch and Skew are native dialogs (below).
		if (family === "just" && selector === ".dialog-window") {
			continue;
		}
		test(`${family}: keys do nothing in ${name}`, async ({ page }) => {
			await (family === "just" ? openJust(page) : openApp(page));
			await prepare(page);
			await page.evaluate((f) => import("/src/functions.js").then((m) => m[f]()), fn);
			const win = page.locator(family === "just" && selector === ".history-window" ? ".window.just-history" : `.window${selector}`).last();
			await expect(win).toBeVisible();
			await expectKeysIgnored(page, () => focusWindow(win));
		});
	}
	test(`${family}: keys do nothing in Manage Storage`, async ({ page }) => {
		await (family === "just" ? openJust(page) : openApp(page));
		await prepare(page);
		await page.evaluate(() => import("/src/manage-storage.js").then((m) => m.manage_storage()));
		const win = page.locator(".window.storage-manager, .window:has(.storage-manager)").last();
		await expect(win).toBeVisible();
		await expectKeysIgnored(page, () => focusWindow(win));
	});
}

test("just: keys do nothing in Settings, wherever the focus is", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	// A mouse click on the gear: the focus stays on the gear, outside the page.
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await expect(page.locator(".just-settings")).toBeVisible();
	await expectKeysIgnored(page, async () => { });
	// The focus on a control inside Settings.
	await expectKeysIgnored(page, () => page.locator(".just-settings summary").first().focus());
	// No size preview showed up.
	await expect(page.locator(".just-size-preview")).toBeHidden();
	// Settings closed: the keys work again.
	await page.keyboard.press("Escape");
	await expect(page.locator(".just-settings")).toBeHidden();
	const before = await state(page);
	await page.keyboard.press("Control+NumpadAdd");
	expect((await state(page)).brush).toBe(before.brush + 1);
});

test("just: keys do nothing in Image properties and Resize and skew", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	for (const fn of ["image_attributes", "image_stretch_and_skew"]) {
		await page.evaluate((f) => import("/src/functions.js").then((m) => m[f]()), fn);
		const dialog = page.locator("dialog[open]");
		await expect(dialog).toBeVisible();
		await expectKeysIgnored(page, () => dialog.locator("h2, h1, p").first().click());
		await page.keyboard.press("Escape");
		await expect(dialog).toHaveCount(0);
	}
});

for (const family of ["win98", "just"]) {
	test(`${family}: keys type in a text field of a window`, async ({ page }) => {
		await (family === "just" ? openJust(page) : openApp(page));
		await prepare(page);
		// Attributes: a Win98 window, or in Just a native dialog.
		await page.evaluate(() => import("/src/functions.js").then((m) => m.image_attributes()));
		const before = await state(page);
		const input = page.locator(".window input[type='text'], .window input[type='number'], dialog[open] input:not([type='radio'])").first();
		await expect(input).toBeVisible();
		await input.fill("12");
		await input.press("Minus");
		await input.press("Control+a");
		await input.press("Control+z");
		await input.press("Delete");
		expect(await state(page)).toEqual(before);
	});
}

test("win98: the keys still work with a window open but the focus on the picture", async ({ page }) => {
	await openApp(page);
	await prepare(page);
	await page.evaluate(() => import("/src/functions.js").then((m) => m.show_document_history()));
	await expect(page.locator(".window.history-window")).toBeVisible();
	await dragOnCanvas(page, [0.4, 0.4], [0.6, 0.5]);
	const before = await state(page);
	await page.keyboard.press("Control+z");
	expect((await state(page)).undos).toBe(before.undos - 1);
});

/** Records whether each keydown reached the window with its default prevented. */
async function recordPrevented(page) {
	await page.evaluate(() => {
		window.__prevented = {};
		addEventListener("keydown", (e) => {
			const mods = `${e.ctrlKey ? "Control+" : ""}${e.shiftKey ? "Shift+" : ""}`;
			window.__prevented[mods + e.key] = e.defaultPrevented;
		});
	});
	return () => page.evaluate(() => window.__prevented);
}

test("win98: in a window the browser does not get the app's keys either", async ({ page }) => {
	await openApp(page);
	const prevented = await recordPrevented(page);
	// About: the focus on a button.
	await page.evaluate(() => import("/src/functions.js").then((m) => m.show_about_paint()));
	const about = page.locator(".window.about-paint");
	for (const key of ["F1", "Control+r", "Control+e", "Control+l", "Control+s", "Control+Equal", "Control+c"]) {
		await focusWindow(about);
		await page.keyboard.press(key);
	}
	expect(await prevented()).toMatchObject({
		"F1": true,
		"Control+r": true,
		"Control+e": true,
		"Control+l": true,
		"Control+s": true,
		"Control+=": true,
		"Control+c": false,
	});
	// A text field in Attributes: no page zoom, help or reload; the editing
	// keys stay native.
	await page.evaluate(() => import("/src/functions.js").then((m) => m.image_attributes()));
	const input = page.locator(".window.dialog-window input[type='text'], .window.dialog-window input[type='number']").first();
	await expect(input).toBeVisible();
	await page.evaluate(() => { window.__prevented = {}; });
	for (const key of ["Control+Equal", "Control+Minus", "F1", "Control+r", "Control+a", "Control+z"]) {
		await input.press(key);
	}
	expect(await prevented()).toMatchObject({
		"Control+=": true,
		"Control+-": true,
		"F1": true,
		"Control+r": true,
		"Control+a": false,
		"Control+z": false,
	});
});

test("just: Escape closes Settings opened with the mouse; F11 and F12 stay the app's", async ({ page }) => {
	await openJust(page);
	const prevented = await recordPrevented(page);
	const gear = page.locator('.just-menu-row [data-tooltip="Settings"]');
	await gear.click();
	await expect(page.locator(".just-settings")).toBeVisible();
	await page.keyboard.press("F11");
	await page.keyboard.press("F12");
	expect(await prevented()).toMatchObject({ "F11": true, "F12": true });
	await page.keyboard.press("Escape");
	await expect(page.locator(".just-settings")).toBeHidden();
	await expect(gear).toBeFocused();
});

test("Escape while the pointer waits on a submenu: it does not come up afterwards", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-menu-row .menu-button").nth(2).click(); // View
	const item = page.locator(".menu-popup:visible .menu-item[aria-haspopup='true']").first();
	// WHY not hover(): the browser mostly tells at once that the pointer has left the closed menu. On a busy machine it came too late.
	await item.dispatchEvent("pointerenter");
	await page.keyboard.press("Escape");
	await page.waitForTimeout(700); // (it opens after half a second)
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
});
