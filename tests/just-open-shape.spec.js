// A new shape in the Just UI stays open to changes until a click elsewhere (D-072).
// (App globals, read inside page.evaluate().)
/* global current_history_node, main_canvas, main_ctx, redos, selected_colors, selected_tool, stroke_size:writable, undos */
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
		expect(await picture(page)).toEqual({ box: [98, 98, 202, 162], steps: 1 });

		await drag(page, [[150, 130], [180, 150]]);
		expect(await picture(page)).toEqual({ box: [128, 118, 232, 182], steps: 1 });
		expect(await history_is_right(page)).toBe(true);

		// Its handles: the lower right corner, then the left side, past the right one.
		await drag(page, [[230, 180], [260, 220]]);
		expect(await picture(page)).toEqual({ box: [128, 118, 262, 222], steps: 1 });
		await drag(page, [[130, 170], [300, 170], [110, 170]]);
		expect(await picture(page)).toEqual({ box: [108, 118, 262, 222], steps: 1 });
		expect(await history_is_right(page)).toBe(true);

		// The next one starts outside; the click alone draws nothing.
		await drag(page, [[50, 50]]);
		await expect(frame(page)).toHaveCount(0);
		expect(await picture(page)).toEqual({ box: [108, 118, 262, 222], steps: 1 });
		await drag(page, [[150, 150], [170, 170]]);
		await expect(frame(page)).toHaveCount(1);
		expect(await picture(page)).toEqual({ box: [108, 118, 262, 222], steps: 2 });
	});
}

/** Its size on the screen, in picture pixels (at 100 %). */
const frame_box = (page) => page.evaluate(() => {
	const box = document.querySelector(".open-shape").getBoundingClientRect();
	const picture = main_canvas.getBoundingClientRect();
	return [box.x - picture.x, box.y - picture.y, box.width, box.height].map(Math.round);
});

test("a curve has a frame around it once it is finished, and can be moved and resized", async ({ page }) => {
	await pick_shape(page, "Curve");
	await drag(page, [[100, 200], [300, 200]]);
	await drag(page, [[150, 150], [150, 100]]);
	await expect(frame(page)).toHaveCount(0); // (it can bend once more)
	await drag(page, [[250, 150], [250, 100]]);
	await expect(frame(page)).toHaveCount(1);
	// (Around the points that bend it too, as in Windows 11 Paint.)
	expect(await frame_box(page)).toEqual([100, 100, 200, 100]);
	const drawn = await picture(page);
	expect(drawn.steps).toBe(1);
	await drag(page, [[200, 160], [220, 200]]);
	const moved = await picture(page);
	expect(moved).toEqual({ box: drawn.box.map((value, i) => value + (i % 2 ? 40 : 20)), steps: 1 });
	expect(await history_is_right(page)).toBe(true);
	await drag(page, [[320, 240], [420, 340]]); // (the lower right corner)
	expect(await frame_box(page)).toEqual([120, 140, 300, 200]);
	const { box } = await picture(page);
	expect(box[2] - box[0]).toBeGreaterThan(moved.box[2] - moved.box[0] + 90);
	expect(await history_is_right(page)).toBe(true);
	await page.keyboard.press("Escape");
	await expect(frame(page)).toHaveCount(0);
	expect(await picture(page)).toEqual({ box: null, steps: 0 });
	// The next one starts anew.
	await drag(page, [[50, 50], [80, 50]]);
	await expect(frame(page)).toHaveCount(0);
	await page.keyboard.press("Escape");
});

test("a curve bent once goes three quarters of the way to the pointer, as in Windows 11 Paint", async ({ page }) => {
	await pick_shape(page, "Curve");
	await drag(page, [[100, 200], [300, 200]]);
	await drag(page, [[200, 150], [200, 100]], { release: false });
	const top = await page.evaluate(() => new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			const { preview_canvas } = selected_tool;
			const { data } = preview_canvas.ctx.getImageData(200, 0, 1, 300);
			resolve(data.findIndex((value, i) => i % 4 === 3 && value > 128) >> 2);
		}));
	}));
	expect(Math.abs(top + 2 - 125)).toBeLessThanOrEqual(1); // (5 px thick)
	await page.mouse.up();
});

/** The round handle over the frame, at 100 %. */
const turning_handle = async (page) => {
	const box = await page.locator(".turning-handle").boundingBox();
	return [box.x + box.width / 2, box.y + box.height / 2];
};
/** Turns the open shape: drags the round handle to a place on the picture (at 100 %). */
const turn_to = async (page, [x, y]) => {
	const picture = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(...await turning_handle(page));
	await page.mouse.down();
	await page.mouse.move(picture.x + x, picture.y + y, { steps: 5 });
	await page.mouse.up();
};

