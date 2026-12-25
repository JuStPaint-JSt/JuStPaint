// The brushes of the Just UI: their edges, nibs and sizes (D-070) and the Opacity slider (D-071), as in Windows 11 Paint.
// App globals, read inside page.evaluate():
/* global airbrush_size:writable, brush_shape:writable, brush_size:writable, main_canvas, main_ctx, monochrome:writable, eraser_size:writable, pencil_size:writable, selected_colors, stroke_size:writable, undos */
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

/** An empty picture. */
const clear = (page, color = "white") => page.evaluate((color) => {
	main_ctx.fillStyle = color;
	main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
}, color);

test("Just: the edges of a stroke are soft; Win98: full pixels", async ({ page }) => {
	const line = [[60, 60], [100, 75], [180, 100], [300, 180]];
	await openJust(page);
	await pick_brush(page, "circle", 9);
	await stroke(page, line);
	const just = await count_colors(page);
	expect(just.red).toBeGreaterThan(500);
	expect(just.between).toBeGreaterThan(200);
	expect(just.see_through).toBe(0);
	// The same stroke in the Win98 UI covers about as much, without a pixel in between.
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await clear(page);
	await expect(page.locator(".tool.selected")).toBeVisible();
	await stroke(page, line);
	const win98 = await count_colors(page);
	expect(win98.between).toBe(0);
	expect(Math.abs(win98.red - just.red - just.between / 2) / win98.red).toBeLessThan(0.2);
});

/** How much of the brush's color (black) the pixels of a part of the picture have, in percent. */
const coverage = (page, x, y, width, height = width) => page.evaluate(([x, y, width, height]) => {
	const { data } = main_ctx.getImageData(x, y, width, height);
	return Array.from({ length: height }, (_, row) => Array.from({ length: width }, (_, column) => 100 - data[(row * width + column) * 4 + 1] / 2.55));
}, [x, y, width, height]);
/** (Brave adds a step or two of noise to what a page reads.) */
const expect_near = (actual, expected, name) => {
	const differences = actual.flatMap((row, y) => row.map((value, x) => Math.abs(value - expected[y][x])));
	expect(Math.max(...differences), name).toBeLessThan(1.5);
};

// The numbers are Windows 11 Paint's, from a picture saved there (D-070 Am. 1).
test("one click of the Brush: the edge of Windows 11 Paint's in every size", async ({ page }) => {
	await openJust(page);
	const corners = {
		1: [[0, 0], [0, 100]],
		3: [[20, 100], [100, 100]],
		10: [[0, 0, 0, 16.5, 45.9], [0, 0.8, 78.4, 100, 100], [0, 78.4, 100, 100, 100], [16.5, 100, 100, 100, 100], [45.9, 100, 100, 100, 100]],
		30: [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 20, 38.4, 48.6], [0, 0, 0, 0, 0, 0, 0, 0, 0, 38.4, 86.7, 100, 100, 100, 100]],
	};
	for (const [size, corner] of Object.entries(corners)) {
		await clear(page);
		await pick_brush(page, "circle", Number(size), "#000000");
		await stroke(page, [[100, 100]]);
		const at = 100 - Math.floor(Number(size) / 2) - (size === "1" ? 1 : 0);
		expect_near(await coverage(page, at, at, corner[0].length, corner.length), corner, `size ${size}`);
	}
	// Along a straight stroke of an even size: half a pixel at both sides.
	await clear(page);
	await pick_brush(page, "circle", 10, "#000000");
	await stroke(page, [[100, 100], [200, 100]]);
	expect_near(await coverage(page, 150, 94, 1, 12), [0, 50, 100, 100, 100, 100, 100, 100, 100, 100, 50, 0].map((value) => [value]), "stroke");
});

