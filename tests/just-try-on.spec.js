// While the pointer is over a style, a size or a color, the open shape shows what a click there would do, as in
// Windows 11 Paint. Only the view does: the picture, its history and the autosave keep the shape as it is.
/* global $G, current_history_node, magnification, main_canvas, main_ctx, selected_colors, selected_tool, stroke_size:writable, textbox, undos */
/* exported stroke_size */
import { test, expect } from "./fixtures.js";
import { openJust, waitForAutosave } from "./helpers.js";

/** Around the shape that open_with_shape() draws. */
const AROUND = [30, 30, 200, 160];
const pick_shape = (page, name) => page.locator(`.just-shape[data-tooltip="${name}"]`).click();
const list_button = (page, name) => page.locator(`.just-toolbar [data-tooltip="${name}"]`).last();
const entry = (page, name) => page.locator(".just-flyout:visible .just-flyout-item", { hasText: new RegExp(`^${name}$`) });
const swatch = (page, name) => page.locator(`.just-color[data-tooltip="${name}"]`);
/** In picture pixels. */
async function drag(page, points, button = /** @type {"left" | "right"} */ ("left")) {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	const zoom = await page.evaluate(() => magnification);
	const at = (point) => [x + (point[0] + 0.5) * zoom, y + (point[1] + 0.5) * zoom];
	await page.mouse.move(...at(points[0]));
	await page.mouse.down({ button });
	for (const point of points.slice(1)) {
		await page.mouse.move(...at(point), { steps: 4 });
	}
	await page.mouse.up({ button });
}
/** A shape from 60, 60 to 200, 160: Color 1 black, Color 2 blue. */
async function open_with_shape(page, { zoom = 1, size = 5, name = "Rectangle", button = undefined } = {}) {
	await openJust(page);
	await page.evaluate(async ([zoom, size]) => {
		(await import("/src/functions.js")).set_magnification(zoom);
		Object.assign(selected_colors, { foreground: "#000000", background: "#0000ff" });
		stroke_size = size;
		$G.trigger("option-changed");
	}, [zoom, size]);
	await pick_shape(page, name);
	await drag(page, [[60, 60], [200, 160]], button);
	await expect(page.locator(".open-shape")).toHaveCount(1);
}
/** The colors of a part of the picture as the view shows it. (Two frames later: the first one draws it.) */
const view = async (page, box) => Buffer.from(await page.evaluate(async ([x, y, width, height]) => {
	await new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done); }); });
	const shown = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-canvas-preview"));
	const [left, top, zoom] = shown ? [shown.offsetLeft - main_canvas.offsetLeft, shown.offsetTop - main_canvas.offsetTop, magnification] : [0, 0, 1];
	const { data } = (shown ?? main_canvas).getContext("2d").getImageData(Math.round(x * zoom - left), Math.round(y * zoom - top), Math.round(width * zoom), Math.round(height * zoom));
	return btoa(Array.from(data, (value) => String.fromCharCode(value)).join("")); // (a long list of numbers takes seconds)
}, box), "base64");
/** The biggest difference between two of them. */
const difference = (a, b) => (a.length === b.length ? a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0) : Infinity);
/** The color of one place, to the nearest third. */
const color_at = async (page, x, y) => [...(await view(page, [x, y, 2, 2])).subarray(0, 3)].map((value) => Math.round(value / 85) * 85).join();
const mean = (data) => data.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : value), 0) / (data.length / 4 * 3);
/** All that a trial must leave alone. */
const remember = (page) => page.evaluate(() => {
	window.was = { picture: current_history_node.picture, data: main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data };
});
const nothing_changed = (page) => page.evaluate(async () => {
	const { shape_textures } = await import("/src/just/just-ribbon.js");
	const { picture, data } = window.was;
	const now = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data;
	const { stroke, fill } = selected_tool.$options;
	return { same: current_history_node.picture === picture && now.every((value, i) => Math.abs(value - data[i]) <= 2), steps: undos.length, stroke, fill, textures: Object.values(shape_textures).join(), size: stroke_size, colors: [selected_colors.foreground, selected_colors.background].join() };
});
const AS_BEFORE = { same: true, steps: 1, stroke: true, fill: false, textures: ",", size: 5, colors: "#000000,#0000ff" };
const count_drawings = (page) => page.evaluate(async () => {
	const tool = (await import("/src/functions.js")).get_tool_by_id("TOOL_RECTANGLE");
	const { draw_shape } = tool;
	window.drawings = 0;
	tool.draw_shape = (...args) => { window.drawings++; draw_shape(...args); };
});

