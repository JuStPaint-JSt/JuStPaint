// The quick ways to draw (audit of 2026-12-28) against the plain ones, which are kept here as the truth, over random
// input. Compared on the graphics card, enlarged 128 times: pixels that are read have Brave's noise in them (D-035).
/* global main_canvas, main_ctx, pointer:writable, pointer_previous:writable, pointer_start:writable, selected_colors, selection */
/* global stroke_size:writable, tool_transparent_mode:writable, transparency:writable */
/* exported pointer, pointer_previous, pointer_start, stroke_size, tool_transparent_mode */
import { test, expect } from "./fixtures.js";
import { openApp, openJust } from "./helpers.js";

const both = /** @type {const} */ ([["Win98", openApp], ["Just", openJust]]);

/** Puts what the tests need into the page, as `window.lab`. */
const prepare = (page) => page.evaluate(async () => {
	const { make_canvas } = await import("/src/helpers.js");
	const im = await import("/src/image-manipulation.js");
	const f = await import("/src/functions.js");
	/** The same numbers every time. */
	const make_random = (seed) => () => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return seed / 0x7fffffff;
	};
	/** The biggest difference of a channel, up to 1/128 (over black and over white: alpha counts too). */
	const difference = (a, b) => {
		if (a.width !== b.width || a.height !== b.height) {
			return Infinity;
		}
		let max = 0;
		for (const background of ["black", "white"]) {
			const [one, other] = [a, b].map((picture) => {
				const canvas = make_canvas(picture.width, picture.height);
				canvas.ctx.fillStyle = background;
				canvas.ctx.fillRect(0, 0, picture.width, picture.height);
				canvas.ctx.drawImage(picture, 0, 0);
				return canvas;
			});
			one.ctx.globalCompositeOperation = "difference";
			one.ctx.drawImage(other, 0, 0);
			one.ctx.globalCompositeOperation = "lighter";
			for (let i = 0; i < 7; i++) {
				one.ctx.drawImage(make_canvas(one), 0, 0);
			}
			const { data } = one.ctx.getImageData(0, 0, one.width, one.height);
			for (let i = 0; i < data.length; i++) {
				if (i % 4 < 3 && data[i] > max) {
					max = data[i];
				}
			}
		}
		return Math.round(max / 128 * 10) / 10;
	};
	/** A picture of rectangles over each other; a transparent one has holes and half see-through places. */
	const make_picture = (random, width, height, is_transparent) => {
		const canvas = make_canvas(width, height);
		const colors = ["#ffffff", "#c81e28", "#1e3cc8", "#f0dc28", ...(is_transparent ? ["rgba(20, 160, 60, 0.5)", "rgba(0, 0, 0, 0.004)", ""] : [])];
		canvas.ctx.fillStyle = "#ffffff";
		canvas.ctx.fillRect(0, 0, width, height);
		for (let i = 0; i < 40; i++) {
			const [x, y, w, h] = [random() * width, random() * height, random() * width / 2, random() * height / 2].map(Math.floor);
			canvas.ctx.clearRect(x, y, w, h);
			canvas.ctx.fillStyle = colors[Math.floor(random() * colors.length)] || "transparent";
			canvas.ctx.fillRect(x, y, w, h);
		}
		return canvas;
	};
	/** The app's picture becomes a copy of this one. */
	const show = (picture, is_transparent) => {
		f.deselect();
		f.resize_canvas_without_saving_dimensions(picture.width, picture.height);
		main_ctx.copy(picture);
		transparency = is_transparent;
		f.undoable({ name: "Test", icon: "p_blank.png" }, () => { });
	};
	/** How many pixels the app has read since. */
	const count_reads = () => {
		const { prototype } = CanvasRenderingContext2D;
		const { getImageData } = prototype;
		const count = { pixels: 0, stop: () => { prototype.getImageData = getImageData; } };
		prototype.getImageData = function (...args) {
			count.pixels += args[2] * args[3];
			return getImageData.apply(this, args);
		};
		return count;
	};
	/** Uses a tool as the pointer does, along points of the picture; `look` before the button is released. */
	const drag = (id, points, look) => {
		const tool = f.get_tool_by_id(id);
		f.select_tool(tool);
		pointer_start = pointer_previous = pointer = { ...points[0] };
		tool.pointerdown?.(main_ctx, pointer.x, pointer.y);
		for (const point of points) {
			pointer = { ...point };
			tool.paint?.(main_ctx, pointer.x, pointer.y);
			pointer_previous = pointer;
		}
		look?.(tool);
		tool.pointerup?.(main_ctx, pointer.x, pointer.y);
	};
	window.lab = { f, im, make_canvas, make_random, difference, make_picture, show, count_reads, drag };
});

for (const [family, open] of both) {
	test(`${family}: a free-form selection is cut out exactly, and nothing is read for it`, async ({ page }) => {
		await open(page);
		await prepare(page);
		const results = await page.evaluate(() => {
			const { im, make_canvas, make_random, difference, make_picture, show, count_reads, drag } = window.lab;
			const is_just = document.documentElement.dataset.uiFamily === "just";
			/** As it was: opaque wherever the selection has anything, from its pixels. */
			const shape_of = (canvas) => {
				const shape = make_canvas(canvas);
				const image_data = shape.ctx.getImageData(0, 0, shape.width, shape.height);
				image_data.data.forEach((value, i, data) => { data[i] = i % 4 === 3 ? value && 255 : 0; });
				shape.ctx.putImageData(image_data, 0, 0);
				return shape;
			};
			const results = [];
			const random = make_random(7);
			for (let n = 0; n < 16; n++) {
				const is_transparent = n % 2 === 1;
				show(make_picture(random, 200 + n * 7, 150 + n * 5, is_transparent), is_transparent);
				selected_colors.background = "#20a040";
				const before = make_canvas(main_canvas);
				const count = count_reads();
				const at = () => ({ x: Math.floor(random() * (main_canvas.width + 40)) - 20, y: Math.floor(random() * (main_canvas.height + 40)) - 20 });
				drag("TOOL_FREE_FORM_SELECT", Array.from({ length: 3 + n * 2 }, at));
				count.stop();
				const { x, y, source_canvas } = selection;
				before.ctx.globalCompositeOperation = "destination-out";
				before.ctx.drawImage(shape_of(source_canvas), x, y);
				before.ctx.globalCompositeOperation = "source-over";
				if (!is_transparent) {
					const filled = make_canvas(source_canvas);
					im.replace_colors_with_swatch(filled.ctx, is_just ? "#ffffff" : "#20a040");
					before.ctx.drawImage(filled, x, y);
				}
				results.push([difference(main_canvas, before), count.pixels]);
			}
			return results;
		});
		expect(results).toEqual(results.map(() => [0, 0]));
	});
}
