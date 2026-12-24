// The drawing tools and image commands in the engine, the same in both interfaces: what they
// read from the picture, what they leave behind, and what happens when they are interrupted.
// (App globals, read inside page.evaluate(); one is only written here.)
// eslint-disable-next-line no-unused-vars
/* global $status_size, current_history_node, helper_layer, magnification, main_canvas, main_ctx, selected_colors, selected_tool, selection, textbox, transparency:writable */
import { test, expect } from "./fixtures.js";
import { clickOnCanvas, dragOnCanvas, openApp, openJust, selectTool } from "./helpers.js";

const TOOLS = ["Free-Form Select", "Select", "Eraser/Color Eraser", "Fill With Color", "Pick Color", "Magnifier", "Pencil", "Brush",
	"Airbrush", "Text", "Line", "Curve", "Rectangle", "Polygon", "Ellipse", "Rounded Rectangle"];

/** Many colors, one part transparent. */
const paint_colors = (page) => page.evaluate(() => {
	for (let y = 0; y < main_canvas.height; y += 7) {
		for (let x = 0; x < main_canvas.width; x += 11) {
			main_ctx.fillStyle = `rgb(${(x * 13 + y) % 256}, ${(y * 31) % 256}, ${(x + y * 5) % 256})`;
			main_ctx.fillRect(x, y, 11, 7);
		}
	}
	main_ctx.clearRect(150, 60, 60, 40);
});

const from_canvas = async (page, x, y) => {
	const box = await page.locator(".main-canvas").boundingBox();
	return /** @type {[number, number]} */ ([box.x + x, box.y + y]);
};

/** How many dark pixels there are in the left and in the right half of the picture. */
const dark_pixels = (page) => page.evaluate(() => {
	const { width, height } = main_canvas;
	const { data } = main_ctx.getImageData(0, 0, width, height);
	const halves = [0, 0];
	for (let i = 0; i < data.length; i += 4) {
		if (data[i] < 100 && data[i + 3] > 200) {
			halves[(i / 4) % width < width / 2 ? 0 : 1]++;
		}
	}
	return halves;
});

// WHY: on a big picture the first read after anything was drawn takes as long as reading
// all of it (D-063), so each of these tools began with a freeze.
test("the tools read the picture only through small copies of it", async ({ page }) => {
	await page.addInitScript(() => {
		window.direct_reads = [];
		const { getImageData } = CanvasRenderingContext2D.prototype;
		CanvasRenderingContext2D.prototype.getImageData = function (...args) {
			if (this.canvas.classList.contains("main-canvas")) {
				window.direct_reads.push(new Error().stack.split("\n").slice(2, 4).join(" "));
			}
			return getImageData.apply(this, args);
		};
	});
	await openApp(page);
	const start = await from_canvas(page, 60, 60);
	const end = await from_canvas(page, 200, 160);
	for (const tool of TOOLS) {
		await selectTool(page, tool);
		await page.mouse.move(...start);
		for (const button of ["left", "right"]) {
			await page.mouse.down({ button });
			await page.mouse.move(...end, { steps: 2 });
			await page.mouse.up({ button });
		}
	}
	expect(await page.evaluate(() => window.direct_reads)).toEqual([]);
});