const [BLACK, WHITE, BLUE, GREEN] = ["0,0,0", "255,255,255", "0,0,255", "0,170,85"];

for (const zoom of [1, 0.5, 1.5]) {
	test(`an outline, a fill, a size and a color are seen while the pointer is over them, and only seen (${zoom * 100} %)`, async ({ page }) => {
		await open_with_shape(page, { zoom });
		await remember(page);
		const before = await view(page, AROUND);
		const preview = page.locator(".just-canvas-preview");
		/** @type {[string, string, () => Promise<void>][]} */
		const tries = [
			["Outline", "No outline", async () => { expect(mean(await view(page, AROUND))).toBeGreaterThan(254); }],
			["Outline", "Natural pencil", async () => {
				const pale = mean(await view(page, AROUND));
				expect(pale).toBeGreaterThan(mean(before) + 2);
				expect(pale).toBeLessThan(254);
			}],
			["Fill", "Solid fill", async () => { expect(await color_at(page, 130, 110)).toBe(BLUE); }],
			["Fill", "Crayon", async () => { expect(mean(await view(page, [80, 80, 100, 60]))).toBeLessThan(200); }],
			["Size", "8px", async () => { expect(mean(await view(page, AROUND))).toBeLessThan(mean(before) - 4); }],
			["Size", "1px", async () => { expect(mean(await view(page, AROUND))).toBeGreaterThan(mean(before) + 4); }],
		];
		for (const [list, name, check] of tries) {
			await list_button(page, list).click();
			await entry(page, name).hover();
			// (The code of the textures is loaded with the first one.)
			await expect.poll(async () => difference(await view(page, AROUND), before), name).toBeGreaterThan(50);
			await check();
			expect(await nothing_changed(page), name).toEqual(AS_BEFORE);
			// (The list is still open.)
			await list_button(page, list).hover();
			expect(difference(await view(page, AROUND), before), name).toBeLessThanOrEqual(3);
			await page.keyboard.press("Escape");
		}
		await swatch(page, "Green").hover();
		expect(await color_at(page, 130, 59.5)).toBe(GREEN);
		expect(await nothing_changed(page)).toEqual(AS_BEFORE);
		await page.locator(".just-edit-colors").hover();
		expect(difference(await view(page, AROUND), before)).toBeLessThanOrEqual(3);
		await expect(preview).toHaveCount(zoom === 1 ? 0 : 1);
		await expect(page.locator(".open-shape")).toHaveCount(1);
	});
}

test("on the screen: the picture's own shape is not seen under the one that is tried on", async ({ page }) => {
	await open_with_shape(page, { size: 8 });
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	const on_screen = async () => {
		const png = (await page.screenshot({ clip: { x: x + 90, y: y + 50, width: 60, height: 8 } })).toString("base64");
		return page.evaluate(async (png) => {
			const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
			const ctx = new OffscreenCanvas(60, 8).getContext("2d");
			ctx.drawImage(image, 0, 0);
			return [...ctx.getImageData(30, 7, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 85) * 85).join();
		}, png);
	};
	expect(await on_screen()).toBe(BLACK);
	await list_button(page, "Outline").click();
	await entry(page, "No outline").hover();
	await expect.poll(on_screen).toBe(WHITE);
	await swatch(page, "Green").hover(); // (the list is open; a color can be tried on over it)
	await expect.poll(on_screen).toBe(GREEN);
	await page.locator(".just-edit-colors").hover();
	await expect.poll(on_screen).toBe(BLACK);
});

test("a click keeps exactly what was seen, in the same step", async ({ page }) => {
	await open_with_shape(page, { size: 1 }); // (8 px reach farther than this one: nothing is cut off)
	const preview = page.locator(".just-canvas-preview");
	for (const [list, name] of [["Size", "8px"], ["Outline", "Oil brush"], ["Fill", "Watercolor brush"], ["Outline", "Marker"], ["Fill", "Solid fill"]]) {
		await list_button(page, list).click();
		await entry(page, name).hover();
		await expect(preview).toHaveCount(1);
		const seen = await view(page, AROUND);
		await entry(page, name).click();
		await expect(preview).toHaveCount(0);
		expect(difference(await view(page, AROUND), seen), name).toBeLessThanOrEqual(3);
	}
	await swatch(page, "Red").hover();
	const seen = await view(page, AROUND);
	await swatch(page, "Red").click();
	expect(difference(await view(page, AROUND), seen)).toBeLessThanOrEqual(3);
	await expect(preview).toHaveCount(0); // (the pointer is still over it)
	expect(await page.evaluate(async () => {
		const { draw_snapshot } = await import("/src/picture-snapshots.js");
		const copy = (await import("/src/helpers.js")).make_canvas(main_canvas.width, main_canvas.height);
		draw_snapshot(copy.ctx, current_history_node.picture);
		const [a, b] = [copy.ctx, main_ctx].map((ctx) => ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data);
		return [undos.length, stroke_size, selected_colors.foreground, a.every((value, i) => Math.abs(value - b[i]) <= 3)];
	})).toEqual([1, 8, "#ed1c24", true]);
});

