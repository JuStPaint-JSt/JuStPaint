// The shapes of Windows 11 Paint that Windows 98 did not have, in the Just UI (D-077).
// (App globals, read inside page.evaluate().)
/* global main_canvas, main_ctx, selected_colors, selected_tool, stroke_size:writable, undos */
import { test, expect } from "./fixtures.js";
import { openApp, openJust, selectTool } from "./helpers.js";

/** Corners, in percent of the box, read from Windows 11 Paint's picture; the edges between them are straight. */
const CORNERS = {
	"Triangle": [[50, 0], [100, 100], [0, 100]],
	"Right triangle": [[0, 0], [100, 100], [0, 100]],
	"Diamond": [[50, 0], [100, 50], [50, 100], [0, 50]],
	"Pentagon": [[50, 0], [100, 38], [81, 100], [19, 100], [0, 38]],
	"Hexagon": [[50, 0], [100, 25], [100, 75], [50, 100], [0, 75], [0, 25]],
	"Right arrow": [[0, 25], [50, 25], [50, 0], [100, 50], [50, 100], [50, 75], [0, 75]],
	"Left arrow": [[100, 25], [50, 25], [50, 0], [0, 50], [50, 100], [50, 75], [100, 75]],
	"Up arrow": [[25, 100], [25, 50], [0, 50], [50, 0], [100, 50], [75, 50], [75, 100]],
	"Down arrow": [[25, 0], [25, 50], [0, 50], [50, 100], [100, 50], [75, 50], [75, 0]],
	"Four-point star": [[50, 0], [62, 38], [100, 50], [62, 62], [50, 100], [38, 62], [0, 50], [38, 38]],
	"Five-point star": [[50, 0], [62, 38], [100, 39], [70, 62], [81, 100], [50, 78], [19, 100], [30, 62], [0, 39], [38, 38]],
	"Six-point star": [[50, 0], [68, 25], [100, 25], [84, 50], [100, 75], [68, 75], [50, 100], [32, 75], [0, 75], [16, 50], [0, 25], [32, 25]],
	"Lightning": [[39, 0], [59, 28], [52, 32], [76, 55], [68, 59], [100, 100], [47, 69], [56, 64], [24, 45], [35, 39], [0, 19]],
};
/** Points of the curved outlines, read there too. */
const POINTS = {
	"Rounded rectangular callout": [[50, 0], [0, 50], [100, 50], [4.3, 5], [95.7, 5], [4.7, 83], [95.3, 83], [28, 100], [21.8, 94], [34.1, 94], [70, 88]],
	"Oval callout": [[50, 0], [0, 44], [100, 44], [18.5, 10], [81.5, 10], [9.6, 70], [90.4, 70], [50, 88], [22, 100], [21.2, 90], [30, 94.2]],
	"Cloud callout": [[25, 8.1], [44, 2.9], [61, 0], [78, 0], [97.1, 20], [100, 40], [87, 60], [78, 74.2], [52, 86], [3.3, 60], [0, 40], [27.4, 86], [21, 91.9], [11.1, 93.5], [18.2, 93.5], [7.2, 97.5], [13, 97.5]],
	"Heart": [[50, 26], [25, 0], [75, 0], [5, 10], [95, 10], [4.1, 50], [95.9, 50], [14.8, 70], [85.2, 70], [28.3, 85], [71.7, 85], [50, 100]],
};
/** Inside every shape. */
const INSIDE = { "Right triangle": [25, 75], "Lightning": [30, 30], "Heart": [50, 60] };

const pick_shape = (page, name) => page.locator(`.just-shape[data-tooltip="${name}"]`).click();
const shape_option = async (page, list, choice) => {
	await page.locator(`.just-toolbar [data-tooltip="${list}"]`).last().click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: choice }).click();
};
const set_size = (page, size) => page.evaluate((size) => { stroke_size = size; }, size);
/** @param {number[]} from @param {number[]} to picture pixels */
async function drag(page, from, to, { button = "left", release = true } = {}) {
	const at = (point) => page.evaluate(([x, y]) => {
		const { left, top, width } = main_canvas.getBoundingClientRect();
		const scale = width / main_canvas.width;
		return [left + (x + 0.5) * scale, top + (y + 0.5) * scale];
	}, point);
	await page.mouse.move(...await at(from));
	await page.mouse.down({ button });
	await page.mouse.move(...await at(to), { steps: 3 });
	if (release) {
		await page.mouse.up({ button });
	}
}

