// The brushes of the Just UI: soft edges (D-070) and the Opacity slider (D-071), as in Windows 11 Paint.
// App globals, read inside page.evaluate():
/* global brush_shape:writable, brush_size:writable, main_canvas, main_ctx, monochrome:writable, selected_colors, undos */
import { test, expect } from "./fixtures.js";
import { canvasSample, maxDifference, openApp, openJust } from "./helpers.js";

/** Picks the Brush. */
const pick_brush = (page, shape, size, color = "#ff0000") => page.evaluate(async ([shape, size, color]) => {
	const { get_tool_by_id, select_tool } = await import("/src/functions.js");
	select_tool(get_tool_by_id("TOOL_BRUSH"));
	brush_shape = shape;
	brush_size = size;
	selected_colors.foreground = color;
	return [brush_shape, brush_size];
}, [shape, size, color]);

/** Draws a stroke through points of the picture (at 100 %); `before_end` runs with the button still down. */
async function stroke(page, points, before_end) {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(x + points[0][0], y + points[0][1]);
	await page.mouse.down();
	for (const point of points.slice(1)) {
		await page.mouse.move(x + point[0], y + point[1]);
	}
	await before_end?.();
	await page.mouse.up();
}

/** How many pixels have the color of the picture (white), of the brush (red), and one in between. */
const count_colors = (page) => page.evaluate(() => {
	const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
	const counts = { white: 0, red: 0, between: 0, see_through: 0 };
	for (let i = 0; i < data.length; i += 4) {
		// (Brave adds a step or two of noise to what a page reads.)
		counts[data[i + 1] > 252 ? "white" : data[i + 1] < 3 ? "red" : "between"]++;
		counts.see_through += Number(data[i + 3] < 253);
	}
	return counts;
});

for (const [shape, size] of [["circle", 9], ["diagonal", 20], ["reverse_diagonal", 20]]) {
	test(`Just: the edges of a stroke are soft (${shape}); Win98: full pixels`, async ({ page }) => {
		const line = [[60, 60], [100, 75], [180, 100], [300, 180]];
		await openJust(page);
		await pick_brush(page, shape, size);
		await stroke(page, line);
		const just = await count_colors(page);
		expect(just.red).toBeGreaterThan(500);
		expect(just.between).toBeGreaterThan(200);
		expect(just.see_through).toBe(0);
		// The same stroke in the Win98 UI covers about as much, without a pixel in between.
		await page.evaluate(async () => {
			(await import("/src/theme.js")).set_theme("classic.css");
			main_ctx.fillStyle = "white";
			main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
		});
		await expect(page.locator(".tool.selected")).toBeVisible();
		await stroke(page, line);
		const win98 = await count_colors(page);
		expect(win98.between).toBe(0);
		expect(Math.abs(win98.red - just.red - just.between / 2) / win98.red).toBeLessThan(0.2);
	});
}

test("straight strokes of any size are sharp, a click leaves a round spot", async ({ page }) => {
	await openJust(page);
	for (const size of [1, 2, 3, 8]) {
		await pick_brush(page, "circle", size);
		await page.evaluate(() => { main_ctx.fillStyle = "white"; main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height); });
		await stroke(page, [[50, 100], [250, 100]]);
		const column = await page.evaluate(() => [...main_ctx.getImageData(150, 80, 1, 40).data].filter((_, i) => i % 4 === 1));
		expect(column.filter((green) => green < 3), `size ${size}`).toHaveLength(size);
		expect(column.filter((green) => green >= 3 && green <= 252), `size ${size}`).toHaveLength(0);
	}
	await pick_brush(page, "circle", 3);
	await stroke(page, [[150, 200]]);
	const spot = await page.evaluate(() => [...main_ctx.getImageData(149, 199, 3, 3).data].filter((_, i) => i % 4 === 1));
	const corners = [spot[0], spot[2], spot[6], spot[8]];
	expect(Math.max(spot[1], spot[3], spot[4], spot[5], spot[7])).toBeLessThan(3);
	expect(Math.min(...corners)).toBeGreaterThan(50);
	expect(Math.max(...corners)).toBeLessThan(205);
});

test("a slow stroke looks as a fast one: its pieces do not add up", async ({ page }) => {
	await openJust(page);
	for (const shape of ["circle", "diagonal"]) {
		await pick_brush(page, shape, 7);
		await stroke(page, [[60, 200], [300, 80]]);
		const fast = await canvasSample(page, 1);
		await page.keyboard.press("Control+z");
		// Through whole pixels that are exactly on that line, there, back and there again.
		const slow = Array.from({ length: 121 }, (_, i) => [60 + 2 * i, 200 - i]);
		await stroke(page, [...slow, ...slow.toReversed(), ...slow]);
		expect(maxDifference(fast, await canvasSample(page, 1)), shape).toBeLessThan(4);
		await page.keyboard.press("Control+z");
	}
});