test("a list that closes under the pointer takes it back", async ({ page }) => {
	await open_with_shape(page);
	const before = await view(page, AROUND);
	for (const close of [() => page.keyboard.press("Escape"), () => page.evaluate(() => { window.dispatchEvent(new Event("blur")); })]) {
		await list_button(page, "Outline").click();
		await entry(page, "No outline").hover();
		expect(mean(await view(page, AROUND))).toBeGreaterThan(254);
		await close();
		expect(difference(await view(page, AROUND), before)).toBeLessThanOrEqual(3);
		await expect(page.locator(".just-canvas-preview")).toHaveCount(0);
		await expect(page.locator(".open-shape")).toHaveCount(1);
	}
});

test("the autosave has the shape as it is, whatever is tried on meanwhile", async ({ page }) => {
	await open_with_shape(page);
	await list_button(page, "Outline").click();
	await entry(page, "No outline").hover();
	expect(mean(await view(page, AROUND))).toBeGreaterThan(254);
	await waitForAutosave(page);
	expect(mean(await view(page, AROUND))).toBeGreaterThan(254); // (still)
	await page.reload();
	await page.waitForFunction(() => document.querySelector(".just-toolbar"));
	await expect.poll(() => color_at(page, 130, 59)).toBe(BLACK);
});

test("Ctrl+Z, Enter, another tool and an arrow key while a color is tried on", async ({ page }) => {
	await open_with_shape(page);
	const preview = page.locator(".just-canvas-preview");
	for (const [key, color, steps, frames] of /** @type {[string, string, number, number][]} */ ([["Enter", BLACK, 1, 0], ["p", BLACK, 2, 0], ["ArrowDown", BLACK, 3, 1], ["Control+z", WHITE, 3, 0]])) {
		if (key !== "Enter") {
			await pick_shape(page, "Rectangle");
			await page.evaluate(async () => { (await import("/src/functions.js")).deselect(); });
			if (key === "Control+z") {
				await page.evaluate(() => { main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height); });
			}
			await drag(page, [[60, 60], [200, 160]]);
		}
		await swatch(page, "Green").hover();
		await expect(preview, key).toHaveCount(1);
		await page.keyboard.press(key);
		await expect(preview, key).toHaveCount(0);
		await expect(page.locator(".open-shape"), key).toHaveCount(frames);
		if (key !== "Control+z") {
			expect(await color_at(page, 130, 60), key).toBe(color);
		}
		expect(await page.evaluate(() => [undos.length, selected_colors.foreground]), key).toEqual([steps, "#000000"]);
		await page.locator(".just-edit-colors").hover();
	}
});

test("however many entries the pointer crosses: one drawing in a frame, of the last", async ({ page }) => {
	await open_with_shape(page);
	await count_drawings(page);
	const drawings = await page.evaluate(async () => {
		const swatches = [...document.querySelectorAll(".just-color")];
		for (const b of swatches) {
			b.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
			if (b !== swatches.at(-1)) {
				b.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
			}
		}
		for (let i = 0; i < 5; i++) {
			await new Promise((done) => { requestAnimationFrame(done); });
		}
		return window.drawings;
	});
	expect(drawings).toBe(1);
	expect(await color_at(page, 130, 60)).toBe("170,170,255"); // (Lavender, the last one)
});

