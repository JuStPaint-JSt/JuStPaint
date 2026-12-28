// The round handle turns a text box in the Just UI (D-087).
/* global current_history_node, magnification, main_canvas, main_ctx, selected_colors, text_tool_font, textbox, undos */
import { test, expect } from "./fixtures.js";
import { maxDifference, openJust } from "./helpers.js";

/** Client coordinates of a place on the picture. */
const at = async (page, [x, y]) => {
	const corner = await page.locator(".main-canvas").boundingBox();
	const scale = await page.evaluate(() => magnification);
	return [corner.x + (x + 0.5) * scale, corner.y + (y + 0.5) * scale];
};
async function drag(page, points, { release = true } = {}) {
	await page.mouse.move(...await at(page, points[0]));
	await page.mouse.down();
	for (const point of points.slice(1)) {
		await page.mouse.move(...await at(page, point), { steps: 4 });
	}
	if (release) {
		await page.mouse.up();
	}
}
/** Drags the round handle to a place on the picture. */
async function turn_to(page, point, options) {
	const { x, y, width, height } = await page.locator(".textbox .turning-handle").boundingBox();
	await page.mouse.move(x + width / 2, y + height / 2);
	await page.mouse.down();
	await page.mouse.move(...await at(page, point), { steps: 5 });
	if (options?.release !== false) {
		await page.mouse.up();
	}
}
/** The text is drawn, all of it. (Between two letters it is for a moment, too: only a picture that stays counts.) */
const loaded = (page) => page.evaluate(async () => {
	let seen = null;
	for (let still = 0; still < 6;) {
		await new Promise((done) => { requestAnimationFrame(done); });
		still = textbox?.image && !textbox.late_image && textbox.image === seen ? still + 1 : 0;
		seen = textbox?.image;
	}
});
const box = (page) => page.evaluate(() => {
	const { x, y, width, height, angle } = textbox;
	return { x, y, width, height, degrees: Math.round(angle * 180 / Math.PI * 10) / 10, corners: textbox.get_corners() };
});
/** The box of what is not white, in the picture or as the open box draws it. */
const ink = (page) => page.evaluate(async () => {
	const { make_canvas } = await import("/src/helpers.js");
	const copy = make_canvas(main_canvas);
	textbox?.draw_on(copy.ctx);
	const { width, height } = copy;
	const { data } = copy.ctx.getImageData(0, 0, width, height);
	const box = [Infinity, Infinity, -1, -1];
	for (let i = 0; i < data.length; i += 4) {
		if (data[i] < 200) {
			const [x, y] = [i / 4 % width, Math.floor(i / 4 / width)];
			[box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
		}
	}
	return box;
});
/** The history has the same as the picture. */
const history_is_right = (page) => page.evaluate(async () => {
	const { draw_snapshot } = await import("/src/picture-snapshots.js");
	const { make_canvas } = await import("/src/helpers.js");
	const copy = make_canvas(main_canvas.width, main_canvas.height);
	draw_snapshot(copy.ctx, current_history_node.picture);
	const [a, b] = [copy.ctx, main_ctx].map((ctx) => ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data);
	return a.every((value, i) => Math.abs(value - b[i]) <= 2);
});
/** How far two places are from each other. */
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** A box from 200, 150, 200 x 60, with black letters of 24 pt. */
async function open_text(page, text = "Hello", { scale = 1 } = {}) {
	await openJust(page);
	await page.evaluate(async (scale) => {
		const { get_tool_by_id, resize_canvas_and_save_dimensions, select_tool, set_magnification } = await import("/src/functions.js");
		resize_canvas_and_save_dimensions(600, 400);
		set_magnification(scale);
		text_tool_font.size = 24;
		const { ready } = document.fonts;
		await ready;
		select_tool(get_tool_by_id("TOOL_TEXT"));
	}, scale);
	await expect(page.locator(".just-text-bar")).toBeVisible();
	await page.waitForFunction(() => performance.getEntriesByName(new URL("/src/just/just-text-editor.js", location.href).href).length > 0);
	await drag(page, [[200, 150], [399, 209]]);
	await expect(page.locator(".textbox-editor")).toBeFocused();
	await page.keyboard.type(text);
	await loaded(page);
}

test("it turns around its middle; typing goes on, and the picture gets what was shown", async ({ page }) => {
	await open_text(page);
	const before = await box(page);
	const upright = await ink(page);
	await turn_to(page, [500, 180], { release: false }); // a quarter to the right
	// As in Paint: the frame and its handles stay while it turns.
	await expect(page.locator(".textbox .turning-handle")).toHaveCSS("opacity", "1");
	await page.mouse.up();
	const { degrees, x, y, width, height } = await box(page);
	expect(Math.abs(degrees - 90)).toBeLessThan(1);
	expect({ x, y, width, height }).toEqual({ x: before.x, y: before.y, width: before.width, height: before.height });
	const turned = await ink(page);
	expect(Math.abs((turned[2] - turned[0]) - (upright[3] - upright[1]))).toBeLessThanOrEqual(3);
	expect(Math.abs((turned[3] - turned[1]) - (upright[2] - upright[0]))).toBeLessThanOrEqual(3);

	await expect(page.locator(".textbox-editor")).toBeFocused();
	await page.keyboard.type(" you");
	await loaded(page);
	expect(await page.evaluate(() => textbox.editor.text)).toBe("Hello you");
	const typed = await ink(page);
	expect(typed[3]).toBeGreaterThan(turned[3] + 20); // (its end is lower now)
	// Ctrl+Z takes back letters, not the turning.
	await page.keyboard.press("Control+z");
	expect(Math.abs((await box(page)).degrees - 90)).toBeLessThan(1);
	await page.keyboard.press("Control+y");
	await loaded(page);
	const steps = await page.evaluate(() => undos.length);
	await drag(page, [[20, 20]]);
	await expect(page.locator(".textbox")).toHaveCount(0);
	expect(await ink(page)).toEqual(typed);
	expect(await history_is_right(page)).toBe(true);
	expect(await page.evaluate(() => undos.length)).toBe(steps + 2); // (the text as it was typed is a soft step)
	// The step before has the open box, turned as it was.
	await page.evaluate(async () => { (await import("/src/functions.js")).go_to_history_node(current_history_node.parent); });
	await loaded(page);
	expect(Math.abs((await box(page)).degrees - 90)).toBeLessThan(1);
	expect(await ink(page)).toEqual(typed);
});

test("Shift turns by 15 degrees; upright again it is as it was", async ({ page }) => {
	await open_text(page);
	const pixels = () => page.evaluate(() => [...textbox.canvas.ctx.getImageData(0, 0, textbox.canvas.width, textbox.canvas.height).data]);
	const before = await pixels();
	const place = await box(page);
	await page.keyboard.down("Shift");
	await turn_to(page, [340, 100]);
	expect((await box(page)).degrees).toBe(30);
	await turn_to(page, [302, 100]);
	await page.keyboard.up("Shift");
	expect(await box(page)).toEqual(place);
	await expect.poll(async () => maxDifference(await pixels(), before)).toBeLessThanOrEqual(2);
});

for (const scale of [1, 2]) {
	test(`turned, at ${scale * 100} %: a new line, moving and resizing`, async ({ page }) => {
		await open_text(page, "Hello", { scale });
		await turn_to(page, [380, 100]);
		const turned = await box(page);
		expect(Math.abs(turned.degrees - 45)).toBeLessThan(1.5);
		// The first line stays; the box grows in its own direction.
		await page.keyboard.type(" and a few more words to fill lines");
		await loaded(page);
		const grown = await box(page);
		expect(grown.height).toBeGreaterThan(turned.height + 30);
		expect(distance(grown.corners[0], turned.corners[0])).toBeLessThan(0.1);
		expect(distance(grown.corners[1], turned.corners[1])).toBeLessThan(0.1);
		// Its border moves it, by as much as the pointer goes.
		const middle_of_left = { x: (grown.corners[0].x + grown.corners[3].x) / 2, y: (grown.corners[0].y + grown.corners[3].y) / 2 };
		const on_border = { x: grown.corners[1].x * 0.25 + grown.corners[0].x * 0.75, y: grown.corners[1].y * 0.25 + grown.corners[0].y * 0.75 };
		const outside = [on_border.x + 3 * Math.sin(turned.degrees / 180 * Math.PI), on_border.y - 3 * Math.cos(turned.degrees / 180 * Math.PI)].map(Math.round);
		if (scale === 1) { // (at 200 % a part of the box is out of sight)
			await drag(page, [outside, [outside[0] - 40, outside[1] + 15]]);
			const moved = await box(page);
			expect([moved.x - grown.x, moved.y - grown.y]).toEqual([-40, 15]);
			await expect(page.locator(".textbox-editor")).toBeFocused();
			await drag(page, [[outside[0] - 40, outside[1] + 15], outside]);
			// The handle of its left side makes it wider; the right side stays.
			const from = [middle_of_left.x - 4, middle_of_left.y - 4].map(Math.round); // (inside is the text)
			await drag(page, [from, [from[0] - 40, from[1] - 45]]);
			const wider = await box(page);
			expect(Math.abs(wider.width - grown.width - 66)).toBeLessThan(3);
			expect(distance(wider.corners[1], grown.corners[1])).toBeLessThan(1);
			expect(distance(wider.corners[2], grown.corners[2])).toBeLessThan(1);
			expect(wider.degrees).toBe(grown.degrees);
		}
		await loaded(page);
		const shown = await ink(page);
		await page.evaluate(async () => { (await import("/src/functions.js")).deselect(); });
		expect(await ink(page)).toEqual(shown);
		expect(await history_is_right(page)).toBe(true);
	});
}

test("a click in the turned text puts the caret there", async ({ page }) => {
	await open_text(page, "iiiiiiiiiiiiiiiiiiii");
	await turn_to(page, [500, 180]);
	const [x, y] = await page.evaluate(() => {
		const text = document.createTreeWalker(document.querySelector(".textbox-editor"), NodeFilter.SHOW_TEXT).nextNode();
		const range = document.createRange();
		range.setStart(text, 9);
		range.setEnd(text, 11);
		const { left, top, width, height } = range.getBoundingClientRect();
		return [left + width / 2, top + height / 2];
	});
	await page.mouse.click(x, y);
	await page.keyboard.type("X");
	expect(await page.evaluate(() => textbox.editor.text)).toBe("iiiiiiiiiiXiiiiiiiiii");
});

test("letters that were still loading come turned too", async ({ page }) => {
	await open_text(page, "Hello");
	await turn_to(page, [500, 180]);
	await page.keyboard.type(" you");
	await loaded(page);
	const whole = await ink(page);
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Backspace");
	await loaded(page);
	await page.evaluate(async () => {
		const { deselect } = await import("/src/functions.js");
		document.querySelector(".textbox-editor").focus();
		document.execCommand("insertText", false, "you");
		if (!textbox.late_image) { throw new Error("nothing was loading"); }
		deselect();
	});
	await expect.poll(() => ink(page)).toEqual(whole);
	expect(await history_is_right(page)).toBe(true);
});

test("partly off the picture: only that part has a canvas; far off, none", async ({ page }) => {
	await open_text(page, "Hello Paint");
	await turn_to(page, [340, 100]);
	await loaded(page);
	const size = await page.evaluate(() => {
		const sizes = [];
		for (const [x, y] of [[-100, 150], [500, 350]]) {
			Object.assign(textbox, { x, y });
			textbox.draw_on(main_ctx);
			const area = textbox.get_area();
			sizes.push([textbox.canvas.width <= Math.min(area.x + area.width, 600) - Math.max(0, area.x), textbox.canvas.height <= Math.min(area.y + area.height, 400) - Math.max(0, area.y)]);
		}
		return sizes;
	});
	expect(size).toEqual([[true, true], [true, true]]);
	// (Off the picture nothing is drawn.)
	expect(await page.evaluate(() => {
		Object.assign(textbox, { x: -500, y: -300 });
		textbox.drawn_part = null;
		textbox.draw_on(main_ctx);
		return textbox.drawn_part;
	})).toBe(null);
});

test("put down while it turns, it stays as it was then; the Windows 98 look has no handle", async ({ page }) => {
	await open_text(page);
	await turn_to(page, [500, 180], { release: false });
	const shown = await ink(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).deselect(); });
	await page.mouse.move(...await at(page, [300, 50]));
	await page.mouse.up();
	await expect(page.locator(".textbox")).toHaveCount(0);
	expect(await ink(page)).toEqual(shown);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".just-toolbar")).toBeHidden();
	await drag(page, [[100, 100], [250, 160]]);
	await expect(page.locator(".textbox")).toHaveCount(1);
	await expect(page.locator(".turning-handle")).toHaveCount(0);
});