/** Remembers the picture as it is, for `look`. */
const remember = (page) => page.evaluate(() => { window.before = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data; });
/**
 * What changed since: its box, and how many pixels are of no color in `colors`.
 * (Brave's noise: a value read from a canvas may be off by a step or two.)
 */
const look = (page, colors = []) => page.evaluate((colors) => {
	const { width, height } = main_canvas;
	const { data } = main_ctx.getImageData(0, 0, width, height);
	let box = null;
	let others = 0;
	for (let i = 0; i < data.length; i += 4) {
		if ([0, 1, 2, 3].some((k) => Math.abs(data[i + k] - window.before[i + k]) > 3)) {
			const x = i / 4 % width;
			const y = Math.floor(i / 4 / width);
			box = box ? [Math.min(box[0], x), box[1], Math.max(box[2], x), y] : [x, y, x, y];
			others += Number(!colors.some((color) => color.every((value, k) => Math.abs(data[i + k] - value) <= 3)));
		}
	}
	return { box, others };
}, colors);
/** The points (picture pixels) that have no pixel of the color within one pixel of them. */
const not_of_color = (page, points, color) => page.evaluate(([points, color]) => points.filter(([x, y]) => {
	const { data } = main_ctx.getImageData(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
	return !Array.from({ length: 9 }, (_, i) => i * 4).some((i) => color.every((value, k) => Math.abs(data[i + k] - value) <= 3));
}), [points, color]);

const BLACK = [0, 0, 0];
const RED = [255, 0, 0];
const BLUE = [0, 0, 255];

/** A flat box, and where a point in percent of it lies. */
const FROM = [100, 60];
const TO = [300, 210];
const place = ([x, y]) => [100 + x / 100 * 200, 60 + y / 100 * 150];
/** The pixels of a shape: the middle of its outline (`size` px, 0: none) lies on the box, as in Windows 11 Paint. */
const pixels_of = (size, [x, y] = FROM, [x2, y2] = TO) => {
	const half = Math.floor(size / 2);
	return [Math.max(0, x - half), Math.max(0, y - half), x2 - half + size - 1, y2 - half + size - 1];
};

for (const name of [...Object.keys(CORNERS), ...Object.keys(POINTS)]) {
	test(`${name}: as Windows 11 Paint draws it`, async ({ page }) => {
		await openJust(page);
		await page.evaluate(async () => {
			const { set_magnification, undoable } = await import("/src/functions.js");
			set_magnification(1);
			undoable({ name: "Something under it" }, () => {
				main_ctx.fillStyle = "#00ff00";
				main_ctx.fillRect(150, 0, 20, 400);
			});
			Object.assign(selected_colors, { foreground: "#ff0000", background: "#0000ff" });
		});
		await remember(page);
		await pick_shape(page, name);

		// The outline alone, 1 px: full pixels, around the whole box, where Paint has them.
		await set_size(page, 1);
		await drag(page, FROM, TO);
		expect(await look(page, [RED])).toEqual({ box: pixels_of(1), others: 0 });
		const corners = CORNERS[name] ?? [];
		const middles = corners.map(([x, y], i) => {
			const [x2, y2] = corners[(i + 1) % corners.length];
			return [(x + x2) / 2, (y + y2) / 2];
		});
		const points = [...corners, ...middles, ...POINTS[name] ?? []].map(place);
		expect(await not_of_color(page, points, RED)).toEqual([]);
		await page.keyboard.press("Escape");
		expect(await look(page)).toEqual({ box: null, others: 0 });

		// The right button swaps the colors, with 8 px and a fill.
		await set_size(page, 8);
		await shape_option(page, "Fill", "Solid fill");
		const inside = [place(INSIDE[name] ?? [50, 50])];
		for (const [button, outline, fill] of /** @type {const} */ ([["left", RED, BLUE], ["right", BLUE, RED]])) {
			await drag(page, FROM, TO, { button });
			// (A tip touches the box in the middle of a single pixel: Paint leaves that one out, too.)
			const { box, others } = await look(page, [RED, BLUE]);
			expect(others, button).toBe(0);
			expect(Math.max(...pixels_of(8).map((at, i) => Math.abs(at - box[i]))), `${button}: ${box}`).toBeLessThanOrEqual(1);
			expect(await not_of_color(page, inside, fill), button).toEqual([]);
			expect(await not_of_color(page, points, outline), button).toEqual([]);
			await page.keyboard.press("Control+z");
			expect(await look(page), button).toEqual({ box: null, others: 0 });
		}

		// Without an outline the fill has the whole box, and the other color. (A sharp tip is
		// thinner than a pixel at its end.)
		await shape_option(page, "Outline", "No outline");
		await drag(page, FROM, TO);
		const { box, others } = await look(page, [BLUE]);
		expect(others).toBe(0);
		box.forEach((side, i) => {
			const short_by = i < 2 ? side - pixels_of(0)[i] : pixels_of(0)[i] - side;
			expect(short_by, `side ${i}`).toBeGreaterThanOrEqual(0);
			expect(short_by, `side ${i}`).toBeLessThanOrEqual(3);
		});
		expect(await page.evaluate(() => undos.length)).toBe(2);
	});
}

test("the Rounded rectangle: corners of 1/6 of the box, flat ones in a flat box; the Win98 one keeps its 8 px", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(1); });
	await remember(page);
	await pick_shape(page, "Rounded rectangle");
	await set_size(page, 1);
	// From where to where the first rows go, from the left end of the box: read in Windows 11 Paint.
	const first_rows = (width) => page.evaluate((width) => [0, 1, 2, 4, 6, 9].map((row) => {
		const { data } = main_ctx.getImageData(100, 60 + row, width + 1, 1);
		const dark = Array.from({ length: width + 1 }, (_, x) => x).filter((x) => data[x * 4] < 128);
		return [dark[0], dark[dark.length - 1]];
	}), width);
	for (const [to, expected] of [
		[[200, 160], [[13, 86], [10, 89], [8, 91], [5, 93], [4, 95], [2, 97]]],
		[[400, 140], [[36, 260], [26, 270], [20, 276], [12, 284], [7, 290], [2, 295]]],
	]) {
		await drag(page, FROM, to);
		const rows = await first_rows(to[0] - 100);
		rows.forEach((ends, i) => { ends.forEach((x, end) => { expect(Math.abs(x - expected[i][end]), `${to}, row ${i}: ${rows}`).toBeLessThanOrEqual(i ? 1 : 3); }); });
		await page.keyboard.press("Escape");
	}
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await selectTool(page, "Rounded Rectangle");
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(1); });
	await set_size(page, 1);
	await drag(page, [20, 20], [120, 120]);
	expect(await page.evaluate(() => [20, 27, 31].map((x) => main_ctx.getImageData(x, 20, 1, 1).data[0] < 128))).toEqual([false, true, true]);
});

