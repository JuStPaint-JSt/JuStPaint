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
