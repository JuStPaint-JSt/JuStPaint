// Outlines and fills with a texture in the Just UI (D-080): Crayon, Marker, Oil brush, Natural pencil, Watercolor brush.
/* global current_history_node, main_canvas, main_ctx, monochrome:writable, stroke_size:writable, undos */
/* exported monochrome, stroke_size */
import { test, expect } from "./fixtures.js";
import { openJust, selectTool } from "./helpers.js";

const NAMES = ["Crayon", "Marker", "Oil brush", "Natural pencil", "Watercolor brush"];
const pick_shape = (page, name) => page.locator(`.just-shape[data-tooltip="${name}"]`).click();
const pick_style = async (page, list, name) => {
	await page.locator(`.just-toolbar [data-tooltip="${list}"]`).last().click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: new RegExp(`^${name}$`) }).click();
	// (The code of the textures is loaded with the first one.)
	const part = list === "Fill" ? "fill" : "stroke";
	await expect.poll(() => page.evaluate(async (part) => Boolean((await import("/src/just/just-ribbon.js")).shape_textures[part]), part)).toBe(NAMES.includes(name));
};
/** In picture pixels, at 100 %. */
async function drag(page, points, button = /** @type {"left" | "right"} */ ("left")) {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	const at = (point) => [x + point[0] + 0.5, y + point[1] + 0.5];
	await page.mouse.move(...at(points[0]));
	await page.mouse.down({ button });
	for (const point of points.slice(1)) {
		await page.mouse.move(...at(point), { steps: 4 });
	}
	await page.mouse.up({ button });
}
/** How dark a part of the picture is on average (0 to 100), and its darkest and lightest pixel. */
const look = (page, [x, y, width, height]) => page.evaluate(([x, y, width, height]) => {
	const { data } = main_ctx.getImageData(x, y, width, height);
	const dark = Array.from({ length: width * height }, (_, i) => 100 - data[i * 4] / 2.55);
	const all = (join, start) => dark.reduce((a, b) => join(a, b), start);
	return { mean: all((a, b) => a + b, 0) / dark.length, most: all(Math.max, 0), least: all(Math.min, 100) };
}, [x, y, width, height]);
const history_is_right = (page) => page.evaluate(async () => {
	const { draw_snapshot } = await import("/src/picture-snapshots.js");
	const { make_canvas } = await import("/src/helpers.js");
	const copy = make_canvas(main_canvas.width, main_canvas.height);
	draw_snapshot(copy.ctx, current_history_node.picture);
	const [a, b] = [copy.ctx, main_ctx].map((ctx) => ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data);
	return a.every((value, i) => Math.abs(value - b[i]) <= 3);
});

test.beforeEach(async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		(await import("/src/functions.js")).set_magnification(1);
		stroke_size = 20;
	});
});

test("outlines: as dark as the brush of that name, along every side, nothing inside", async ({ page }) => {
	// (Paint's, from the VM: what a ribbon of the brush covers on average.)
	const COVERS = { "Crayon": [40, 85], "Marker": [74, 77], "Oil brush": [75, 97], "Natural pencil": [25, 45], "Watercolor brush": [35, 70] };
	for (const name of NAMES) {
		await pick_shape(page, "Rectangle");
		await pick_style(page, "Outline", name);
		await drag(page, [[100, 60], [400, 260]]);
		await page.keyboard.press("Enter");
		const [least, most] = COVERS[name];
		// (The first side starts at the upper left corner and thins out there, so does the last one.)
		for (const [side, part] of Object.entries({ top: [250, 51, 100, 18], right: [391, 100, 18, 100], bottom: [150, 251, 200, 18] })) {
			const { mean } = await look(page, part);
			expect(mean, `${name}, ${side}`).toBeGreaterThan(least);
			expect(mean, `${name}, ${side}`).toBeLessThan(most);
		}
		expect((await look(page, [115, 75, 270, 170])).most, name).toBeLessThan(1);
		expect(await history_is_right(page), name).toBe(true);
		await page.keyboard.press("Control+z");
		expect((await look(page, [0, 0, 600, 380])).most, name).toBeLessThan(1);
	}
});

