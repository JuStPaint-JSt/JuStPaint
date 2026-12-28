// The quick ways to draw (audit of 2026-12-28) against the plain ones, which are kept here as the truth, over random
// input. Compared on the graphics card, enlarged 128 times: pixels that are read have Brave's noise in them (D-035).
/* global current_history_node, main_canvas, main_ctx, pointer:writable, pointer_previous:writable, pointer_start:writable, selected_colors, selection */
/* global brush_size:writable, eraser_size:writable, get_tool_by_id, pencil_size:writable, stroke_size:writable, tool_transparent_mode:writable, transparency:writable, undos, update_fill_and_stroke_colors_and_lineWidth */
/* exported brush_size, eraser_size, pencil_size, pointer, pointer_previous, pointer_start, stroke_size, tool_transparent_mode, transparency */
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
		const tool = typeof id === "string" ? f.get_tool_by_id(id) : id;
		f.select_tool(tool);
		pointer_start = pointer_previous = pointer = { ...points[0] };
		update_fill_and_stroke_colors_and_lineWidth(tool);
		tool.pointerdown?.(main_ctx, pointer.x, pointer.y);
		for (const point of points) {
			pointer = { ...point };
			update_fill_and_stroke_colors_and_lineWidth(tool);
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

test("what the tools use to look at the picture and to cut things out is given back at once", async ({ page }) => {
	// Every canvas of the page, and how much of them is still there.
	await page.addInitScript(() => {
		window.canvases = [];
		const { createElement } = Document.prototype;
		Document.prototype.createElement = function (...args) {
			const element = createElement.apply(this, args);
			if (element instanceof HTMLCanvasElement) {
				window.canvases.push(element);
			}
			return element;
		};
	});
	await openJust(page);
	await prepare(page);
	const left = await page.evaluate(() => {
		const { f, make_random, make_picture, show, drag } = window.lab;
		const random = make_random(3);
		const points = [{ x: 20, y: 30 }, { x: 350, y: 60 }, { x: 300, y: 280 }, { x: 40, y: 250 }];
		/** Canvas pixels that stay after `action`, but for those the app itself still has. */
		const measure = (action) => {
			window.canvases = [];
			action();
			const { left_out, source_canvas, image, canvas } = selection ?? {};
			const kept = new Set([left_out, source_canvas, image, canvas]);
			[...undos, current_history_node].forEach(({ picture }) => { kept.add(picture.image); });
			return window.canvases.filter((canvas) => !kept.has(canvas) && !canvas.isConnected && canvas.width * canvas.height > 100).map(({ width, height }) => `${width}x${height}`);
		};
		const fresh = () => { show(make_picture(random, 400, 300, false), false); };
		const results = {};
		fresh();
		drag("TOOL_FREE_FORM_SELECT", points); // (the canvas polygons are drawn on stays for 10 s)
		fresh();
		results.fill = measure(() => { drag("TOOL_FILL", [{ x: 200, y: 150 }]); });
		results.invert = measure(() => { f.image_invert_colors(); });
		fresh();
		tool_transparent_mode = true;
		selected_colors.background = "#c81e28";
		results.free_form = measure(() => { drag("TOOL_FREE_FORM_SELECT", points); });
		results.transparent = measure(() => {
			for (const on of [false, true]) {
				tool_transparent_mode = on;
				$(window).trigger("option-changed");
			}
		});
		results.nudge = measure(() => { selection.nudge(3, 4); });
		f.deselect();
		tool_transparent_mode = false;
		return results;
	});
	expect(left).toEqual({ fill: [], invert: [], free_form: [], transparent: [], nudge: [] });
});

test("a round brush has the same pixels on its small canvas as on upstream's, twice as wide", async ({ page }) => {
	await openApp(page);
	await prepare(page);
	const wrong = await page.evaluate(() => {
		const { im, make_canvas, difference } = window.lab;
		const wrong = [];
		for (let size = 1; size <= 500; size += size < 130 ? 1 : 23) {
			const wide = Math.ceil(size * 2.1 / 2) * 2;
			const [stamped, upstream] = [make_canvas(wide + 10, wide + 10), make_canvas(wide, wide)];
			im.stamp_brush_canvas(stamped.ctx, wide / 2 + 5, wide / 2 + 5, "circle", size);
			im.render_brush(upstream.ctx, "circle", size);
			const placed = make_canvas(wide + 10, wide + 10);
			placed.ctx.drawImage(upstream, 5, 5);
			if (difference(stamped, placed) !== 0 || difference(placed, make_canvas(wide + 10, wide + 10)) === 0) {
				wrong.push(size);
			}
		}
		return wrong;
	});
	expect(wrong).toEqual([]);
});

test("Invert color with transparency: every color and alpha as channel by channel", async ({ page }) => {
	await openApp(page);
	await prepare(page);
	const wrong = await page.evaluate(() => {
		const { im, make_random } = window.lab;
		const random = make_random(11);
		// (Not on real canvases: those round the colors of see-through pixels, and Brave adds its noise.)
		const picture = new ImageData(Uint8ClampedArray.from({ length: 4 * 70 * 50 }, () => Math.floor(random() * 256)), 70, 50);
		const expected = picture.data.map((value, i) => (i % 4 === 3 ? value : 255 - value));
		let written = null;
		const canvas = document.createElement("canvas"); // (empty: not opaque)
		im.invert_rgb({ canvas, getImageData: () => picture }, { putImageData: (image_data) => { written = image_data.data; } });
		return written.filter((value, i) => value !== expected[i]).length;
	});
	expect(wrong).toBe(0);
});

test("a color within 1 is found and replaced as channel by channel", async ({ page }) => {
	await openApp(page);
	await prepare(page);
	const wrong = await page.evaluate(() => {
		const { im, make_random } = window.lab;
		const random = make_random(13);
		const wrong = [];
		for (let n = 0; n < 200; n++) {
			// Colors near this one, and at both ends of a channel.
			const [from, to] = [0, 1].map(() => Array.from({ length: 4 }, () => [0, 1, 127, 128, 254, 255, Math.floor(random() * 256)][Math.floor(random() * 7)]));
			const picture = new Uint8ClampedArray(4 * 40 * 30).map((_, i) => from[i % 4] + Math.floor(random() * (n % 2 ? 3 : 5)) - (n % 2 ? 1 : 2));
			const has_color = (i) => from.every((value, channel) => Math.abs(picture[i - i % 4 + channel] - value) <= 1);
			const [mask, replaced] = [picture, picture].map((data) => new ImageData(data.slice(), 40, 30));
			im.mask_color(mask, from);
			im.replace_color_globally(replaced, from, to);
			picture.forEach((value, i) => {
				if ((i % 4 === 3 && mask.data[i] !== (has_color(i) ? 255 : 0)) || replaced.data[i] !== (has_color(i) && from.join() !== to.join() ? to[i % 4] : value)) {
					wrong.push([n, i]);
				}
			});
		}
		return wrong;
	});
	expect(wrong).toEqual([]);
});

for (const [family, open] of both) {
	test(`${family}: a shape on the canvas kept from the one before is as on a new one, and all of it is in its box`, async ({ page }) => {
		await open(page);
		await prepare(page);
		const { wrong, canvases, shapes } = await page.evaluate(async () => {
			const { f, make_canvas, make_random, difference, make_picture, show, drag } = window.lab;
			const { tools } = await import("/src/tools.js");
			const is_just = document.documentElement.dataset.uiFamily === "just";
			/** @type {Tool[]} */
			let all = tools.filter((tool) => tool.shape);
			let textures = { stroke: "", fill: "" };
			let open_shape = null;
			if (is_just) {
				const { path_shapes, load_shape_textures } = await import("/src/just/just-shapes.js");
				await load_shape_textures();
				({ shape_textures: textures } = await import("/src/just/just-ribbon.js"));
				open_shape = await import("/src/just/just-open-shape.js");
				all = [...all, ...path_shapes.map(({ tool }) => tool)];
			}
			const names = ["", "", "oil", "watercolor", "crayon", "natural_pencil", "marker"];
			const random = make_random(17);
			const pick = (list) => list[Math.floor(random() * list.length)];
			const [wrong, canvases] = [[], new Set()];
			show(make_picture(random, 360, 300, false), false);
			// (Each tool in turn, twice; the one before has left other colors, sizes and places.)
			for (const [n, tool] of [...all, ...all].entries()) {
				stroke_size = pick([1, 2, 3, 5, 8, 21, 60]);
				[tool.$options.stroke, tool.$options.fill] = tool.stroke_only ? [true, false] : pick([[true, false], [true, true], [false, true]]);
				[selected_colors.foreground, selected_colors.background] = [pick(["#000000", "#c81e28", "rgba(30, 60, 200, 0.5)"]), pick(["#20a040", "#ffcc00"])];
				Object.assign(textures, { stroke: is_just ? pick(names) : "", fill: is_just ? pick(names) : "" });
				const at = () => ({ x: Math.floor(random() * 440) - 40, y: Math.floor(random() * 380) - 40 });
				const points = Array.from({ length: 4 }, at);
				const [first, last] = [points[0], points[3]];
				f.deselect();
				f.select_tool(tools[0]); // (puts down the shape before)
				const expected = make_canvas(main_canvas);
				const before = make_canvas(main_canvas);
				drag(tool, points, () => {
					canvases.add(tool.shape_canvas);
					// The plain way: a new canvas, all of it.
					const { shape_canvas, shape_points } = tool;
					tool.shape_canvas = make_canvas(main_canvas.width, main_canvas.height);
					tool.shape_points = [];
					tool.draw_shape([first, last]);
					expected.ctx.drawImage(tool.shape_canvas, 0, 0);
					Object.assign(tool, { shape_canvas, shape_points });
				});
				const label = `${n} ${tool.id} ${stroke_size} ${JSON.stringify([textures, tool.$options.stroke, tool.$options.fill, first, last])}`;
				if (difference(main_canvas, expected) !== 0) {
					wrong.push(label);
				}
				if (is_just && open_shape.has_open_shape()) {
					for (const [key, altKey] of [["ArrowRight", false], ["ArrowDown", false], ["ArrowLeft", true], ["ArrowDown", true]]) {
						open_shape.handle_open_shape_key({ key, altKey, ctrlKey: false, metaKey: false, shiftKey: false, target: document.body });
					}
				}
				f.undo();
				if (difference(main_canvas, before) !== 0) {
					wrong.push(`${label}: undone`);
				}
				f.redo();
			}
			return { wrong, canvases: canvases.size, shapes: all.length };
		});
		expect(wrong).toEqual([]);
		expect(canvases).toBe(1);
		expect(shapes).toBe(family === "Just" ? 21 : 4);
	});
}

for (const layered of [false, true]) {
	test(`a stroke below 100 % uses the same scratch canvases from frame to frame${layered ? ", with layers" : ""}`, async ({ page }) => {
		// Counts the canvases that get another size, and with it other memory.
		await page.addInitScript(() => {
			window.resized = 0;
			for (const side of ["width", "height"]) {
				const { get, set } = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
				Object.defineProperty(HTMLCanvasElement.prototype, side, {
					get,
					set(value) {
						window.resized += Number(this.isConnected || this.width * this.height > 1);
						set.call(this, value);
					},
				});
			}
		});
		await openJust(page);
		await page.evaluate(async (layered) => {
			const { change_layers, get_tool_by_id, resize_canvas_without_saving_dimensions, select_tool, set_magnification } = await import("/src/functions.js");
			const { empty_picture } = await import("/src/picture-snapshots.js");
			resize_canvas_without_saving_dimensions(3000, 2000);
			if (layered) {
				change_layers("New layer", (layers) => ({ ...layers, list: [...layers.list, { picture: empty_picture(3000, 2000), hidden: false }], active: 1 }));
			}
			set_magnification(0.3);
			select_tool(get_tool_by_id("TOOL_BRUSH"));
		}, layered);
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		const move = async (i) => {
			await page.mouse.move(x + 100 + i * 9, y + 200 + Math.round(60 * Math.sin(i / 5)));
			await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
		};
		await move(0);
		await page.mouse.down();
		await move(1);
		await move(2);
		await page.evaluate(() => { window.resized = 0; });
		for (let i = 3; i < 33; i++) {
			await move(i);
		}
		const resized = await page.evaluate(() => window.resized);
		await page.mouse.up();
		// (It was three canvases of another size in nearly every frame; now and then the next step is needed.)
		expect(resized).toBeLessThanOrEqual(12);
	});
}

for (const [family, open, zoom] of /** @type {const} */ ([["Win98", openApp, 1], ["Just", openJust, 1], ["Just", openJust, 0.5]])) {
	test(`${family} at ${zoom * 100} %: the pointer over the picture draws nothing with a tool that shows nothing`, async ({ page }) => {
		await open(page);
		await page.evaluate(async (zoom) => {
			const { select_tool, set_magnification } = await import("/src/functions.js");
			set_magnification(zoom);
			window.draws = 0;
			const { prototype } = CanvasRenderingContext2D;
			for (const name of ["clearRect", "fillRect", "strokeRect", "drawImage", "fill", "stroke", "putImageData"]) {
				const original = prototype[name];
				prototype[name] = function (...args) {
					window.draws++;
					return original.apply(this, args);
				};
			}
			window.pick = (id) => { select_tool(get_tool_by_id(id)); };
			/** Whether anything lies over the picture. */
			window.is_covered = () => {
				const canvas = document.querySelector(".helper-layer canvas");
				return Boolean(canvas) && canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 3 && value > 2);
			};
		}, zoom);
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		const frames = () => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))); }));
		const hover = async (from) => {
			for (let i = 0; i < 5; i++) {
				await page.mouse.move(x + from + i * 9, y + 60 + i * 5);
				await frames();
			}
		};
		const drawn = {};
		for (const id of ["TOOL_BRUSH", "TOOL_PENCIL", "TOOL_ERASER", "TOOL_AIRBRUSH", "TOOL_FILL", "TOOL_PICK_COLOR", "TOOL_SELECT", "TOOL_FREE_FORM_SELECT", "TOOL_TEXT", "TOOL_LINE", "TOOL_CURVE", "TOOL_POLYGON", "TOOL_ELLIPSE"]) {
			await page.evaluate((id) => { window.pick(id); }, id);
			await hover(50); // (what the tool before has shown goes away)
			await page.evaluate(() => { window.draws = 0; });
			await hover(60);
			drawn[id] = await page.evaluate(() => window.draws > 0);
			if (zoom === 1) { // (else the picture's own preview shows it: just-preview.js)
				expect(await page.evaluate(() => window.is_covered()), id).toBe(drawn[id]);
			}
		}
		expect(Object.keys(drawn).filter((id) => drawn[id])).toEqual(["TOOL_BRUSH", "TOOL_ERASER"]);
		if (zoom === 1) {
			// While something is drawn it shows, and the layer is empty again after that.
			for (const id of ["TOOL_PENCIL", "TOOL_ELLIPSE"]) {
				await page.evaluate((id) => { window.pick(id); }, id);
				await page.mouse.move(x + 40, y + 40);
				await page.mouse.down();
				await page.mouse.move(x + 90, y + 80);
				await frames();
				expect(await page.evaluate(() => window.is_covered()), id).toBe(true);
				await page.mouse.up();
				await frames();
				expect(await page.evaluate(() => window.is_covered()), id).toBe(false);
			}
		}
	});
}