test("the Calligraphy brushes: a thin slanted line with full pixels, soft only at its ends", async ({ page }) => {
	await openJust(page);
	const click = [
		[0, 0, 0, 0, 0, 100, 78.4],
		[0, 0, 0, 0, 100, 100, 0],
		[0, 0, 0, 100, 100, 0, 0],
		[0, 0, 100, 100, 0, 0, 0],
		[0, 100, 100, 0, 0, 0, 0],
		[100, 100, 0, 0, 0, 0, 0],
		[78.4, 0, 0, 0, 0, 0, 0],
	];
	await pick_brush(page, "reverse_diagonal", 10, "#000000");
	await stroke(page, [[100, 100]]);
	expect_near(await coverage(page, 97, 97, 7), click, "/");
	await clear(page);
	await pick_brush(page, "diagonal", 10, "#000000");
	await stroke(page, [[100, 100]]);
	expect_near(await coverage(page, 97, 96, 7), click.toReversed(), "\\");
	// Moved down by 4 px: as in the picture from Windows 11 Paint, pixel by pixel.
	await clear(page);
	await pick_brush(page, "reverse_diagonal", 10, "#000000");
	await stroke(page, [[100, 100], [100, 102], [100, 104]]);
	expect_near(await coverage(page, 96, 96, 8, 11), [
		[0, 0, 0, 0, 0, 0, 0, 0.8],
		[0, 0, 0, 0, 0, 0, 100, 78.4],
		[0, 0, 0, 0, 0, 100, 100, 0.8],
		[0, 0, 0, 0, 100, 100, 100, 78.4],
		[0, 0, 0, 100, 100, 100, 100, 0],
		[0, 0, 100, 100, 100, 100, 0, 0],
		[0, 100, 100, 100, 100, 0, 0, 0],
		[100, 100, 100, 100, 0, 0, 0, 0],
		[78.4, 100, 100, 0, 0, 0, 0, 0],
		[100, 100, 0, 0, 0, 0, 0, 0],
		[78.4, 0, 0, 0, 0, 0, 0, 0],
	], "stroke");
	// The sides of a long stroke are sharp, unless it goes straight across the line; along it there are no gaps.
	for (const [shape, points] of [
		["diagonal", [[60, 60], [100, 75], [180, 100], [300, 180]]],
		["reverse_diagonal", [[60, 180], [100, 165], [180, 140], [300, 60]]],
	]) {
		await clear(page);
		await pick_brush(page, shape, 30);
		await stroke(page, points);
		const { red, between } = await count_colors(page);
		expect(red, shape).toBeGreaterThan(1500);
		expect(between, shape).toBeLessThan(30);
	}
	// (Nearly along it, in one quick move: no row is empty.)
	await clear(page);
	await pick_brush(page, "reverse_diagonal", 10, "#000000");
	await stroke(page, [[60, 250], [180, 135]]);
	const rows = await coverage(page, 50, 150, 200, 90);
	expect(Math.min(...rows.map((row) => row.filter((value) => value > 98).length))).toBeGreaterThanOrEqual(1);
});

test("a quick stroke of 1 px has no holes", async ({ page }) => {
	await openJust(page);
	for (const shape of ["circle", "diagonal", "reverse_diagonal"]) {
		await clear(page);
		await pick_brush(page, shape, 1, "#000000");
		await stroke(page, [[60, 60], [300, 90]]);
		await stroke(page, [[60, 160], [300, 101]]);
		for (const y of [55, 95]) {
			const rows = await coverage(page, 60, y, 240, y === 55 ? 38 : 70);
			const columns = rows[0].map((_, x) => rows.reduce((sum, row) => sum + Math.max(0, row[x] - 1.5), 0));
			expect(Math.min(...columns), shape).toBeGreaterThan(45);
		}
	}
});

test("the square brush of the Win98 UI stays a square in Just", async ({ page }) => {
	await openJust(page);
	await pick_brush(page, "square", 8);
	await stroke(page, [[100, 100]]);
	const { red, between } = await count_colors(page);
	expect([red, between]).toEqual([64, 0]);
});