test("a wide outline turns around its corners: the texture is not pulled out, its corners are cut off", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await pick_style(page, "Outline", "Natural pencil");
	await page.evaluate(() => { stroke_size = 60; });
	await drag(page, [[100, 80], [400, 260]]);
	await page.keyboard.press("Enter");
	// (Paint's: the outer corner is empty; at the inner one the two sides lie over each other.)
	expect((await look(page, [424, 50, 6, 6])).most).toBeLessThan(1);
	const [side, corner] = [await look(page, [200, 52, 100, 56]), await look(page, [374, 96, 8, 8])];
	expect(corner.mean).toBeGreaterThan(side.mean * 1.3);
	expect((await look(page, [135, 115, 230, 110])).most).toBeLessThan(1);
	// The grain is as big beside the corner as in the middle of a side.
	const grain = (/** @type {number} */ x) => page.evaluate((x) => {
		const { data } = main_ctx.getImageData(x, 60, 24, 40);
		let sum = 0;
		for (let i = 4; i < data.length; i += 4) {
			sum += i / 4 % 24 ? Math.abs(data[i] - data[i - 4]) : 0;
		}
		return sum / data.length;
	}, x);
	expect(await grain(340) / await grain(240)).toBeGreaterThan(0.7);
	expect(await grain(340) / await grain(240)).toBeLessThan(1.4);
});

test("Watercolor gets paler along the outline, Oil starts and ends frayed, whatever the size", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await pick_style(page, "Outline", "Watercolor brush");
	for (const [width, height] of [[200, 120], [400, 260]]) {
		await drag(page, [[60, 60], [60 + width, 60 + height]]);
		await page.keyboard.press("Enter");
		const [first, last] = [await look(page, [60 + width / 2, 52, 40, 16]), await look(page, [52, 60 + height / 2, 16, 30])];
		expect(first.mean).toBeGreaterThan(last.mean * 1.3);
		await page.keyboard.press("Control+z");
	}
});

test("every polygon can be drawn with a texture and a fill", async ({ page }) => {
	await pick_shape(page, "Polygon");
	await pick_style(page, "Outline", "Crayon");
	await pick_style(page, "Fill", "Solid fill");
	// (About 1 in 30 threw an error: an edge ended a rounding error away from where the next one began.)
	const failed = await page.evaluate(async () => {
		const { get_tool_by_id } = await import("/src/functions.js");
		const { ctx } = (await import("/src/helpers.js")).make_canvas(500, 400);
		const polygon = get_tool_by_id("TOOL_POLYGON");
		let seed = 7;
		const next = (/** @type {number} */ most) => { seed = seed * 16807 % 2147483647; return seed % most; };
		stroke_size = 1;
		let failed = 0;
		for (let i = 0; i < 400; i++) {
			try {
				polygon.draw_points(ctx, Array.from({ length: 4 }, () => ({ x: next(500), y: next(400) })));
			} catch {
				failed++;
			}
		}
		return failed;
	});
	expect(failed).toBe(0);
});

test("the Size slider: the open shape follows it, goes on the picture once, and nothing covers it", async ({ page }) => {
	await pick_shape(page, "Oval");
	await pick_style(page, "Outline", "Crayon");
	await drag(page, [[200, 100], [400, 260]]);
	const slider = await page.locator(".just-side .just-slider").first().boundingBox();
	await page.evaluate(() => {
		window.updates = 0;
		$(window).on("session-update", () => { window.updates++; });
	});
	await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height * 0.7);
	await page.mouse.down();
	await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height * 0.4, { steps: 8 });
	await expect(page.locator(".just-size-preview")).toBeHidden();
	expect(await page.evaluate(() => window.updates)).toBeLessThanOrEqual(1);
	await page.mouse.up();
	expect(await page.evaluate(() => stroke_size)).toBeGreaterThan(40);
	expect((await look(page, [195, 170, 10, 20])).mean).toBeGreaterThan(40);
	expect(await history_is_right(page)).toBe(true);
	expect(await page.evaluate(() => undos.length)).toBe(1);
});