test("a stroke looks the same while it is drawn and after, and Undo takes all of it back", async ({ page }) => {
	await openJust(page);
	const box = await page.locator(".main-canvas").boundingBox();
	const shot = () => page.screenshot({ clip: { x: box.x, y: box.y, width: 340, height: 260 } });
	const before = await canvasSample(page, 1);
	for (const [color, opacity] of [["#ff0000", 100], ["rgba(0, 80, 255, 0.5)", 100], ["#ff0000", 30], ["rgba(0, 80, 255, 0.5)", 30]]) {
		await pick_brush(page, "circle", 24, color);
		await page.locator('.just-slider[aria-label="Opacity"]').fill(String(opacity));
		let drawing;
		await stroke(page, [[60, 60], [150, 110], [300, 200]], async () => {
			await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
			drawing = await shot();
		});
		await page.mouse.move(box.x + 500, box.y + 20);
		await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
		const difference = await page.evaluate(async (shots) => {
			const pixels = await Promise.all(shots.map(async (base64) => {
				const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
				const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
				ctx.drawImage(bitmap, 0, 0);
				return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
			}));
			return pixels[0].reduce((max, value, i) => Math.max(max, Math.abs(value - pixels[1][i])), 0);
		}, [drawing.toString("base64"), (await shot()).toString("base64")]);
		expect(difference, `${color} ${opacity}`).toBeLessThan(6);
		await page.keyboard.press("Control+z");
		expect(maxDifference(before, await canvasSample(page, 1)), color).toBeLessThan(4);
	}
});

test("a translucent color: see-through in the middle, soft at the edge, never darker", async ({ page }) => {
	await openJust(page);
	await pick_brush(page, "circle", 21, "rgba(0, 0, 255, 0.5)");
	await stroke(page, [[60, 100], [200, 160], [60, 100]]);
	const alphas = await page.evaluate(() => {
		const { data } = main_ctx.getImageData(0, 0, 300, 260);
		const all = data.filter((_, i) => i % 4 === 3);
		return { middle: all[130 * 300 + 130], lowest: Math.min(...all), outside: all[0], between: all.filter((a) => a > 135 && a < 250).length };
	});
	expect(Math.abs(alphas.middle - 128)).toBeLessThan(4);
	expect(alphas.lowest).toBeGreaterThan(123);
	expect(alphas.outside).toBeGreaterThan(252);
	expect(alphas.between).toBeGreaterThan(100);
});

test("a black and white picture gets no half colors", async ({ page }) => {
	await openJust(page);
	// (Made in the Win98 UI, Image > Attributes, or opened from a 1-bit file.)
	expect(await page.evaluate(() => {
		monochrome = true;
		return monochrome;
	})).toBe(true);
	const steps = await page.evaluate(() => undos.length);
	await pick_brush(page, "circle", 9, "#000000");
	await stroke(page, [[60, 60], [300, 180]]);
	expect(await page.evaluate(() => undos.length)).toBe(steps + 1);
	const between = await page.evaluate(() => main_ctx.getImageData(0, 0, 340, 260).data.filter((value, i) => i % 4 === 1 && value > 2 && value < 253).length);
	expect(between).toBe(0);
});

test("Opacity: a stroke is see-through as a whole, the next one lies on it (D-071)", async ({ page }) => {
	await openJust(page);
	const opacity = page.locator('.just-slider[aria-label="Opacity"]');
	const green_at = (x, y) => page.evaluate(([x, y]) => main_ctx.getImageData(x, y, 1, 1).data[1], [x, y]);
	const near = async (at, expected) => { expect(Math.abs(await green_at(...at) - expected), `${at}`).toBeLessThan(4); };
	const cross = [[60, 100], [200, 100], [200, 60], [130, 60], [130, 160]];
	const pick = (id) => page.evaluate(async (id) => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id(id));
	}, id);
	await pick_brush(page, "circle", 20, "#000000");
	await expect(opacity).toHaveAttribute("data-tooltip", "Opacity: 100%");
	await opacity.fill("40");
	await stroke(page, cross);
	await near([80, 100], 153);
	await near([130, 100], 153); // where it crosses itself
	await near([300, 300], 255);
	await stroke(page, [[60, 100], [100, 100]]);
	await near([80, 100], 92);
	// The pencil too; the eraser takes away a part of what is there.
	await pick("TOOL_PENCIL");
	await stroke(page, [[60, 250], [200, 250]]);
	await near([100, 250], 153);
	await pick("TOOL_ERASER");
	await stroke(page, [[80, 100], [82, 100]]);
	await near([81, 100], 92 + (255 - 92) * 0.4);
	expect(await page.evaluate(() => Math.min(...main_ctx.getImageData(0, 0, 300, 300).data.filter((_, i) => i % 4 === 3)))).toBeGreaterThan(252);
	// Shapes have none.
	await pick("TOOL_RECTANGLE");
	await expect(opacity).toBeHidden();
	await expect(page.locator('.just-slider[aria-label="Size"]')).toBeVisible();
	await stroke(page, [[250, 200], [320, 260]]);
	expect(await green_at(251, 230)).toBeLessThan(4);
	// The Win98 UI paints as always, and Just remembers.
	const set_theme = (theme) => page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
	await set_theme("classic.css");
	await expect(page.locator(".tool.selected")).toBeVisible();
	await pick("TOOL_BRUSH");
	await stroke(page, [[60, 330], [200, 330]]);
	expect(await green_at(100, 330)).toBeLessThan(4);
	await set_theme("just-light.css");
	await expect(opacity).toHaveValue("40");
	await stroke(page, [[60, 300], [200, 300]]);
	await near([100, 300], 153);
});

test("the Win98 UI alone never loads Just's brush", async ({ page }) => {
	const loaded = [];
	page.on("request", (request) => { loaded.push(new URL(request.url()).pathname); });
	await openApp(page);
	expect(loaded.filter((path) => path.includes("/just/"))).toEqual([]);
});
