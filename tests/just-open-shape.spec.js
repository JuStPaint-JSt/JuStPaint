// A new shape in the Just UI stays open to changes until a click elsewhere (D-072).
// (App globals, read inside page.evaluate().)
/* global current_history_node, main_canvas, main_ctx, redos, selected_colors, stroke_size, undos */
import { test, expect } from "./fixtures.js";
import { openJust, selectTool, waitForAutosave } from "./helpers.js";

const frame = (page) => page.locator(".open-shape");
const pick_shape = (page, name) => page.locator(`.just-shape[data-tooltip="${name}"]`).click();
const zoom_to = (page, zoom) => page.evaluate(async (zoom) => { (await import("/src/functions.js")).set_magnification(zoom); }, zoom);

/** Presses at the first point and goes to the others (picture pixels). */
async function drag(page, points, { release = true } = {}) {
	const at = (point) => page.evaluate(([x, y]) => {
		const { left, top, width } = main_canvas.getBoundingClientRect();
		const scale = width / main_canvas.width;
		return [left + (x + 0.5) * scale, top + (y + 0.5) * scale];
	}, point);
	const [first, ...others] = points;
	await page.mouse.move(...await at(first));
	await page.mouse.down();
	for (const point of others) {
		await page.mouse.move(...await at(point), { steps: 4 });
	}
	if (release) {
		await page.mouse.up();
	}
}

/** The box of what is not white, and the steps of the history. */
const picture = (page) => page.evaluate(() => {
	const { width, height } = main_canvas;
	const { data } = main_ctx.getImageData(0, 0, width, height);
	let box = null;
	for (let i = 0; i < data.length; i += 4) {
		if (Math.min(data[i], data[i + 1], data[i + 2]) < 200) {
			const x = i / 4 % width;
			const y = Math.floor(i / 4 / width);
			box ??= [x, y, x, y];
			box = [Math.min(box[0], x), box[1], Math.max(box[2], x), y];
		}
	}
	return { box, steps: undos.length };
});
/** Whether the state in the history is what the canvas shows. */
const history_is_right = (page) => page.evaluate(async () => {
	const { draw_snapshot } = await import("/src/picture-snapshots.js");
	const { make_canvas } = await import("/src/helpers.js");
	const copy = make_canvas(main_canvas.width, main_canvas.height);
	draw_snapshot(copy.ctx, current_history_node.picture);
	const [a, b] = [copy.ctx, main_ctx].map((ctx) => ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data);
	return a.every((value, i) => Math.abs(value - b[i]) <= 2);
});
const color_at = (page, x, y) => page.evaluate(([x, y]) => [...main_ctx.getImageData(x, y, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 51) * 51).join(), [x, y]);

const RED = "255,0,0";
const BLUE = "0,0,255";
const WHITE = "255,255,255";
/** @param {Record<string, string>} colors */
const set_colors = (page, colors) => page.evaluate(async (colors) => {
	Object.assign(selected_colors, colors);
	(await import("/src/helpers.js")).$G.trigger("option-changed");
}, colors);

test.beforeEach(async ({ page }) => {
	await openJust(page);
	await zoom_to(page, 1);
});

for (const zoom of [1, 0.5, 1.5]) {
	test(`a new rectangle can be moved and resized until a click elsewhere (${zoom * 100} %)`, async ({ page }) => {
		await zoom_to(page, zoom);
		await pick_shape(page, "Rectangle");
		await drag(page, [[100, 100], [200, 160]]);
		await expect(frame(page)).toHaveCount(1);
		expect(await picture(page)).toEqual({ box: [100, 100, 199, 159], steps: 1 });

		await drag(page, [[150, 130], [180, 150]]);
		expect(await picture(page)).toEqual({ box: [130, 120, 229, 179], steps: 1 });
		expect(await history_is_right(page)).toBe(true);

		// Its handles: the lower right corner, then the left side, past the right one.
		await drag(page, [[230, 180], [260, 220]]);
		expect(await picture(page)).toEqual({ box: [130, 120, 259, 219], steps: 1 });
		await drag(page, [[130, 170], [300, 170], [110, 170]]);
		expect(await picture(page)).toEqual({ box: [110, 120, 259, 219], steps: 1 });
		expect(await history_is_right(page)).toBe(true);

		// The next one starts outside; the click alone draws nothing.
		await drag(page, [[50, 50]]);
		await expect(frame(page)).toHaveCount(0);
		expect(await picture(page)).toEqual({ box: [110, 120, 259, 219], steps: 1 });
		await drag(page, [[150, 150], [170, 170]]);
		await expect(frame(page)).toHaveCount(1);
		expect(await picture(page)).toEqual({ box: [110, 120, 259, 219], steps: 2 });
	});
}

