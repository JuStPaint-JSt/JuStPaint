// The brushes with a texture in the Just UI (D-078): Oil brush, Crayon, Marker, Natural pencil, Watercolor brush.
// App globals, read inside page.evaluate():
/* global airbrush_size, brush_shape, brush_size:writable, main_canvas, main_ctx, monochrome:writable, undos */
/* exported monochrome */
import { test, expect } from "./fixtures.js";
import { openApp, openJust } from "./helpers.js";

const NAMES = ["Oil brush", "Crayon", "Marker", "Natural pencil", "Watercolor brush"];

const pick = async (page, name) => {
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: new RegExp(`^${name}$`) }).click();
};
const open = async (page) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(1); });
};
/** Draws a stroke through points of the picture (at 100 %). */
async function stroke(page, points) {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	const at = (point) => [x + point[0] + 0.5, y + point[1] + 0.5];
	await page.mouse.move(...at(points[0]));
	await page.mouse.down();
	for (const point of points.slice(1)) {
		await page.mouse.move(...at(point), { steps: 6 });
	}
	await page.mouse.up();
}
/** What is not white: its box, and how many pixels are how dark (0 to 100). */
const look = (page) => page.evaluate(() => {
	const { width, height } = main_canvas;
	const { data } = main_ctx.getImageData(0, 0, width, height);
	const box = [Infinity, Infinity, -1, -1];
	const counts = {};
	for (let i = 0; i < data.length; i += 4) {
		// (Brave adds a step or two of noise to what a page reads.)
		if (data[i] < 250) {
			const x = i / 4 % width;
			const y = Math.floor(i / 4 / width);
			box[0] = Math.min(box[0], x);
			box[1] = Math.min(box[1], y);
			box[2] = Math.max(box[2], x);
			box[3] = Math.max(box[3], y);
			const dark = Math.round((255 - data[i]) / 2.55);
			counts[dark] = (counts[dark] ?? 0) + 1;
		}
	}
	return { box: box[2] < 0 ? null : box, counts };
});
const share = (counts, from, to) => {
	const all = Object.values(counts).reduce((sum, count) => sum + count, 0);
	return Object.entries(counts).filter(([dark]) => Number(dark) >= from && Number(dark) <= to).reduce((sum, [, count]) => sum + count, 0) / all;
};

test("Marker: a flat 75 %, cut straight at both ends; where two strokes cross it adds up", async ({ page }) => {
	await open(page);
	await pick(page, "Marker");
	await stroke(page, [[60, 80], [260, 80]]);
	const { box, counts } = await look(page);
	expect(box).toEqual([60, 65, 259, 94]);
	expect(share(counts, 74, 77)).toBe(1);
	await stroke(page, [[160, 40], [160, 140]]);
	const both = await look(page);
	expect(both.box).toEqual([60, 40, 259, 139]);
	expect(both.counts[94] ?? both.counts[93]).toBeGreaterThan(600); // (30 x 30, the noise aside)
	expect(share(both.counts, 74, 77) + share(both.counts, 92, 95)).toBe(1);
});

test("a ribbon has no seams: neither gaps nor pixels painted twice along a curve", async ({ page }) => {
	await open(page);
	await pick(page, "Marker");
	const wave = Array.from({ length: 30 }, (_, i) => [60 + i * 14, Math.round(150 + 60 * Math.sin(i / 29 * 2 * Math.PI))]);
	await stroke(page, wave);
	const { counts } = await look(page);
	expect(share(counts, 74, 77)).toBeGreaterThan(0.995);
	// No white inside: every column of the wave is one piece from top to bottom.
	const gaps = await page.evaluate(() => {
		let gaps = 0;
		for (let x = 90; x < 440; x++) {
			const { data } = main_ctx.getImageData(x, 0, 1, main_canvas.height);
			const rows = Array.from({ length: main_canvas.height }, (_, y) => y).filter((y) => data[y * 4] < 200);
			gaps += rows[rows.length - 1] - rows[0] + 1 - rows.length;
		}
		return gaps;
	});
	expect(gaps).toBe(0);
});

test("a trembling hand leaves no stripes, whatever the size, on a line and in a tight bend", async ({ page }) => {
	await open(page);
	const twice = await page.evaluate(async () => {
		const { Ribbon } = await import("/src/just/just-ribbon.js");
		let seed = 7;
		const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
		const results = {};
		for (const size of [10, 30, 80, 248]) {
			for (const radius of [1e9, size * 2, size * 0.7]) {
				const [width, height] = [1500, 1100];
				const coverage = new Uint8Array(width * height);
				let [x, y, angle] = [300, 500, 0];
				const at = () => ({ x: Math.round(x + (random() - 0.5) * 2), y: Math.round(y + (random() - 0.5) * 2) });
				const ribbon = new Ribbon("marker", size, at());
				for (let done = 0; done < Math.min(900, radius * 2.5); done += 2) {
					x += Math.cos(angle) * 2;
					y += Math.sin(angle) * 2;
					angle += 2 / radius;
					ribbon.move(coverage, width, height, at());
				}
				ribbon.end(coverage, width, height);
				results[`${size} px, radius ${radius}`] = coverage.filter((value) => value > 200).length / coverage.filter((value) => value).length;
			}
		}
		return results;
	});
	expect(Object.entries(twice).filter(([, share]) => share > 0.001)).toEqual([]);
});