test("each fill with a texture is made once, ahead of the pointer", async ({ page }) => {
	await open_with_shape(page);
	await page.evaluate(() => {
		const from = Uint8Array.from;
		window.made = 0;
		Uint8Array.from = function (...args) {
			const result = from.apply(this, args);
			window.made += Number(result.length === 512 * 512);
			return result;
		};
	});
	await list_button(page, "Fill").click();
	await expect.poll(() => page.evaluate(() => window.made)).toBe(4);
	for (const name of ["Crayon", "Oil brush", "Natural pencil", "Watercolor brush", "Crayon", "Oil brush"]) {
		await entry(page, name).hover();
		await expect.poll(async () => mean(await view(page, [80, 80, 100, 60])), name).toBeLessThan(250);
	}
	expect(await page.evaluate(() => window.made)).toBe(4);
});

test("no open shape, a finger, the keyboard: nothing is tried on, nor loaded", async ({ page }) => {
	const loaded = [];
	page.on("request", (request) => { loaded.push(request.url()); });
	await open_with_shape(page);
	await count_drawings(page);
	await page.keyboard.press("Enter");
	await list_button(page, "Outline").click();
	await entry(page, "Crayon").hover();
	await swatch(page, "Green").hover();
	expect(await color_at(page, 130, 60)).toBe(BLACK);
	await page.keyboard.press("Escape");
	await list_button(page, "Fill").click();
	await entry(page, "Crayon").hover();
	expect(await color_at(page, 130, 110)).toBe(WHITE);
	expect(await page.evaluate(() => window.drawings)).toBe(0);
	expect(loaded.filter((url) => url.includes("textures"))).toEqual([]);
	await page.keyboard.press("Escape");

	await page.locator(".just-edit-colors").hover();
	await pick_shape(page, "Rectangle");
	await drag(page, [[60, 60], [200, 160]]);
	const drawn = await page.evaluate(() => window.drawings);
	await swatch(page, "Green").dispatchEvent("pointerenter", { pointerType: "touch" });
	await list_button(page, "Outline").focus();
	await page.keyboard.press("Enter");
	await expect(entry(page, "No outline")).toBeFocused();
	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	await expect(entry(page, "Crayon")).toBeFocused();
	expect(await color_at(page, 130, 60)).toBe(BLACK);
	expect(await page.evaluate(() => window.drawings)).toBe(drawn);
	await expect(page.locator(".just-canvas-preview")).toHaveCount(0);
});

test("with Color 2 selected after drawing, its color is tried on, and the click keeps what was seen", async ({ page }) => {
	await open_with_shape(page);
	await page.locator('.just-toolbar [data-tooltip="Color 2"]').click(); // (the outline has it from now on, D-072 Am. 2)
	await expect.poll(() => color_at(page, 130, 59.5)).toBe(BLUE);
	await swatch(page, "Green").hover();
	await expect.poll(() => color_at(page, 130, 59.5)).toBe(GREEN);
	await page.locator(".just-edit-colors").hover();
	await expect.poll(() => color_at(page, 130, 59.5)).toBe(BLUE);
	await swatch(page, "Green").click();
	await expect.poll(() => color_at(page, 130, 59.5)).toBe(GREEN);
	expect(await page.evaluate(() => [selected_colors.foreground, undos.length])).toEqual(["#000000", 1]);
});

test("an open text keeps its color while the pointer is over another one", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-toolbar [data-tooltip^="Text"]').last().click();
	await drag(page, [[60, 60], [260, 140]]);
	await page.keyboard.type("Hello");
	const color = () => page.evaluate(() => [selected_colors.foreground, getComputedStyle(textbox.$el.find("[contenteditable], textarea")[0]).color].join());
	const before = await color();
	await swatch(page, "Green").hover();
	await page.waitForTimeout(100);
	expect(await color()).toBe(before);
});

test("on a see-through picture and on a layer nothing of the shape itself shows through", async ({ page }) => {
	await open_with_shape(page);
	await page.keyboard.press("Enter");
	await page.evaluate(async () => {
		const { change_layers } = await import("/src/functions.js");
		const { empty_picture } = await import("/src/picture-snapshots.js");
		change_layers("New layer", (layers) => ({ ...layers, active: 1, list: [...layers.list, { hidden: false, picture: empty_picture(main_canvas.width, main_canvas.height) }] }));
	});
	await pick_shape(page, "Oval");
	await drag(page, [[80, 80], [180, 140]]);
	const before = await view(page, AROUND);
	expect(await color_at(page, 130, 80)).toBe(BLACK);
	await list_button(page, "Outline").click();
	await entry(page, "No outline").hover();
	expect(await color_at(page, 130, 80)).toBe(WHITE); // (the oval, on its layer)
	expect(await color_at(page, 130, 60)).toBe(BLACK); // (the rectangle under it)
	await page.keyboard.press("Escape");
	expect(difference(await view(page, AROUND), before)).toBeLessThanOrEqual(3);
});

