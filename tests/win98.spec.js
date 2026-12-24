// The Win98 interface: Tool Box, Color Box, menus and Edit Colors, and what they leave behind.
import { test, expect } from "./fixtures.js";
import { menu, openApp } from "./helpers.js";

const EDIT_COLORS = ".edit-colors-window";

/** @param {import("@playwright/test").Page} page */
const set_theme = async (page, name) => {
	await page.evaluate((name) => import("/src/theme.js").then((theme) => { theme.set_theme(name); }), name);
	await page.waitForFunction((name) => getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").includes(`"${name}"`), name);
};

// What is made again and again must leave no listeners: they keep what it was, and run at every event.
for (const [name, use] of /** @type {const} */ ([
	["a theme change", async (page) => { await set_theme(page, "classic.css"); await set_theme(page, "modern.css"); }],
	["the pointer over a tool", async (page) => { await page.locator(".tool").first().hover(); await page.locator(".canvas-area").hover(); }],
])) {
	test(`${name} leaves nothing listening`, async ({ page }) => {
		await openApp(page);
		const listeners = () => page.evaluate(() => [window, ...document.querySelectorAll(".tool")]
			.flatMap((target) => Object.values($._data(target, "events"))).reduce((sum, { length }) => sum + length, 0));
		await use(page);
		const after_one = await listeners();
		await use(page);
		await use(page);
		expect(await listeners()).toBe(after_one);
	});
}

test("every color swatch is drawn again when the theme changes", async ({ page }) => {
	await openApp(page);
	const drawn = () => page.evaluate(() => [...document.querySelectorAll(".swatch")].filter((swatch) => {
		const canvas = swatch.querySelector("canvas");
		return canvas.width === swatch.clientWidth && canvas.height === swatch.clientHeight && canvas.getContext("2d").getImageData(0, 0, 1, 1).data[3] === 255;
	}).length);
	// 28 of the palette and the two colors in use (the third is not set).
	await expect.poll(drawn).toBe(30);
	await page.evaluate(() => {
		for (const canvas of document.querySelectorAll(".swatch canvas")) {
			canvas.width = 1;
		}
	});
	expect(await drawn()).toBe(0);
	await set_theme(page, "classic.css");
	await expect.poll(drawn).toBe(30);
});

test("a closed Edit Colors window draws nothing any more", async ({ page }) => {
	await openApp(page);
	await menu(page, "Colors", "Edit Colors...");
	const drawn_at_a_pointer_release = () => page.evaluate(() => {
		let drawn = 0;
		const { fillRect } = CanvasRenderingContext2D.prototype;
		CanvasRenderingContext2D.prototype.fillRect = function (...args) {
			drawn++;
			fillRect.apply(this, args);
		};
		$(window).triggerHandler("pointerup");
		CanvasRenderingContext2D.prototype.fillRect = fillRect;
		return drawn;
	});
	expect(await drawn_at_a_pointer_release()).toBeGreaterThan(1000);
	await page.locator(EDIT_COLORS).getByRole("button", { name: "Cancel" }).click();
	expect(await drawn_at_a_pointer_release()).toBe(0);
});