test("the round handle turns a shape; it is drawn anew, and its handles turn with it", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await drag(page, [[100, 120], [200, 180]]);
	await turn_to(page, [250, 150]); // a quarter to the right
	expect(await picture(page)).toEqual({ box: [118, 98, 182, 202], steps: 1 });
	expect(await history_is_right(page)).toBe(true);
	// Its right side is at the bottom now: the picture gets longer there, and the top stays.
	await drag(page, [[150, 200], [150, 240]]);
	const { box } = await picture(page);
	expect(box[1]).toBe(98);
	expect(Math.abs(box[3] - 242)).toBeLessThanOrEqual(1);
	expect([box[0], box[2]]).toEqual([118, 182]);
	// Moved, by the pointer and the keys.
	await drag(page, [[150, 170], [180, 170]]);
	await page.keyboard.press("ArrowLeft");
	expect((await picture(page)).box).toEqual([box[0] + 29, box[1], box[2] + 29, box[3]]);
	expect(await history_is_right(page)).toBe(true);
	await page.keyboard.press("Escape");
	expect(await picture(page)).toEqual({ box: null, steps: 0 });
});

for (const name of ["Rectangle", "Oval", "Rounded rectangle", "Triangle", "Heart", "Cloud callout", "Polygon", "Curve"]) {
	test(`turned by 45 degrees: ${name}, no half covered pixels, nothing left behind`, async ({ page }) => {
		await pick_shape(page, name);
		if (name === "Polygon" || name === "Curve") {
			await drag(page, [[100, 120], [200, 120]]);
			await drag(page, [[200, 180]]);
			await drag(page, name === "Curve" ? [[100, 180]] : [[101, 121]]);
		} else {
			await drag(page, [[100, 120], [200, 180]]);
		}
		await expect(frame(page)).toHaveCount(1);
		await page.keyboard.down("Shift"); // (by 15 degrees)
		await turn_to(page, [250, 53]);
		await page.keyboard.up("Shift");
		expect(await page.evaluate(() => document.querySelector(".open-shape").style.rotate)).toMatch(/^0\.785/);
		const { box, steps } = await picture(page);
		expect(steps).toBe(1);
		// (The box of 100 x 60, turned: 113 px on each side, less for what does not reach its corners.)
		for (const size of [box[2] - box[0], box[3] - box[1]]) {
			expect(size).toBeGreaterThan(60);
			expect(size).toBeLessThanOrEqual(121);
		}
		expect(await history_is_right(page)).toBe(true);
		const grays = await page.evaluate(() => {
			const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
			return data.filter((value) => value > 30 && value < 225).length;
		});
		expect(grays).toBe(0);
		// Undo leaves nothing of it.
		await page.keyboard.press("Control+z");
		expect(await picture(page)).toEqual({ box: null, steps: 0 });
	});
}

for (const finish of ["at its start", "a double click"]) {
	test(`a polygon stays open to changes once it is finished: ${finish}`, async ({ page }) => {
		await set_colors(page, { foreground: "#0000ff", background: "#ff0000" });
		await pick_shape(page, "Polygon");
		await page.locator('.just-toolbar [data-tooltip="Fill"]').last().click();
		await page.getByText("Solid fill").click();
		await drag(page, [[100, 100], [200, 100]]);
		if (finish === "at its start") {
			await drag(page, [[200, 180]]);
			await drag(page, [[102, 102]]);
		} else {
			await drag(page, [[200, 180]]);
			await drag(page, [[200, 180]]);
		}
		await expect(frame(page)).toHaveCount(1);
		expect(await color_at(page, 180, 130)).toBe(RED);
		expect(await color_at(page, 150, 100)).toBe(BLUE);
		await drag(page, [[180, 130], [280, 180]]);
		expect(await color_at(page, 180, 130)).toBe(WHITE);
		expect(await color_at(page, 280, 180)).toBe(RED);
		// Other colors, and the same step of the history.
		await set_colors(page, { background: "#ffffff" });
		expect(await color_at(page, 280, 180)).toBe(WHITE);
		expect((await picture(page)).steps).toBe(1);
		expect(await history_is_right(page)).toBe(true);
		await drag(page, [[50, 300]]);
		await expect(frame(page)).toHaveCount(0);
		await page.keyboard.press("Escape");
		expect((await picture(page)).steps).toBe(1);
	});
}