for (const zoom of [0.3, 0.42, 0.7]) {
	test(`Just at ${zoom * 100} %: a finished stroke is drawn alone, and looks as if all of the picture was`, async ({ page }) => {
		await openJust(page);
		await prepare(page);
		await page.evaluate((zoom) => {
			const { f, make_canvas, make_random, make_picture, show, difference } = window.lab;
			show(make_picture(make_random(23), 1400, 1000, true), true);
			f.set_magnification(zoom);
			$(window).triggerHandler("session-update");
			// How much is averaged for the smallest zooms: each time all of the canvas that is drawn.
			window.averaged = 0;
			const { prototype } = CanvasRenderingContext2D;
			const { drawImage } = prototype;
			prototype.drawImage = function (image, ...args) {
				if (this.imageSmoothingQuality === "high" && this.imageSmoothingEnabled && this.canvas.className === "just-canvas-preview") {
					window.averaged = Math.max(window.averaged, image.width * image.height);
				}
				return drawImage.call(this, image, ...args);
			};
			const frames = () => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))); });
			/** How far what is shown is from the same drawn anew, all of it. */
			window.compare = async () => {
				await frames();
				const preview = document.querySelector(".just-canvas-preview");
				const shown = make_canvas(preview);
				$(window).triggerHandler("session-update");
				await frames();
				return difference(shown, preview);
			};
			window.frames_shown = frames;
		}, zoom);
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		const off = [];
		const averaged = [];
		for (const [i, [id, size, color]] of [["TOOL_BRUSH", 30, "#c81e28"], ["TOOL_PENCIL", 9, "#1e3cc8"], ["TOOL_ERASER", 40, "#000000"], ["TOOL_BRUSH", 60, "rgba(20, 160, 60, 0.5)"]].entries()) {
			await page.evaluate(([id, size, color]) => {
				window.lab.f.select_tool(get_tool_by_id(id));
				brush_size = pencil_size = eraser_size = size;
				selected_colors.foreground = color;
				$(window).trigger("option-changed");
			}, [id, size, color]);
			await page.mouse.move(x + 60 + i * 20, y + 60);
			await page.evaluate(() => window.frames_shown());
			await page.mouse.down();
			await page.mouse.move(x + 140, y + 90 + i * 30, { steps: 6 });
			await page.evaluate(() => window.frames_shown().then(() => { window.averaged = 0; }));
			await page.mouse.up();
			await page.evaluate(() => window.frames_shown());
			averaged.push(await page.evaluate(() => window.averaged));
			off.push(await page.evaluate(() => window.compare()));
		}
		for (const step of ["undo", "undo", "redo"]) {
			await page.evaluate((step) => { window.lab.f[step](); }, step);
			off.push(await page.evaluate(() => window.compare()));
		}
		expect(Math.max(...off)).toBeLessThanOrEqual(4); // (of 255: the levels of a part and of the whole are rounded apart, D-055)
		expect(Math.max(...averaged)).toBeLessThan(700 * 500 / 2); // (all of it is 700 x 500)
	});
}
