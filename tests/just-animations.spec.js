/* global main_canvas, main_ctx */
import { expect, test } from "./fixtures.js";
import { openJust } from "./helpers.js";

// What leaves has to look, in the first frame of its way out, as it did while it was open (D-095
// Am. 3): the layers went under the picture there, History lost its small pictures, and the
// dimming behind the tour was still whole in the last frame.

/** Runs `act` with every animation held at its start. */
const hold = async (page, act) => {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Animation.enable");
	await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
	await act();
	await page.waitForTimeout(400); // (longer than any of them takes: a clock of its own would be over)
	return async () => {
		await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
	};
};
/** Of two screenshots of the same size: how far apart their colors are at most. */
const biggest_difference = (page, ...shots) => page.evaluate(async (shots) => {
	const [a, b] = await Promise.all(shots.map(async (bytes) => {
		const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))]));
		const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
		ctx.drawImage(image, 0, 0);
		return ctx.getImageData(0, 0, image.width, image.height).data;
	}));
	return a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
}, shots.map((shot) => shot.toString("base64")));
const open = async (page) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	await page.evaluate(() => {
		main_ctx.fillStyle = "#c06";
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	});
};
const press = (page, selector) => page.evaluate((selector) => { /** @type {HTMLElement} */ (document.querySelector(selector)).click(); }, selector);

test("the layers leave over the picture, whole, and take the empty room around them along", async ({ page }) => {
	await open(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).resize_canvas_without_saving_dimensions(2000, 1500); });
	await page.evaluate(() => {
		main_ctx.fillStyle = "#c06";
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	});
	await press(page, ".just-layers-button");
	await expect(page.locator(".just-layer[role=option] canvas")).toHaveCount(1);
	await page.waitForTimeout(500);
	const { x, y, width, height } = await page.locator(".just-layers").boundingBox();
	// (Not the outer corners of the room, 12 px round it: they are rounded.)
	const clip = { x: x - 8, y, width: width + 16, height };
	const before = await page.screenshot({ clip });
	const go_on = await hold(page, () => press(page, ".just-layers-button"));
	expect(await biggest_difference(page, before, await page.screenshot({ clip }))).toBeLessThan(6); // (the soft edge of a corner)
	await go_on();
	await expect(page.locator(".just-layers")).toBeHidden();
	await expect(page.locator(".just-layer[role=option]")).toHaveCount(0); // (nothing of them stays in the memory)
});

test("History keeps its small pictures until it is gone", async ({ page }) => {
	await open(page);
	await page.keyboard.press("Control+i"); // (a step with a picture)
	await page.locator(".just-menu-row .menu-button").nth(1).click();
	await page.locator(".menu-popup:visible .menu-item", { hasText: "History" }).click();
	const pictures = page.locator(".just-history canvas");
	await expect(pictures.first()).toBeVisible();
	const count = await pictures.count();
	const list = await page.locator(".just-history-list").elementHandle();
	const go_on = await hold(page, () => press(page, ".just-history .window-close-button"));
	expect(await pictures.count()).toBe(count);
	await go_on();
	await expect(page.locator(".just-history")).toHaveCount(0);
	await expect.poll(() => list.evaluate((list) => list.querySelectorAll("canvas").length)).toBe(0);
});

test("the dimming behind the tour fades with it; the hidden layer's bar goes the way it came", async ({ page }) => {
	await open(page);
	const at_ends = (selector, pseudo) => page.evaluate(([selector, pseudo]) => {
		const element = document.querySelector(selector);
		return document.getAnimations().filter(({ effect }) => effect.target === element && (effect.pseudoElement ?? "") === pseudo)
			.filter(({ transitionProperty }) => transitionProperty === "opacity").map(({ effect }) => effect.getKeyframes().map(({ opacity }) => opacity));
	}, [selector, pseudo]);
	const show = async () => { await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(); }); };
	let go_on = await hold(page, show);
	expect(await at_ends(".just-welcome", "::backdrop")).toEqual([["0", "1"]]);
	await go_on();
	await page.waitForTimeout(500);
	go_on = await hold(page, () => page.keyboard.press("Escape"));
	expect(await at_ends(".just-welcome", "::backdrop")).toEqual([["1", "0"]]);
	await go_on();
	await expect(page.locator(".just-welcome")).toHaveCount(0);

	await page.keyboard.press("Control+Shift+n");
	await page.waitForFunction(() => document.querySelector(".just-layer-bar"));
	await page.keyboard.press("Control+h");
	await expect(page.locator(".just-layer-bar")).toBeVisible();
	await page.waitForTimeout(500);
	go_on = await hold(page, () => page.keyboard.press("Control+h"));
	await expect(page.locator(".just-layer-bar")).toBeVisible();
	expect(await at_ends(".just-layer-bar", "")).toEqual([["1", "0"]]);
	await go_on();
	await expect(page.locator(".just-layer-bar")).toBeHidden();
});

test("Animations off: no rule gives anything a transition or an animation, in Settings neither (D-082)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "off" });
	await press(page, ".just-open-settings");
	await expect(page.locator(".just-expander summary").first()).toBeVisible();
	const moving = () => page.evaluate(() => [...document.querySelectorAll("body *")].flatMap((element) => ["", "::before", "::after"].filter((pseudo) => {
		const style = getComputedStyle(element, pseudo || null);
		return /[1-9]/.test(style.transitionDuration + style.transitionDelay) || style.animationName !== "none";
	}).map((pseudo) => `${element.tagName}.${element.getAttribute("class")}${pseudo}`)));
	expect(await moving()).toEqual([]); // (the arrows of the lists turned)
	// (And with them on, the arrow still turns.)
	await page.locator(".just-toggle-card input").first().click();
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	expect((await moving()).join()).toContain("just-icon");
});