test("made smaller again and again, the side across from the handle stays", async ({ page }) => {
	await open_text(page, "");
	await turn_to(page, [380, 100]); // 45 degrees
	const { corners } = await box(page);
	for (let i = 0; i < 4; i++) {
		const now = (await box(page)).corners;
		const left = [(now[0].x + now[3].x) / 2 - 4, (now[0].y + now[3].y) / 2 - 4].map(Math.round);
		await drag(page, [left, [left[0] + 11, left[1] + 10]]);
	}
	const after = await box(page);
	expect(after.width).toBeLessThan(170);
	expect(distance(after.corners[1], corners[1])).toBeLessThan(0.2);
	expect(distance(after.corners[2], corners[2])).toBeLessThan(0.2);
});

test("by a right angle: sharp edges, and to and fro it does not wander off", async ({ page }) => {
	await open_text(page, "I");
	await page.evaluate(() => { textbox.turn_to(0.3); });
	await page.keyboard.type(" and a second line of it, or a third"); // (now it stands between pixels)
	await page.getByLabel("Background fill").check();
	await page.evaluate(() => { selected_colors.background = "rgb(0, 0, 255)"; $(window).trigger("option-changed"); });
	await loaded(page);
	const places = [];
	for (let i = 0; i < 6; i++) {
		const { half, x, y } = await page.evaluate((angle) => {
			textbox.turn_to(angle);
			textbox.draw_on(main_ctx); // (makes its canvas)
			const { width, height } = textbox.canvas;
			const { data } = textbox.canvas.ctx.getImageData(0, 0, width, height);
			return { half: data.filter((value, i) => i % 4 === 3 && value > 5 && value < 250).length, x: textbox.x, y: textbox.y };
		}, i % 2 ? 0 : Math.PI / 2);
		expect(half, `edges, ${i}`).toBe(0);
		places.push([x, y]);
	}
	expect(places.at(-1)).toEqual(places[1]);
	expect(places.at(-2)).toEqual(places[2]);
});