test("while it is dragged, only the shape moves: nothing stays behind and nothing under it is lost", async ({ page }) => {
	await page.evaluate(async () => {
		(await import("/src/functions.js")).undoable({ name: "Test" }, () => {
			main_ctx.fillStyle = "rgb(0, 0, 255)";
			main_ctx.fillRect(150, 100, 20, 60);
		});
	});
	await set_colors(page, { foreground: "#ff0000", background: "#ff0000" });
	await pick_shape(page, "Rectangle");
	await page.locator('.just-toolbar [data-tooltip="Fill"]').last().click();
	await page.getByText("Solid fill").click();
	await drag(page, [[100, 110], [200, 150]]);
	expect(await color_at(page, 160, 130)).toBe(RED);
	await drag(page, [[130, 130], [130, 230]], { release: false });
	expect(await color_at(page, 160, 130)).toBe(BLUE);
	expect(await color_at(page, 120, 130)).toBe(WHITE);
	const shown = await page.evaluate(() => new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			const layer = document.querySelector(".helper-layer canvas");
			const { left, top, width } = layer.getBoundingClientRect();
			const picture = main_canvas.getBoundingClientRect();
			const scale = layer.width / width;
			resolve([...layer.getContext("2d").getImageData((picture.left + 160 - left) * scale, (picture.top + 230 - top) * scale, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 51) * 51).join());
		}));
	}));
	expect(shown).toBe(RED);
	await page.mouse.up();
	expect(await color_at(page, 160, 130)).toBe(BLUE);
	expect(await color_at(page, 160, 230)).toBe(RED);
	expect(await history_is_right(page)).toBe(true);
});

test("it takes other colors, another outline, fill and size", async ({ page }) => {
	await set_colors(page, { foreground: "#000000", background: "#0000ff" });
	await pick_shape(page, "Rectangle");
	await drag(page, [[100, 100], [200, 160]]);
	expect(await color_at(page, 102, 102)).toBe("0,0,0");
	await set_colors(page, { foreground: "#ff0000" });
	expect(await color_at(page, 102, 102)).toBe(RED);
	expect(await color_at(page, 150, 130)).toBe(WHITE);

	await page.locator('.just-toolbar [data-tooltip="Fill"]').last().click();
	await page.getByText("Solid fill").click();
	expect(await color_at(page, 150, 130)).toBe(BLUE);
	expect(await color_at(page, 102, 102)).toBe(RED);
	expect(await color_at(page, 107, 107)).toBe(BLUE);

	const slider = page.locator(".just-side input").first();
	await slider.focus();
	const before = await page.evaluate(() => stroke_size);
	for (let i = 0; i < 5; i++) {
		await page.keyboard.press("ArrowUp");
	}
	expect(await page.evaluate(() => stroke_size)).toBe(before + 5);
	expect(await color_at(page, 107, 107)).toBe(RED);

	// The other color selected: the outline keeps its place.
	await page.locator('.just-toolbar [data-tooltip="Color 2"]').click();
	await set_colors(page, { background: "#00ff00" });
	expect(await color_at(page, 150, 130)).toBe("0,255,0");
	expect(await color_at(page, 107, 107)).toBe(RED);

	expect(await picture(page)).toEqual({ box: [100, 100, 199, 159], steps: 1 });
	expect(await history_is_right(page)).toBe(true);
	await expect(frame(page)).toHaveCount(1);
});

test("Escape, Delete and Ctrl+Z take it away; Ctrl+Y brings it back without its frame", async ({ page }) => {
	await pick_shape(page, "Oval");
	for (const key of ["Escape", "Delete", "Control+z"]) {
		await drag(page, [[100, 100], [200, 160]]);
		await drag(page, [[150, 130], [180, 150]]);
		await page.keyboard.press(key);
		await expect(frame(page), key).toHaveCount(0);
		expect(await picture(page), key).toEqual({ box: null, steps: 0 });
	}
	await page.keyboard.press("Control+y");
	expect(await picture(page)).toEqual({ box: [130, 120, 228, 178], steps: 1 });
	await expect(frame(page)).toHaveCount(0);
	// And in the middle of a drag:
	await drag(page, [[300, 100], [400, 160]]);
	await drag(page, [[350, 130], [380, 150]], { release: false });
	await page.keyboard.press("Control+z");
	await page.mouse.up();
	expect(await picture(page)).toEqual({ box: [130, 120, 228, 178], steps: 1 });
	expect(await history_is_right(page)).toBe(true);
	expect(await page.evaluate(() => redos.length)).toBe(1);
});