test("a click that puts down a curve does not begin the next one", async ({ page }) => {
	await pick_shape(page, "Curve");
	await drag(page, [[100, 200], [300, 200]]);
	await drag(page, [[150, 100]]);
	await drag(page, [[250, 100]]);
	await expect(frame(page)).toHaveCount(1);
	await drag(page, [[50, 50]]);
	await expect(frame(page)).toHaveCount(0);
	expect(await page.evaluate(() => selected_tool.points)).toEqual([]);
	await drag(page, [[60, 260], [200, 300]], { release: false });
	expect(await page.evaluate(() => selected_tool.points)).toEqual([{ x: 60, y: 260 }, { x: 200, y: 300 }]);
	await page.mouse.up();
	await page.keyboard.press("Escape");
});

const set_style = (page, style) => page.evaluate(async (style) => {
	const { get_tool_by_id } = await import("/src/functions.js");
	if (style.size) { stroke_size = style.size; }
	Object.assign(get_tool_by_id("TOOL_RECTANGLE").$options, style.options);
	(await import("/src/helpers.js")).$G.trigger("option-changed");
}, style);
/** How many pixels of a part of the picture are dark. */
const dark_in = (page, part) => page.evaluate((part) => {
	const { data } = main_ctx.getImageData(...part);
	return data.filter((value, i) => i % 4 === 0 && value < 128).length;
}, part);

test("a triangle dragged to the upper left stays upright when it is turned", async ({ page }) => {
	await set_colors(page, { background: "#000000" });
	await pick_shape(page, "Triangle");
	await set_style(page, { options: { stroke: false, fill: true } });
	await drag(page, [[300, 220], [180, 100]]);
	expect(await dark_in(page, [180, 100, 121, 30])).toBeLessThan(await dark_in(page, [180, 190, 121, 30]) / 3);
	await page.keyboard.down("Shift");
	await turn_to(page, [262, 60]); // (30 degrees)
	await turn_to(page, [240, 40]); // (and back)
	await turn_to(page, [255, 60]); // (15)
	await page.keyboard.up("Shift");
	expect(await dark_in(page, [170, 90, 141, 40])).toBeLessThan(await dark_in(page, [170, 180, 141, 60]) / 2);
});

test("a small rectangle with a thick outline has no hole when it is turned", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await set_style(page, { size: 50, options: { stroke: true, fill: false } });
	await drag(page, [[200, 180], [230, 210]]);
	await page.keyboard.down("Shift");
	await turn_to(page, [260, 130]);
	await page.keyboard.up("Shift");
	expect(await dark_in(page, [205, 185, 20, 20])).toBe(400);
});

test("resized while turned, then upright again: sharp", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await drag(page, [[150, 150], [281, 231]]);
	await page.keyboard.down("Shift");
	await turn_to(page, [270, 95]); // (30 degrees)
	await page.keyboard.up("Shift");
	const handle = await page.locator(".open-shape .handle").nth(7).boundingBox();
	const canvas = await page.locator(".main-canvas").boundingBox();
	const [x, y] = [handle.x + 2.5 - canvas.x, handle.y + 2.5 - canvas.y];
	await drag(page, [[x, y], [x + 31, y + 17]].map((point) => point.map(Math.round)));
	await page.keyboard.down("Shift");
	const middle = await page.evaluate(() => {
		const [shape, picture] = [document.querySelector(".open-shape"), main_canvas].map((element) => element.getBoundingClientRect());
		return shape.x + shape.width / 2 - picture.x;
	});
	await turn_to(page, [middle, 20]);
	await page.keyboard.up("Shift");
	expect(await page.evaluate(() => document.querySelector(".open-shape").style.rotate)).toMatch(/^$|^0rad$/);
	expect(await page.evaluate(() => {
		const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
		return data.filter((value) => value > 30 && value < 225).length;
	})).toBe(0);
});

test("a polygon that another tool finishes is on the picture for good", async ({ page }) => {
	await pick_shape(page, "Polygon");
	await drag(page, [[100, 100], [200, 100]]);
	await drag(page, [[200, 180]]);
	await page.keyboard.press("p");
	await expect(frame(page)).toHaveCount(0);
	expect((await picture(page)).steps).toBe(1);
});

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
	expect(await color_at(page, 104, 104)).toBe(BLUE);

	const slider = page.locator(".just-side input").first();
	await slider.focus();
	const before = await page.evaluate(() => stroke_size);
	for (let i = 0; i < 5; i++) {
		await page.keyboard.press("ArrowUp");
	}
	expect(await page.evaluate(() => stroke_size)).toBe(before + 5);
	expect(await color_at(page, 104, 104)).toBe(RED);

	// The outline has the selected color, the fill the other one (Windows 11 Paint, seen in the VM on 2026-12-28).
	await page.locator('.just-toolbar [data-tooltip="Color 2"]').click();
	expect([await color_at(page, 104, 104), await color_at(page, 150, 130)]).toEqual([BLUE, RED]);
	await set_colors(page, { background: "#00ff00" });
	expect([await color_at(page, 104, 104), await color_at(page, 150, 130)]).toEqual(["0,255,0", RED]);
	await page.locator('.just-toolbar [data-tooltip="Color 1"]').click();
	expect([await color_at(page, 104, 104), await color_at(page, 150, 130)]).toEqual([RED, "0,255,0"]);

	expect(await picture(page)).toEqual({ box: [95, 95, 204, 164], steps: 1 });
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
	expect(await picture(page)).toEqual({ box: [128, 118, 232, 182], steps: 1 });
	await expect(frame(page)).toHaveCount(0);
	// And in the middle of a drag:
	await drag(page, [[300, 100], [400, 160]]);
	await drag(page, [[350, 130], [380, 150]], { release: false });
	await page.keyboard.press("Control+z");
	await page.mouse.up();
	expect(await picture(page)).toEqual({ box: [128, 118, 232, 182], steps: 1 });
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