test("Just: the pencil, the eraser, lines, curves and shapes have full pixels", async ({ page }) => {
	await openJust(page);
	const black_and_white = async (name) => {
		const { white, red, between } = await count_colors(page);
		expect(between, name).toBe(0);
		expect(Math.min(white, red), name).toBeGreaterThan(200);
	};
	for (const id of ["TOOL_PENCIL", "TOOL_ERASER", "TOOL_LINE", "TOOL_CURVE", "TOOL_ELLIPSE", "TOOL_ROUNDED_RECTANGLE", "TOOL_RECTANGLE"]) {
		await clear(page, id === "TOOL_ERASER" ? "#ff0000" : "white");
		await page.evaluate(async (id) => {
			const { get_tool_by_id, select_tool } = await import("/src/functions.js");
			select_tool(get_tool_by_id(id));
			pencil_size = eraser_size = stroke_size = 8;
			selected_colors.foreground = "#ff0000";
			return [pencil_size, eraser_size, stroke_size];
		}, id);
		await stroke(page, [[60, 60], [150, 90], [300, 180]]);
		if (id === "TOOL_CURVE") {
			// (It is bent twice.)
			await stroke(page, [[200, 60], [200, 40]]);
			await stroke(page, [[120, 160], [120, 200]]);
		}
		await page.keyboard.press("p"); // (puts down a shape that is still open)
		await black_and_white(id);
	}
});

test("the Airbrush sprays evenly in Just, as upstream in the Win98 UI", async ({ page }) => {
	await openJust(page);
	/** Where 400000 passes of a 20 px airbrush put their dots: how many in each column. */
	const spray = () => page.evaluate(async () => {
		const { get_tool_by_id } = await import("/src/functions.js");
		airbrush_size = 20;
		const columns = {};
		const ctx = { fillRect: (x) => { columns[x] = (columns[x] ?? 0) + 1; } };
		for (let i = 0; i < 400000; i++) { // (about 35000 dots in a column: chance alone makes no 5 %)
			get_tool_by_id("TOOL_AIRBRUSH").paint_mask(ctx, 0, 0);
		}
		return columns;
	});
	const just = await spray();
	expect(Object.keys(just).map(Number).toSorted((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i - 10));
	expect(just[0] / just[-1]).toBeCloseTo(1, 1);
	expect(just[0] / just[1]).toBeCloseTo(1, 1);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	const win98 = await spray();
	expect(win98[0] / win98[1]).toBeGreaterThan(1.8);
});

test("lowest sizes in Just: 4 px for the Airbrush, 1 px for the others", async ({ page }) => {
	await openJust(page);
	const slider = page.locator('.just-slider[aria-label="Size"]');
	const pick = (id) => page.evaluate(async (id) => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id(id));
	}, id);
	const size = () => slider.getAttribute("aria-valuetext");
	for (const [id, lowest] of [["TOOL_AIRBRUSH", "4px"], ["TOOL_BRUSH", "1px"], ["TOOL_PENCIL", "1px"], ["TOOL_ERASER", "1px"]]) {
		await pick(id);
		await slider.fill("1000");
		expect(await size()).toBe("248px");
		await slider.fill("0");
		expect(await size(), id).toBe(lowest);
		await slider.press("ArrowUp");
		await slider.press("ArrowDown");
		await slider.press("ArrowDown");
		expect(await size(), id).toBe(lowest);
		await slider.press("Home");
		expect(await size(), id).toBe(lowest);
		await slider.evaluate((input) => { input.blur(); });
		await page.keyboard.press("-");
		await page.keyboard.press("Control+-");
		expect(await size(), id).toBe(lowest);
	}
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await pick("TOOL_AIRBRUSH");
	expect(await page.evaluate(() => airbrush_size)).toBe(4);
	await page.keyboard.press("-");
	expect(await page.evaluate(() => airbrush_size)).toBe(3);
});