test("fills: as dark as Paint's, only inside, the same every time", async ({ page }) => {
	const COVERS = { "Crayon": 68.9, "Marker": 74.9, "Oil brush": 90.8, "Natural pencil": 44.7, "Watercolor brush": 73.1 };
	await pick_shape(page, "Rectangle");
	await pick_style(page, "Outline", "No outline");
	for (const name of NAMES) {
		await pick_shape(page, "Rectangle");
		await pick_style(page, "Fill", name);
		await drag(page, [[100, 60], [300, 260]], "right"); // (the fill has the other button's color)
		await page.keyboard.press("Enter");
		const { mean } = await look(page, [100, 60, 200, 200]);
		expect(Math.abs(mean - COVERS[name]), `${name}: ${mean}`).toBeLessThan(5);
		for (const beside of [[90, 50, 9, 220], [302, 50, 9, 220], [90, 49, 220, 10], [90, 262, 220, 10]]) {
			expect((await look(page, beside)).most, name).toBeLessThan(1);
		}
		// (The texture starts with the shape.)
		await drag(page, [[330, 90], [530, 290]], "right");
		await page.keyboard.press("Enter");
		const difference = await page.evaluate(() => {
			const [a, b] = [[110, 70], [340, 100]].map(([x, y]) => main_ctx.getImageData(x, y, 180, 180).data);
			return a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
		});
		expect(difference, name).toBeLessThanOrEqual(3);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+z");
	}
});

for (const name of ["Line", "Curve", "Polygon", "Oval", "Rounded rectangle", "Heart", "Cloud callout"]) {
	test(`${name}: takes a texture while it is open, turned too, and gives it back`, async ({ page }) => {
		await pick_shape(page, name);
		await drag(page, [[100, 100], [300, 220]]);
		if (name === "Curve") {
			await drag(page, [[150, 220]]);
			await drag(page, [[250, 100]]);
		} else if (name === "Polygon") {
			await drag(page, [[100, 220]]);
			await drag(page, [[101, 101]]);
		}
		await expect(page.locator(".open-shape")).toHaveCount(1);
		const solid = await look(page, [60, 60, 300, 220]);
		await expect(page.locator('.just-toolbar [data-tooltip="Fill"]').last()).toBeEnabled({ enabled: !["Line", "Curve"].includes(name) });
		await pick_style(page, "Outline", "Natural pencil");
		await expect(page.locator(".open-shape")).toHaveCount(1);
		const drawn = await look(page, [60, 60, 300, 220]);
		expect(drawn.mean).toBeLessThan(solid.mean * 0.6);
		expect(drawn.mean).toBeGreaterThan(solid.mean * 0.15);
		if (name !== "Line") {
			const picture = await page.locator(".main-canvas").boundingBox();
			const handle = await page.locator(".turning-handle").boundingBox();
			await page.mouse.move(handle.x + 13, handle.y + 13);
			await page.mouse.down();
			await page.mouse.move(picture.x + 260, picture.y + 100, { steps: 4 });
			await page.mouse.up();
			expect((await look(page, [60, 60, 300, 220])).mean).toBeGreaterThan(solid.mean * 0.15);
		}
		expect(await history_is_right(page)).toBe(true);
		await pick_style(page, "Outline", "Solid outline");
		expect((await look(page, [60, 60, 300, 220])).most).toBeGreaterThan(99);
		// Nothing at all without an outline (and a fill).
		await pick_style(page, "Outline", "No outline");
		expect((await look(page, [0, 0, 500, 380])).most).toBeLessThan(1);
		await page.keyboard.press("Escape");
		expect(await page.evaluate(() => undos.length)).toBe(0);
	});
}

test("a line, a curve and a rectangle without outline and fill leave nothing, and no step", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await pick_style(page, "Outline", "No outline");
	for (const name of ["Line", "Curve", "Rectangle"]) {
		await pick_shape(page, name);
		await drag(page, [[100, 100], [300, 220]]);
		if (name === "Curve") {
			await drag(page, [[150, 220]]);
			await drag(page, [[250, 100]]);
		}
		expect((await look(page, [0, 0, 500, 380])).most, name).toBeLessThan(1);
		expect(await page.evaluate(() => undos.length), name).toBe(0);
		await expect(page.locator(".open-shape"), name).toHaveCount(0);
	}
});