test("the view scrolls while it turns: the angle is the one to the pointer", async ({ page }) => {
	await open_text(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).resize_canvas_and_save_dimensions(600, 1500); });
	await turn_to(page, [500, 180], { release: false });
	await page.evaluate(() => { document.querySelector(".canvas-area").scrollTop = 60; });
	await page.waitForTimeout(100);
	const middle = await page.evaluate(() => [textbox.x + textbox.width / 2, textbox.y + textbox.height / 2]);
	await page.mouse.move(...await at(page, [middle[0], middle[1] + 150]));
	await page.mouse.up();
	expect(Math.abs(Math.abs((await box(page)).degrees) - 180)).toBeLessThan(1);
});

test("saving right after typing: the file has the last letters too", async ({ page }) => {
	await open_text(page, "Hello");
	const [saved_ink, shown_ink] = await page.evaluate(async () => {
		const { file_save } = await import("/src/functions.js");
		const { make_canvas } = await import("/src/helpers.js");
		const ink = (canvas) => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.filter((value, i) => i % 4 === 0 && value < 128).length;
		const blob = await new Promise((done) => {
			window.systemHooks.showSaveFileDialog = async ({ getBlob }) => { done(await getBlob("image/png")); };
			document.querySelector(".textbox-editor").focus();
			document.execCommand("insertText", false, " you and me");
			if (!textbox.late_image) { throw new Error("nothing was loading"); }
			file_save();
		});
		return [ink(make_canvas(await createImageBitmap(blob))), ink(main_canvas)];
	});
	expect(shown_ink).toBeGreaterThan(400);
	expect(Math.abs(saved_ink - shown_ink)).toBeLessThan(20);
});

test("the round handle pressed beside its middle: nothing jumps, also when it is turned already (as in Paint)", async ({ page }) => {
	await open_text(page);
	for (const start of [0, 2.5]) {
		await page.evaluate((angle) => { textbox.turn_to(angle); }, start);
		const { x, y, width, height } = await page.locator(".textbox .turning-handle").boundingBox();
		await page.mouse.move(x + width / 2 + 6, y + height / 2 + 6);
		await page.mouse.down();
		await page.mouse.move(x + width / 2 + 7, y + height / 2 + 6);
		await page.mouse.up();
		expect(Math.abs((await box(page)).degrees - start * 180 / Math.PI)).toBeLessThan(1.5);
	}
});