for (const zoom of [1, 0.5, 1.5]) {
	test(`a line has a handle at each end and no frame; it moves by the line itself (${zoom * 100} %)`, async ({ page }) => {
		await zoom_to(page, zoom);
		await pick_shape(page, "Line");
		await drag(page, [[200, 100], [100, 160]]);
		await expect(page.locator(".open-line .open-line-end")).toHaveCount(2);
		await expect(page.locator(".open-shape .grab-region")).toHaveCount(0);
		expect(await color_at(page, 200, 100)).toBe("0,0,0");
		// Its start, to the other side of its end.
		await drag(page, [[200, 100], [60, 200]]);
		expect(await color_at(page, 200, 100)).toBe(WHITE);
		expect(await color_at(page, 60, 200)).toBe("0,0,0");
		expect(await color_at(page, 100, 160)).toBe("0,0,0");
		expect(await color_at(page, 80, 180)).toBe("0,0,0");
		// Then its end.
		await drag(page, [[100, 160], [260, 200]]);
		expect((await picture(page)).box).toEqual([58, 198, 262, 202]); // (5 px, flat)
		await drag(page, [[160, 200], [170, 230]]);
		expect(await picture(page)).toEqual({ box: [68, 228, 272, 232], steps: 1 });
		expect(await history_is_right(page)).toBe(true);
		await page.keyboard.press("ArrowDown");
		expect((await picture(page)).box).toEqual([68, 229, 272, 233]);
		await page.keyboard.press("Control+z");
		expect(await picture(page)).toEqual({ box: null, steps: 0 });

		// Beside it, but in its box: the next line begins.
		await drag(page, [[100, 100], [300, 250]]);
		await drag(page, [[270, 120], [290, 120]]);
		expect(await picture(page)).toEqual({ box: expect.any(Array), steps: 2 });
		expect(await color_at(page, 280, 120)).toBe("0,0,0");
		expect(await color_at(page, 200, 175)).toBe("0,0,0");
	});
}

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
		expect((await picture(page)).box, name).toEqual([128, 118, 232, 182]);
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
	await expect.poll(async () => (await picture(page)).box).toEqual([128, 118, 232, 182]);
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
	expect((await picture(page)).box).toEqual([98, 98, 202, 162]);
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

test("Ctrl+Z while a shape is still being drawn: the shape is gone, no frame stays, the step before is kept", async ({ page }) => {
	await page.evaluate(async () => {
		const { undoable } = await import("/src/functions.js");
		undoable({ name: "Before" }, () => { main_ctx.fillRect(10, 10, 5, 5); });
	});
	for (const name of ["Rectangle", "Heart", "Line"]) {
		await pick_shape(page, name);
		await drag(page, [[100, 100], [200, 160]], { release: false });
		await page.keyboard.press("Control+z");
		await page.mouse.up();
		await expect(frame(page), name).toHaveCount(0);
		expect(await picture(page), name).toEqual({ box: [10, 10, 14, 14], steps: 1 });
	}
});

test("Image Properties puts an open shape down before the picture gets another size", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await drag(page, [[100, 100], [200, 160]]);
	const width = await page.evaluate(() => main_canvas.width);
	await page.keyboard.press("Control+e");
	await page.locator("dialog.just-image-properties input[type=text], dialog.just-image-properties input[type=number]").first().fill("300");
	await page.keyboard.press("Enter");
	await expect.poll(() => page.evaluate(() => main_canvas.width)).toBe(300);
	await expect(frame(page)).toHaveCount(0);
	await page.keyboard.press("Control+z");
	expect(await page.evaluate(() => main_canvas.width)).toBe(width);
	expect(await history_is_right(page)).toBe(true);
});