for (const name of ["Line", "Curve", "Polygon", "Heart"]) {
	test(`${name}: tried on turned, and with the right button's colors`, async ({ page }) => {
		await openJust(page);
		await page.evaluate(async () => {
			(await import("/src/functions.js")).set_magnification(1);
			Object.assign(selected_colors, { foreground: "#0000ff", background: "#000000" });
			$G.trigger("option-changed");
		});
		await pick_shape(page, name);
		await drag(page, [[60, 60], [200, 160]], "right");
		if (name === "Curve") {
			await drag(page, [[80, 160]], "right");
			await drag(page, [[180, 60]], "right");
		} else if (name === "Polygon") {
			await drag(page, [[60, 160]], "right");
			await drag(page, [[61, 61]], "right");
		}
		await expect(page.locator(".open-shape")).toHaveCount(1);
		if (name !== "Line") {
			const picture = await page.locator(".main-canvas").boundingBox();
			const handle = await page.locator(".turning-handle").boundingBox();
			await page.mouse.move(handle.x + 13, handle.y + 13);
			await page.mouse.down();
			await page.mouse.move(picture.x + 190, picture.y + 70, { steps: 4 });
			await page.mouse.up();
		}
		for (const style of ["Crayon", "Marker"]) {
			await list_button(page, "Outline").click();
			await entry(page, style).hover();
			await expect(page.locator(".just-canvas-preview")).toHaveCount(1);
			const seen = await view(page, [20, 20, 230, 190]);
			await entry(page, style).click();
			expect(difference(await view(page, [20, 20, 230, 190]), seen), style).toBeLessThanOrEqual(3);
			expect(mean(seen), style).toBeLessThan(254);
		}
	});
}

test("colors and lists in a folded group are tried on too", async ({ page }) => {
	await open_with_shape(page);
	await page.setViewportSize({ width: 700, height: 700 });
	await expect(page.locator(".open-shape")).toHaveCount(1);
	await page.locator(".just-group-colors .just-group-collapsed").click();
	await swatch(page, "Green").hover();
	await expect.poll(() => color_at(page, 130, 60)).toBe(GREEN);
	await page.keyboard.press("Escape");
	await expect.poll(() => color_at(page, 130, 60)).toBe(BLACK);
	await page.locator(".just-group-shapes .just-group-collapsed").click();
	await page.locator('.just-group-flyout [data-tooltip="Size"]').click();
	await entry(page, "1px").hover();
	await expect.poll(() => color_at(page, 130, 58)).toBe(WHITE);
	await page.keyboard.press("Escape");
	await expect.poll(() => color_at(page, 130, 58)).toBe(BLACK);
});

test.describe("on a phone", () => {
	test.use({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
	test("the first tap chooses, and nothing is tried on", async ({ page }) => {
		await openJust(page);
		await page.locator(".just-group-shapes .just-group-collapsed").tap();
		await page.locator('.just-group-flyout .just-shape[data-tooltip="Rectangle"]').tap();
		const { x, y, width, height } = await page.locator(".main-canvas").boundingBox();
		const cdp = await page.context().newCDPSession(page);
		for (const [type, ...points] of /** @type {[any, ...number[]][]} */ ([["touchStart", 0.2, 0.2], ["touchMove", 0.4, 0.4], ["touchMove", 0.6, 0.6], ["touchEnd"]])) {
			await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.length ? [{ x: x + width * points[0], y: y + height * points[1] }] : [] });
		}
		await expect(page.locator(".open-shape")).toHaveCount(1);
		await count_drawings(page);
		await page.locator(".just-phone-options").getByLabel("Outline").tap();
		await entry(page, "No outline").tap();
		await expect(page.locator(".just-flyout:not([hidden])")).toHaveCount(0);
		expect(await page.evaluate(() => [selected_tool.$options.stroke, window.drawings])).toEqual([false, 1]);
		await page.locator(".just-phone-options").getByLabel("Outline").tap();
		await entry(page, "Solid outline").tap();
		await page.locator(".just-group-colors .just-group-collapsed").tap();
		await swatch(page, "Green").tap();
		expect(await page.evaluate(() => [selected_tool.$options.stroke, selected_colors.foreground, window.drawings])).toEqual([true, "#22b14c", 3]);
	});
});