test("the arrow keys move it, Enter puts it down", async ({ page }) => {
	await pick_shape(page, "Rounded rectangle");
	await drag(page, [[100, 100], [200, 160]]);
	const { box } = await picture(page);
	for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowLeft"]) {
		await page.keyboard.press(key);
	}
	expect(await picture(page)).toEqual({ box: [box[0] + 1, box[1] + 1, box[2] + 1, box[3] + 1], steps: 1 });
	await page.keyboard.press("Enter");
	await expect(frame(page)).toHaveCount(0);
	expect(await picture(page)).toEqual({ box: [box[0] + 1, box[1] + 1, box[2] + 1, box[3] + 1], steps: 1 });
});

test("a line drawn from right to left keeps its direction, a horizontal one its height", async ({ page }) => {
	await pick_shape(page, "Line");
	await drag(page, [[200, 100], [100, 160]]);
	await drag(page, [[200, 160], [240, 200]]); // (the corner)
	expect(await color_at(page, 240, 100)).toBe("0,0,0");
	expect(await color_at(page, 100, 200)).toBe("0,0,0");
	expect(await color_at(page, 100, 100)).toBe(WHITE);
	await page.keyboard.press("Enter");
	await page.keyboard.press("Control+z");

	await drag(page, [[100, 100], [200, 100]]);
	const flat = (await picture(page)).box;
	await page.keyboard.press("ArrowDown");
	expect((await picture(page)).box).toEqual([flat[0], flat[1] + 1, flat[2], flat[3] + 1]);
});

test("every other command finds it on the picture, and closes its frame", async ({ page }) => {
	const canvas_handle = () => page.evaluate(() => [...document.querySelectorAll(".canvas-area > .handle")].every((handle) => handle.style.opacity === ""));
	for (const [name, act] of /** @type {[string, () => Promise<unknown>][]} */ ([
		["another tool", () => page.keyboard.press("p")],
		["another shape", () => pick_shape(page, "Oval")],
		["Select all", () => page.keyboard.press("Control+a")],
		["a Windows 98 theme", () => page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); })],
	])) {
		await pick_shape(page, "Rectangle");
		await drag(page, [[100, 100], [200, 160]]);
		await drag(page, [[150, 130], [180, 150]]);
		await act();
		await expect(frame(page), name).toHaveCount(0);
		if (name === "Select all") {
			await page.keyboard.press("Enter");
		}
		expect((await picture(page)).box, name).toEqual([130, 120, 229, 179]);
		expect(await canvas_handle(), name).toBe(true);
	}
});

test("the autosave has it, also after a move", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await drag(page, [[100, 100], [200, 160]]);
	await drag(page, [[150, 130], [180, 150]]);
	await waitForAutosave(page);
	await page.reload();
	await page.waitForFunction(() => document.querySelector(".just-toolbar"));
	await expect.poll(async () => (await picture(page)).box).toEqual([130, 120, 229, 179]);
	await expect(frame(page)).toHaveCount(0);
});

test("No outline with No fill hides it, the outline brings it back", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await drag(page, [[100, 100], [200, 160]]);
	await page.locator('.just-toolbar [data-tooltip="Outline"]').last().click();
	await page.getByText("No outline").click();
	expect((await picture(page)).box).toBe(null);
	await page.locator('.just-toolbar [data-tooltip="Outline"]').last().click();
	await page.getByText("Solid outline").click();
	expect((await picture(page)).box).toEqual([100, 100, 199, 159]);
});

test("the Windows 98 interface draws shapes as before", async ({ page }) => {
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await selectTool(page, "Rectangle");
	await drag(page, [[100, 100], [200, 160]]);
	await expect(frame(page)).toHaveCount(0);
	const { box, steps } = await picture(page);
	expect(box).toEqual([100, 100, 199, 159]);
	expect(steps).toBe(1);
});