test("a slow stroke looks as a fast one: its pieces do not add up", async ({ page }) => {
	await openJust(page);
	for (const shape of ["circle", "diagonal"]) {
		await pick_brush(page, shape, 7);
		await stroke(page, [[60, 200], [220, 120]]);
		// (Compared in the page: every pixel of the picture would take most of a minute to get here.)
		await page.evaluate(() => { window.fast = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data; });
		await page.keyboard.press("Control+z");
		// Through whole pixels that are exactly on that line, there, back and there again.
		const slow = Array.from({ length: 81 }, (_, i) => [60 + 2 * i, 200 - i]);
		await stroke(page, [...slow, ...slow.toReversed().slice(1), ...slow.slice(1)]);
		expect(await page.evaluate(() => {
			const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
			return data.reduce((most, value, i) => Math.max(most, Math.abs(value - window.fast[i])), 0);
		}), shape).toBeLessThan(4);
		await page.keyboard.press("Control+z");
	}
});

test("a stroke looks the same while it is drawn and after, and Undo takes all of it back", async ({ page }) => {
	await openJust(page);
	const box = await page.locator(".main-canvas").boundingBox();
	// (Without the dot beside the Size slider, which goes away after a moment.)
	const shot = () => page.screenshot({ clip: { x: box.x, y: box.y, width: 320, height: 260 } });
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
	// The pencil too, with an opacity of its own; the eraser takes away a part of what is there.
	await pick("TOOL_PENCIL");
	await expect(opacity).toHaveValue("100");
	await opacity.fill("40");
	await stroke(page, [[60, 250], [200, 250]]);
	await near([100, 250], 153);
	await pick("TOOL_ERASER");
	await expect(opacity).toHaveValue("100");
	await opacity.fill("40");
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

test("Opacity: each tool keeps its own; at 0 % nothing is drawn, and there is nothing to undo (D-071)", async ({ page }) => {
	await openJust(page);
	const opacity = page.locator('.just-slider[aria-label="Opacity"]');
	const tools = { TOOL_BRUSH: "0", TOOL_PENCIL: "25", TOOL_AIRBRUSH: "50", TOOL_ERASER: "75" };
	const pick = (id) => page.evaluate(async (id) => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id(id));
	}, id);
	for (const [id, value] of Object.entries(tools)) {
		await pick(id);
		await expect(opacity).toHaveValue("100");
		await opacity.fill(value);
	}
	for (const [id, value] of Object.entries(tools)) {
		await pick(id);
		await expect(opacity).toHaveValue(value);
		await expect(opacity).toHaveAttribute("data-tooltip", `Opacity: ${value}%`);
	}
	// 0 %, with the eraser and a see-through color too: they would take away what is there.
	const before = await canvasSample(page, 1);
	const steps = await page.evaluate(() => undos.length);
	for (const [id, color] of [["TOOL_BRUSH", "#ff0000"], ["TOOL_BRUSH", "rgba(0, 0, 255, 0.5)"], ["TOOL_ERASER", "#ff0000"]]) {
		await pick(id);
		await page.evaluate((color) => { selected_colors.foreground = color; }, color);
		await opacity.fill("0");
		await stroke(page, [[60, 60], [150, 110], [300, 200]]);
	}
	expect(maxDifference(before, await canvasSample(page, 1))).toBeLessThan(4);
	expect(await page.evaluate(() => undos.length)).toBe(steps);
	await opacity.fill("100");
	await stroke(page, [[60, 60], [150, 110]]);
	expect(await page.evaluate(() => undos.length)).toBe(steps + 1);
});

test("the Win98 UI alone never loads Just's brush", async ({ page }) => {
	const loaded = [];
	page.on("request", (request) => { loaded.push(new URL(request.url()).pathname); });
	await openApp(page);
	expect(loaded.filter((path) => path.includes("/just/"))).toEqual([]);
});