test("a shape is upright whichever corner the drag starts from; Shift makes its box a square", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(1); });
	await remember(page);
	await pick_shape(page, "Up arrow");
	const tip = [[200, 60]];
	for (const [from, to] of [[[100, 60], [300, 210]], [[300, 210], [100, 60]], [[300, 60], [100, 210]]]) {
		await drag(page, from, to);
		expect((await look(page)).box).toEqual(pixels_of(5));
		expect(await not_of_color(page, tip, BLACK)).toEqual([]);
		await page.keyboard.press("Escape");
	}
	await page.keyboard.down("Shift");
	await drag(page, FROM, TO);
	await page.keyboard.up("Shift");
	expect((await look(page)).box).toEqual(pixels_of(5, FROM, [250, 210]));
});

test("a new shape stays open: it moves, takes another size and outline, and its history step stays one", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(1); });
	await remember(page);
	await pick_shape(page, "Heart");
	await drag(page, FROM, TO);
	await expect(page.locator(".open-shape")).toHaveCount(1);
	await drag(page, [200, 150], [220, 160]);
	expect((await look(page)).box).toEqual(pixels_of(5, [120, 70], [320, 220]));
	await drag(page, [320, 220], [270, 170]);
	expect((await look(page)).box).toEqual(pixels_of(5, [120, 70], [270, 170]));
	await page.keyboard.press("Control+NumpadAdd");
	expect(await page.evaluate(() => stroke_size)).toBe(8);
	const { box, others } = await look(page, [BLACK]);
	expect(others).toBe(0);
	expect(Math.max(...pixels_of(8, [120, 70], [270, 170]).map((at, i) => Math.abs(at - box[i])))).toBeLessThanOrEqual(1);
	expect(await page.evaluate(() => undos.length)).toBe(1);
	// Thicker than the shape is high: all outline.
	await set_size(page, 248);
	await page.keyboard.press("ArrowRight");
	expect((await look(page, [BLACK]))).toEqual({ box: pixels_of(248, [121, 70], [271, 170]), others: 0 });
	await page.keyboard.press("Delete");
	expect((await look(page)).box).toBe(null);
	await expect(page.locator(".open-shape")).toHaveCount(0);
});