test("each covers as much as in Windows 11 Paint, the same every time, and undo takes it away", async ({ page }) => {
	await open(page);
	/** Mean darkness of a 30 px stroke's inner part, read there; ours may differ by 10. */
	const PAINT = { "Oil brush": 86, "Crayon": 43, "Marker": 75, "Natural pencil": 30, "Watercolor brush": 50 };
	for (const name of NAMES) {
		await pick(page, name);
		await page.evaluate(() => { brush_size = 30; });
		const inner = [];
		for (let i = 0; i < 2; i++) {
			await stroke(page, [[40, 80], [440, 80]]);
			inner.push(await page.evaluate(() => {
				const { data } = main_ctx.getImageData(200, 65, 200, 30);
				return data.filter((_, i) => i % 4 === 0).reduce((sum, value) => sum + (255 - value) / 2.55, 0) / 6000;
			}));
			expect(await page.evaluate(() => undos.length), name).toBe(1);
			await page.keyboard.press("Control+z");
			expect((await look(page)).box, name).toBe(null);
		}
		expect(Math.abs(inner[0] - PAINT[name]), `${name}: ${inner}`).toBeLessThan(10);
		expect(Math.abs(inner[0] - inner[1]), name).toBeLessThan(0.5);
	}
});

test("Oil and Watercolor fade out past the end; a click draws nothing and leaves no step", async ({ page }) => {
	await open(page);
	for (const name of NAMES) {
		await pick(page, name);
		await stroke(page, [[100, 100]]);
		expect((await look(page)).box, name).toBe(null);
		expect(await page.evaluate(() => undos.length), name).toBe(0);
	}
	for (const [name, end] of [["Oil brush", 314], ["Watercolor brush", 314], ["Crayon", 299]]) {
		await pick(page, name);
		await stroke(page, [[100, 100], [300, 100]]);
		const { box } = await look(page);
		expect(Math.abs(box[2] - end), `${name}: ${box}`).toBeLessThanOrEqual(2);
		await page.keyboard.press("Control+z");
	}
	// Back and forth: a new piece at the turn, nothing twisted; all within the ribbon's width.
	await pick(page, "Marker");
	await stroke(page, [[100, 100], [300, 100], [100, 100]]);
	expect((await look(page)).box).toEqual([100, 85, 299, 114]);
});

for (const [ui, start, sizes] of [["Just, as Windows 11 Paint", openJust, [3, 8]], ["the Win98 UI, as before", openApp, [4, 9]]]) {
	test(`the sizes of the Brush and the Airbrush at the start: ${ui}`, async ({ page }) => {
		await start(page);
		expect(await page.evaluate(() => [brush_size, airbrush_size])).toEqual(sizes);
	});
}

test("the Win98 UI has its own starting sizes also after Just, and Just its own again", async ({ page }) => {
	await openJust(page);
	const sizes = () => page.evaluate(() => [brush_size, airbrush_size]);
	const theme = async (theme, there) => {
		await page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
		await expect(page.locator(there)).toBeVisible();
	};
	await theme("classic.css", ".tool.selected");
	expect(await sizes()).toEqual([4, 9]);
	await theme("just-light.css", ".just-toolbar");
	expect(await sizes()).toEqual([3, 8]);
	// (A size that was chosen stays.)
	await page.evaluate(() => { brush_size = 20; });
	await theme("classic.css", ".tool.selected");
	expect(await sizes()).toEqual([20, 9]);
});

test("every brush keeps a size and an Opacity of its own; the smallest is 4 px, of the Natural pencil 1", async ({ page }) => {
	await open(page);
	const size = page.locator(".just-side input").first();
	const opacity = page.locator(".just-side .just-opacity-card input");
	const start = await page.evaluate(() => brush_size);
	const now = () => page.evaluate(() => [brush_shape, brush_size]);
	await pick(page, "Oil brush");
	expect(await now()).toEqual(["oil", 30]);
	await size.focus();
	await page.keyboard.press("ArrowUp");
	await opacity.fill("40");
	await pick(page, "Natural pencil");
	expect(await now()).toEqual(["natural_pencil", 4]);
	await expect(opacity).toHaveValue("100");
	await size.focus();
	await page.keyboard.press("Home");
	expect((await now())[1]).toBe(1);
	await pick(page, "Crayon");
	expect(await now()).toEqual(["crayon", 30]);
	await size.focus();
	await page.keyboard.press("Home");
	expect((await now())[1]).toBe(4);
	await pick(page, "Brush");
	expect(await now()).toEqual(["circle", start]);
	await pick(page, "Oil brush");
	expect(await now()).toEqual(["oil", 31]);
	await expect(opacity).toHaveValue("40");
	await stroke(page, [[100, 100], [300, 100]]);
	const { counts } = await look(page);
	expect(Math.max(...Object.keys(counts).map(Number))).toBeLessThanOrEqual(41);
});

test("the Windows 98 interface and a black and white picture have the round Brush instead", async ({ page }) => {
	await open(page);
	await pick(page, "Crayon");
	await page.evaluate(() => { monochrome = true; });
	await stroke(page, [[100, 100], [300, 100]]);
	const { counts } = await look(page);
	expect(share(counts, 98, 100)).toBe(1);
	await page.evaluate(async () => {
		monochrome = false;
		(await import("/src/theme.js")).set_theme("classic.css");
	});
	await expect(page.locator(".tool.selected")).toHaveAttribute("title", "Brush");
	expect(await page.evaluate(() => brush_shape)).toBe("circle");
});