test("the free-form path shows the picture's colors inverted, on exactly its pixels", async ({ page }) => {
	await openApp(page);
	await paint_colors(page);
	await selectTool(page, "Free-Form Select");
	await page.mouse.move(...await from_canvas(page, 40, 50));
	await page.mouse.down();
	for (const [x, y] of [[90, 52], [190, 80], [170, 130], [60, 140], [-20, 90]]) {
		await page.mouse.move(...await from_canvas(page, x, y), { steps: 2 });
	}
	const result = await page.evaluate(async () => {
		const { bresenham_line } = await import("/src/image-manipulation.js");
		const { points, preview_canvas } = selected_tool;
		const { width, height } = main_canvas;
		const path = new Set();
		points.forEach((point, i) => {
			const from = points[Math.max(0, i - 1)];
			bresenham_line(from.x, from.y, point.x, point.y, (x, y) => {
				for (const [px, py] of [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]]) {
					if (px >= 0 && py >= 0 && px < width && py < height) {
						path.add(py * width + px);
					}
				}
			});
		});
		const shown = preview_canvas.getContext("2d").getImageData(0, 0, width, height).data;
		const picture = main_ctx.getImageData(0, 0, width, height).data;
		const wrong = { place: 0, color: 0 };
		for (let i = 0; i < width * height; i++) {
			if (shown[i * 4 + 3] !== (path.has(i) ? 255 : 0)) {
				wrong.place++;
			} else if (path.has(i) && [0, 1, 2].some((c) => Math.abs(shown[i * 4 + c] - (255 - picture[i * 4 + c])) > 2)) {
				wrong.color++;
			}
		}
		return { wrong, long_enough: path.size > 500 };
	});
	await page.mouse.up();
	expect(result).toEqual({ wrong: { place: 0, color: 0 }, long_enough: true });
});

test("the Magnifier's frame shows the picture's colors inverted, 1 pixel wide", async ({ page }) => {
	await openApp(page);
	await paint_colors(page);
	await selectTool(page, "Magnifier");
	await page.mouse.move(...await from_canvas(page, 150, 90));
	await page.mouse.move(...await from_canvas(page, 160, 90));
	const frame = () => page.evaluate(() => {
		if (!helper_layer) {
			return null;
		}
		const { canvas, x, y } = helper_layer;
		const shown = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
		const picture = main_ctx.getImageData(x, y, canvas.width, canvas.height).data;
		const xs = [], ys = [];
		let wrong = 0, count = 0;
		for (let i = 0; i < shown.length; i += 4) {
			if (shown[i + 3]) {
				count++;
				xs.push((i / 4) % canvas.width);
				ys.push(Math.floor(i / 4 / canvas.width));
				if (shown[i + 3] !== 255 || [0, 1, 2].some((c) => Math.abs(shown[i + c] - (255 - picture[i + c])) > 2)) {
					wrong++;
				}
			}
		}
		const width = Math.max(...xs) - Math.min(...xs) + 1;
		const height = Math.max(...ys) - Math.min(...ys) + 1;
		return { wrong, border_only: count === 2 * (width + height) - 4, big_enough: width > 50 && height > 50 };
	});
	await expect.poll(frame).toEqual({ wrong: 0, border_only: true, big_enough: true });
});

for (const [name, open, pick] of /** @type {const} */ ([["Win98", openApp, (page) => selectTool(page, "Pick Color")],
	["Just", openJust, (page) => page.locator('.just-toolbar [data-tooltip="Color picker"]').click()]])) {
	test(`${name}: the picked color is exact, whatever the browser does to pixels that are read (D-063)`, async ({ page }) => {
		await open(page);
		const colors = ["0,0,0", "255,255,255", "1,2,3", "254,127,128", "12,200,77", "99,98,97", "0,128,255", "31,63,127", "240,15,16", "5,250,5"];
		await page.evaluate((colors) => colors.forEach((color, i) => {
			main_ctx.fillStyle = `rgb(${color})`;
			main_ctx.fillRect(40 + i * 5, 40, 1, 1); // (single pixels, white around them)
		}), colors);
		const scale = await page.evaluate(() => magnification);
		const picked = [];
		for (let i = 0; i < colors.length; i++) {
			await pick(page);
			await page.mouse.click(...await from_canvas(page, (40.5 + i * 5) * scale, 40.5 * scale));
			picked.push(await page.evaluate(() => selected_colors.foreground));
		}
		expect(picked).toEqual(colors.map((color) => `rgba(${color},1)`));
	});
}