test("below 100 % the preview shows the shape while it is drawn", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(0.5); });
	await pick_shape(page, "Diamond");
	await drag(page, FROM, TO, { release: false });
	const shown = () => page.evaluate(() => new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			const preview = document.querySelector(".just-canvas-preview");
			const from = preview.getBoundingClientRect();
			const picture = main_canvas.getBoundingClientRect();
			const at = (x, y) => preview.getContext("2d").getImageData(Math.round(picture.left - from.left + x / 2), Math.round(picture.top - from.top + y / 2), 1, 1).data[0] < 128;
			resolve([at(102, 135), at(296, 135), at(200, 135), at(110, 70)]);
		}));
	}));
	expect(await shown()).toEqual([true, true, false, false]);
	await page.mouse.up();
	expect(await shown()).toEqual([true, true, false, false]);
});

test("the toolbar has Windows 11 Paint's 23 shapes, and none of them is a dummy", async ({ page }) => {
	await openJust(page);
	const shapes = page.locator(".just-shape");
	expect(await shapes.evaluateAll((buttons) => buttons.map((button) => button.dataset.tooltip))).toEqual([
		"Line", "Curve", "Oval", "Rectangle", "Rounded rectangle", "Polygon", "Triangle", "Right triangle", "Diamond", "Pentagon",
		"Hexagon", "Right arrow", "Left arrow", "Up arrow", "Down arrow", "Four-point star", "Five-point star", "Six-point star",
		"Rounded rectangular callout", "Oval callout", "Cloud callout", "Heart", "Lightning",
	]);
	await expect(page.locator(".just-shapes-grid .just-dummy")).toHaveCount(0);
	for (let i = 0; i < 23; i++) {
		await shapes.nth(i).click();
		await expect(page.locator('.just-shape[aria-pressed="true"]')).toHaveCount(1);
		await expect(shapes.nth(i)).toHaveAttribute("aria-pressed", "true");
		await expect(page.locator('.just-toolbar [data-tooltip="Fill"]').last()).toBeEnabled({ enabled: i > 1 });
		await expect(page.locator('.just-toolbar [data-tooltip="Size"]')).toBeEnabled();
	}
});

test("the Windows 98 Tool Box has its 16 tools, no more; a shape it does not know becomes a Rectangle", async ({ page }) => {
	const TOOLS = [
		"Free-Form Select", "Select", "Eraser/Color Eraser", "Fill With Color", "Pick Color", "Magnifier", "Pencil", "Brush",
		"Airbrush", "Text", "Line", "Curve", "Rectangle", "Polygon", "Ellipse", "Rounded Rectangle",
	];
	const tool_box = () => page.locator(".tool").evaluateAll((buttons) => buttons.map((button) => button.title));
	const to_theme = (theme) => page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
	await openApp(page);
	expect(await tool_box()).toEqual(TOOLS);

	await to_theme("just-light.css");
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await pick_shape(page, "Heart");
	await to_theme("classic.css");
	await expect(page.locator(".tool.selected")).toHaveAttribute("title", "Rectangle");
	expect(await tool_box()).toEqual(TOOLS);

	// The tool that comes back after a click with the Magnifier.
	await to_theme("just-light.css");
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await pick_shape(page, "Heart");
	await page.locator('.just-toolbar [aria-label="Color picker"]').click();
	await to_theme("classic.css");
	await expect(page.locator(".tool.selected")).toHaveAttribute("title", "Pick Color");
	await page.locator(".main-canvas").click();
	await expect(page.locator(".tool.selected")).toHaveAttribute("title", "Rectangle");
	await selectTool(page, "Pencil");
	expect(await page.evaluate(() => selected_tool.id)).toBe("TOOL_PENCIL");
});