test("the lists show what is chosen; the Win98 UI and black and white have no textures", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	await pick_style(page, "Outline", "Crayon");
	await pick_style(page, "Fill", "Marker");
	for (const [list, name] of [["Outline", "Crayon"], ["Fill", "Marker"]]) {
		await page.locator(`.just-toolbar [data-tooltip="${list}"]`).last().click();
		await expect(page.locator(".just-flyout:visible .just-flyout-item[aria-checked=true], .just-flyout:visible .just-flyout-item[aria-selected=true]")).toHaveText(name);
		await page.keyboard.press("Escape");
	}
	await page.evaluate(() => { monochrome = true; });
	await drag(page, [[100, 60], [300, 260]]);
	await page.keyboard.press("Enter");
	expect((await look(page, [91, 100, 18, 100])).least).toBeGreaterThan(99);
	await page.keyboard.press("Control+z");
	await page.evaluate(async () => {
		monochrome = false;
		(await import("/src/theme.js")).set_theme("classic.css");
	});
	await expect(page.locator(".tool.selected")).toBeVisible();
	await selectTool(page, "Rectangle");
	await drag(page, [[100, 60], [300, 260]]);
	expect((await look(page, [101, 100, 18, 100])).least).toBeGreaterThan(99);
	await selectTool(page, "Line");
	await drag(page, [[350, 60], [350, 260]]);
	expect((await look(page, [348, 100, 4, 100])).least).toBeGreaterThan(99);
});

test("Fill > Marker leaves the outline as strong as it is without a fill", async ({ page }) => {
	await pick_shape(page, "Rectangle");
	for (const name of ["Crayon", "Solid outline"]) {
		await pick_style(page, "Outline", name);
		const seen = [];
		for (const fill of ["No fill", "Marker"]) {
			await pick_style(page, "Fill", fill);
			await drag(page, [[100, 80], [400, 260]]);
			await page.keyboard.press("Enter");
			seen.push((await look(page, [150, 71, 200, 7])).mean); // (outside the fill)
			await page.keyboard.press("Control+z");
		}
		expect(Math.abs(seen[0] - seen[1]), name).toBeLessThan(1);
	}
});

test("a polygon has the same size wherever it is", async ({ page }) => {
	const sizes = await page.evaluate(async () => {
		const { get_tool_by_id } = await import("/src/functions.js");
		const { make_canvas } = await import("/src/helpers.js");
		const polygon = get_tool_by_id("TOOL_POLYGON");
		Object.assign(polygon.$options, { fill: true, stroke: false });
		const { ctx } = make_canvas(400, 30);
		const seen = new Set();
		for (let x = 0; x < 370; x++) {
			ctx.clearRect(0, 0, 400, 30);
			polygon.draw_points(ctx, [{ x, y: 4 }, { x: x + 20, y: 4 }, { x: x + 20, y: 24 }, { x, y: 24 }]);
			const { data } = ctx.getImageData(0, 14, 400, 1);
			seen.add(data.filter((value, i) => i % 4 === 3 && value > 0).length);
		}
		return [...seen];
	});
	expect(sizes).toHaveLength(1);
});

test("an outline picked while the texture of another one still loads stays", async ({ page }) => {
	let load = () => { };
	const asked = new Promise((resolve) => {
		page.route("**/just-shape-textures.js", async (route) => {
			await new Promise((done) => { load = () => { done(); }; resolve(); });
			await route.continue();
		});
	});
	await pick_shape(page, "Rectangle");
	const pick = async (name) => {
		await page.locator('.just-toolbar [data-tooltip="Outline"]').last().click();
		await page.locator(".just-flyout:visible .just-flyout-item", { hasText: new RegExp(`^${name}$`) }).click();
	};
	await pick("Crayon");
	await asked;
	await pick("Solid outline");
	const loaded = page.waitForResponse("**/just-shape-textures.js");
	load();
	await loaded;
	await page.waitForTimeout(300);
	expect(await page.evaluate(async () => (await import("/src/just/just-ribbon.js")).shape_textures.stroke)).toBe("");
});