test("an image command keeps the text that is being typed and the polygon that is being drawn", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Text");
	await dragOnCanvas(page, [0.05, 0.1], [0.4, 0.4]);
	await page.keyboard.type("MMMM");
	const flip = () => page.evaluate(async () => { (await import("/src/image-manipulation.js")).flip_horizontal(); });
	await flip();
	expect(await page.evaluate(() => textbox)).toBeNull();
	const [left, right] = await dark_pixels(page);
	expect(left).toBe(0);
	expect(right).toBeGreaterThan(100);

	await page.evaluate(() => { main_ctx.fillStyle = "white"; main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height); });
	await selectTool(page, "Polygon");
	await dragOnCanvas(page, [0.05, 0.1], [0.4, 0.1]);
	await clickOnCanvas(page, [0.4, 0.6]);
	await flip();
	const polygon = await dark_pixels(page);
	expect(polygon[0]).toBe(0);
	expect(polygon[1]).toBeGreaterThan(100);
});

test("the size in the status bar goes away with the finished polygon", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Polygon");
	const size = () => page.evaluate(() => $status_size.text());
	await dragOnCanvas(page, [0.1, 0.1], [0.4, 0.1]);
	expect(await size()).toMatch(/^\d+x\d+$/);
	await clickOnCanvas(page, [0.4, 0.4]);
	await clickOnCanvas(page, [0.1, 0.1]); // (closes it)
	expect(await size()).toBe("");
});

test("Just: a tool's key does nothing while something is being drawn", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-group-tools .just-button[aria-label="Pencil"]').click();
	await page.mouse.move(...await from_canvas(page, 60, 60));
	await page.mouse.down();
	await page.mouse.move(...await from_canvas(page, 120, 90), { steps: 3 });
	await page.keyboard.press("t");
	const tool = () => page.evaluate(() => selected_tool.id);
	expect(await tool()).toBe("TOOL_PENCIL");
	await page.mouse.up();
	expect(await page.evaluate(() => textbox)).toBeFalsy();
	await page.keyboard.press("t");
	expect(await tool()).toBe("TOOL_TEXT");
});

test("a selection that goes away while its handle is dragged leaves no frame and no step", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Select");
	await dragOnCanvas(page, [0.1, 0.1], [0.4, 0.4]);
	const handles = await page.locator(".selection .handle").evaluateAll((els) => els.map((el) => {
		const { x, y, width, height } = el.getBoundingClientRect();
		return [x + width / 2, y + height / 2];
	}));
	const [x, y] = handles.reduce((a, b) => (b[0] + b[1] > a[0] + a[1] ? b : a)); // (the bottom right one)
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 30, y + 30, { steps: 3 });
	await expect(page.locator(".resize-ghost")).toHaveCount(1);
	await page.keyboard.press("Delete");
	await page.mouse.move(x + 60, y + 60, { steps: 3 });
	await expect(page.locator(".resize-ghost")).toHaveCount(0);
	const name = await page.evaluate(() => current_history_node.name);
	await page.mouse.up();
	expect(await page.evaluate(() => [selection, current_history_node.name])).toEqual([null, name]);
});

test("a rotation by any angle keeps the opacity", async ({ page }) => {
	await openApp(page);
	const alpha = await page.evaluate(async () => {
		transparency = true; // (the corners stay empty)
		main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
		main_ctx.fillStyle = "rgba(255, 0, 0, 0.5)";
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
		(await import("/src/image-manipulation.js")).rotate(Math.PI / 6);
		return main_ctx.getImageData(main_canvas.width / 2, main_canvas.height / 2, 1, 1).data[3];
	});
	expect(alpha).toBe(128);
});

test("selections, text boxes and picks of a tool leave nothing listening", async ({ page }) => {
	await openApp(page);
	const listeners = () => page.evaluate(() => Object.values($._data(window, "events")).reduce((sum, { length }) => sum + length, 0));
	const use = async (times) => {
		for (let i = 0; i < times; i++) {
			for (const tool of ["Select", "Free-Form Select", "Text"]) {
				await selectTool(page, tool);
				await dragOnCanvas(page, [0.1, 0.1], [0.4, 0.4]);
			}
			await selectTool(page, "Brush");
			await selectTool(page, "Rectangle");
		}
	};
	await use(1);
	const after_one = await listeners();
	await use(4);
	expect(await listeners()).toBe(after_one);
});
