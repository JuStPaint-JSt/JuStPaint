// Fill and Invert color against upstream's code (D-063), which is kept here as the
// truth. The pictures are made from known pixels and compared on the graphics card,
// enlarged 128 times: pixels read back have Brave's noise in them (D-035).
/* global current_history_node, main_canvas, main_ctx */
import { test, expect } from "./fixtures.js";
import { openApp } from "./helpers.js";

/** Puts what the tests need into the page, as `window.lab`. */
const openLab = async (page) => {
	await openApp(page);
	await page.evaluate(async () => {
		const { make_canvas } = await import("/src/helpers.js");
		const im = await import("/src/image-manipulation.js");
		const { make_monochrome_pattern, resize_canvas_without_saving_dimensions } = await import("/src/functions.js");

		/** The same numbers every time. */
		const make_random = (seed) => () => {
			seed = (seed * 1103515245 + 12345) & 0x7fffffff;
			return seed / 0x7fffffff;
		};
		const put = (image_data) => {
			const canvas = make_canvas(image_data.width, image_data.height);
			canvas.ctx.putImageData(image_data, 0, 0);
			return canvas;
		};
		/** Upstream's flood fill (jspaint 1.1.0, draw_fill_separately), over an array. */
		const upstream_area = ({ data, width, height }, start_x, start_y, tolerance) => {
			const mask = new Uint8Array(width * height);
			const pixels = new Uint32Array(data.buffer);
			const channels = (i) => [...data.slice(i * 4, i * 4 + 4)];
			const from = channels(start_y * width + start_x);
			const known = new Map(); // (there are only a few colors)
			const matches = (i) => {
				if (!known.has(pixels[i])) {
					const off = channels(i).map((value, channel) => Math.abs(value - from[channel]));
					known.set(pixels[i], tolerance ? Math.hypot(...off) <= tolerance * 5.1 : Math.max(...off) <= 1);
				}
				return known.get(pixels[i]);
			};
			const should_fill_at = (i) => !mask[i] && matches(i);
			const stack = [[start_x, start_y]];
			while (stack.length) {
				const [x, top] = stack.pop();
				let y = top;
				while (y >= 0 && should_fill_at(y * width + x)) {
					y--;
				}
				let reach_left = false;
				let reach_right = false;
				while (++y < height && should_fill_at(y * width + x)) {
					mask[y * width + x] = 1;
					if (x > 0) {
						const open = should_fill_at(y * width + x - 1);
						if (open && !reach_left) {
							stack.push([x - 1, y]);
						}
						reach_left = open;
					}
					if (x < width - 1) {
						const open = should_fill_at(y * width + x + 1);
						if (open && !reach_right) {
							stack.push([x + 1, y]);
						}
						reach_right = open;
					}
				}
			}
			return mask;
		};
		/** The biggest difference of a channel, up to 1/128 (over black and over white: alpha counts too). */
		const difference = (a, b) => {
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
		/** Rectangles and lines over each other, in a few colors that are far apart. */
		const make_picture = (random, width, height, colors) => {
			const image_data = new ImageData(width, height);
			const pixels = new Uint32Array(image_data.data.buffer);
			const values = colors.map((color) => new Uint32Array(new Uint8ClampedArray(color).buffer)[0]);
			pixels.fill(values[0]);
			for (let n = 0; n < 60; n++) {
				const value = values[Math.floor(random() * values.length)];
				const thin = random() < 0.5;
				const w = Math.ceil(random() * (thin && random() < 0.5 ? 3 : width / 2));
				const h = Math.ceil(random() * (thin ? 3 : height / 2));
				const x = Math.floor(random() * (width - w));
				const y = Math.floor(random() * (height - h));
				for (let row = y; row < y + h; row++) {
					pixels.fill(value, row * width + x, row * width + x + w);
				}
			}
			return image_data;
		};
		const show = (image_data) => {
			resize_canvas_without_saving_dimensions(image_data.width, image_data.height);
			main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
			main_ctx.putImageData(image_data, 0, 0);
		};
		window.lab = { make_canvas, im, make_monochrome_pattern, make_random, put, upstream_area, difference, make_picture, show };
	});
};

const OPAQUE = [[255, 255, 255, 255], [0, 0, 0, 255], [200, 30, 40, 255], [30, 60, 200, 255], [240, 220, 40, 255]];
const TRANSPARENT = [[0, 0, 0, 0], [255, 255, 255, 255], [200, 30, 40, 255], [30, 60, 200, 255], [0, 0, 0, 255]];

for (const [kind, colors] of [["opaque", OPAQUE], ["transparent", TRANSPARENT]]) {
	// (Fill looks at 2048x2048 pixels first: a small picture, and longer ones than that.)
	for (const [width, height] of [[300, 200], [2500, 400], [400, 2500]]) {
		test(`Fill: the same pixels as upstream's, ${width}x${height}, ${kind} (D-063)`, async ({ page }) => {
			await openLab(page);
			const result = await page.evaluate(([colors, width, height]) => {
				const { make_canvas, im, make_monochrome_pattern, make_random, put, upstream_area, difference, make_picture, show } = window.lab;
				const random = make_random(width + colors[0][3]);
				const wrong = [];
				const tried = { part: 0, whole: 0, everywhere: 0 };
				const reads = [];
				const { getImageData } = main_ctx;
				main_ctx.getImageData = (...args) => {
					reads.push(args);
					return getImageData.apply(main_ctx, args);
				};
				for (let n = 0; n < (width * height > 1e5 ? 24 : 60); n++) {
					const picture = make_picture(random, width, height, colors);
					const [x, y] = [Math.floor(random() * width), Math.floor(random() * height)];
					// (Between two distances of the colors: noise in what is read decides nothing.)
					const tolerance = [0, 0, 12, 60][n % 4];
					const swatch = ["#12ab34", "rgba(40, 90, 200, 0.5)", make_monochrome_pattern(0.4), "rgba(0, 0, 0, 0)", "#ffffff"][n % 5];
					const everywhere = n % 6 === 5;
					show(picture);
					reads.length = 0;
					im.set_fill_tolerance(everywhere ? 0 : tolerance);
					const box = everywhere ? im.draw_noncontiguous_fill(main_ctx, x, y, swatch) : im.draw_fill(main_ctx, x + 0.4, y + 0.4, swatch);
					im.set_fill_tolerance(0);
					tried[everywhere ? "everywhere" : reads.length ? "whole" : "part"] += 1;

					let mask;
					if (everywhere) {
						const pixels = new Uint32Array(picture.data.buffer);
						mask = Uint8Array.from(pixels, (pixel) => (pixel === pixels[y * width + x] ? 1 : 0));
					} else {
						mask = upstream_area(picture, x, y, tolerance);
					}
					// The truth: the area cut out, and in its place the color or pattern.
					const cut = new ImageData(width, height);
					const cut_pixels = new Uint32Array(cut.data.buffer);
					const picture_pixels = new Uint32Array(picture.data.buffer);
					const edges = { x1: width, y1: height, x2: 0, y2: 0 };
					mask.forEach((is_in, i) => {
						if (is_in) {
							cut_pixels[i] = 0xffffffff;
							picture_pixels[i] = 0;
							const [column, row] = [i % width, Math.floor(i / width)];
							edges.x1 = Math.min(edges.x1, column);
							edges.x2 = Math.max(edges.x2, column + 1);
							edges.y1 = Math.min(edges.y1, row);
							edges.y2 = Math.max(edges.y2, row + 1);
						}
					});
					const paint = put(cut);
					paint.ctx.globalCompositeOperation = "source-in";
					paint.ctx.fillStyle = swatch;
					paint.ctx.fillRect(0, 0, width, height);
					const expected = put(picture);
					expected.ctx.drawImage(paint, 0, 0);
					const off = difference(make_canvas(main_canvas), expected);
					if (off >= 1 || JSON.stringify(box) !== JSON.stringify(edges)) {
						wrong.push({ n, off, x, y, tolerance, box, edges });
					}
				}
				delete main_ctx.getImageData;
				return { wrong, tried };
			}, [colors, width, height]);
			expect(result.wrong).toEqual([]);
			expect(result.tried.everywhere).toBeGreaterThan(0);
			expect(result.tried.part).toBeGreaterThan(0);
			if (Math.max(width, height) > 2048) {
				expect(result.tried.whole).toBeGreaterThan(0);
			}
		});
	}
}

test("Fill: a small area reads and keeps only a part of a big picture (D-063, D-047)", async ({ page }) => {
	await openLab(page);
	const result = await page.evaluate(async () => {
		const { make_canvas, difference } = window.lab;
		const { resize_canvas_without_saving_dimensions, select_tool, get_tool_by_id, undo } = await import("/src/functions.js");
		resize_canvas_without_saving_dimensions(3000, 2000);
		main_ctx.fillStyle = "white";
		main_ctx.fillRect(0, 0, 3000, 2000);
		main_ctx.fillStyle = "black";
		main_ctx.fillRect(2700, 1700, 220, 220);
		main_ctx.fillStyle = "yellow";
		main_ctx.fillRect(2710, 1710, 200, 200);
		(await import("/src/functions.js")).undoable({ name: "Test", icon: null });
		const before = make_canvas(main_canvas);
		let pixels = 0;
		const { getImageData } = main_ctx;
		main_ctx.getImageData = (...args) => {
			pixels += args[2] * args[3];
			return getImageData.apply(main_ctx, args);
		};
		select_tool(get_tool_by_id("TOOL_FILL"));
		get_tool_by_id("TOOL_FILL").pointerdown(main_ctx, 2800, 1800);
		delete main_ctx.getImageData;
		const { image, x, y, base } = current_history_node.picture;
		const kept = { x, y, width: image.width, height: image.height, over_another: base !== null };
		const filled = difference(before, main_canvas);
		undo();
		return { pixels, kept, filled, after_undo: difference(before, main_canvas) };
	});
	expect(result.pixels).toBe(0); // (a part is read through a canvas of its own)
	expect(result.kept).toEqual({ x: 2710, y: 1710, width: 200, height: 200, over_another: true });
	expect(result.filled).toBeGreaterThan(1);
	expect(result.after_undo).toBeLessThan(1);
});

test("Invert color: exact, and one pixel that is not opaque is enough to keep transparency (D-063)", async ({ page }) => {
	await openLab(page);
	const result = await page.evaluate(() => {
		const { im, make_random, make_canvas, put, difference } = window.lab;
		const random = make_random(5);
		const [width, height] = [1500, 1100];
		const picture = new ImageData(width, height);
		const pixels = new Uint32Array(picture.data.buffer);
		for (let i = 0; i < pixels.length; i++) {
			pixels[i] = Math.floor(random() * 2 ** 24) | 0xff000000;
		}
		const inverted = () => new ImageData(picture.data.map((value, i) => (i % 4 === 3 ? value : 255 - value)), width, height);
		const run = () => {
			const source = put(picture);
			const other = make_canvas(width, height);
			let read = 0;
			const { getImageData } = source.ctx;
			source.ctx.getImageData = (...args) => {
				read += args[2] * args[3];
				return getImageData.apply(source.ctx, args);
			};
			im.invert_rgb(source.ctx, other.ctx);
			const off = difference(other, put(inverted()));
			im.invert_rgb(source.ctx); // (in place)
			return { off, off_in_place: difference(source, put(inverted())), read };
		};
		const results = { opaque: run() };
		// (In the corners of the pieces that are looked at, and where they overlap.)
		for (const [name, x, y, alpha] of [["first", 0, 0, 0], ["last", width - 1, height - 1, 0], ["edge", 1023, 1024, 254], ["inside", 1200, 700, 128]]) {
			const i = (y * width + x) * 4 + 3;
			picture.data[i] = alpha;
			results[name] = run();
			picture.data[i] = 255;
		}
		return results;
	});
	expect(result.opaque).toEqual({ off: 0, off_in_place: 0, read: 0 });
	for (const name of ["first", "last", "edge", "inside"]) {
		// (The pixels are read: Brave's noise is in the result, as before.)
		expect(result[name].off, name).toBeLessThanOrEqual(2);
		expect(result[name].read, name).toBeGreaterThan(0);
	}
});

test("Fill: the background of a big picture is read once, an empty one is just painted (D-063 Am. 4)", async ({ page }) => {
	await openLab(page);
	const result = await page.evaluate(async () => {
		const { make_canvas, difference, im } = window.lab;
		const { resize_canvas_without_saving_dimensions } = await import("/src/functions.js");
		resize_canvas_without_saving_dimensions(3000, 2600);
		const { prototype } = CanvasRenderingContext2D;
		const { getImageData, putImageData } = prototype;
		const count = { read: 0, written: 0 };
		prototype.getImageData = function (...args) {
			count.read += args[2] * args[3];
			return getImageData.apply(this, args);
		};
		prototype.putImageData = function (...args) {
			count.written += 1;
			return putImageData.apply(this, args);
		};
		const fill = (draw) => {
			main_ctx.fillStyle = "white";
			main_ctx.fillRect(0, 0, 3000, 2600);
			draw();
			count.read = 0;
			count.written = 0;
			im.draw_fill(main_ctx, 1500, 1300, "rgb(0, 40, 90)");
			return { ...count };
		};
		const empty = fill(() => {});
		const expected = make_canvas(3000, 2600);
		expected.ctx.fillStyle = "rgb(0, 40, 90)";
		expected.ctx.fillRect(0, 0, 3000, 2600);
		const off = difference(make_canvas(main_canvas), expected);
		const with_a_box = fill(() => {
			main_ctx.fillStyle = "red";
			main_ctx.fillRect(100, 100, 300, 300);
		});
		Object.assign(prototype, { getImageData, putImageData });
		return { empty, with_a_box, off };
	});
	const once = 3000 * 2600 + 3000 + 2600; // (and two lines through the point)
	expect(result.empty.read).toBeLessThanOrEqual(once);
	expect(result.with_a_box.read).toBeLessThanOrEqual(once);
	expect(result.empty.written).toBe(0);
	expect(result.off).toBeLessThan(1);
});
