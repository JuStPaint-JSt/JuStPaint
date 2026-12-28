// Ways to lose a drawing, or a part of it, without a word: found by the audit before 2.1.
/* global current_history_node, file_name, main_canvas, main_ctx, saved, selected_colors, selection, tool_transparent_mode:writable, transparency:writable */
/* exported tool_transparent_mode, transparency */
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { openApp, openJust } from "./helpers.js";

const both = /** @type {const} */ ([["Win98", openApp], ["Just", openJust]]);
/** In picture pixels, at 100 %. */
async function drag(page, points) {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(x + points[0][0] + 0.5, y + points[0][1] + 0.5);
	await page.mouse.down();
	for (const point of points.slice(1)) {
		await page.mouse.move(x + point[0] + 0.5, y + point[1] + 0.5, { steps: 4 });
	}
	await page.mouse.up();
}
/** A white picture with a red block of 60 x 40 at 80, 70; Color 2 is that red. */
const prepare = (page, tool = "TOOL_SELECT") => page.evaluate(async (tool) => {
	const { get_tool_by_id, select_tool, set_magnification, undoable } = await import("/src/functions.js");
	set_magnification(1);
	undoable({ name: "Red" }, () => {
		main_ctx.fillStyle = "#ff0000";
		main_ctx.fillRect(80, 70, 60, 40);
	});
	Object.assign(selected_colors, { foreground: "#000000", background: "#ff0000" });
	$(window).trigger("option-changed");
	select_tool(get_tool_by_id(tool));
}, tool);
/** How many pixels of the picture are red, and how many are not opaque. */
const count = (page) => page.evaluate(() => {
	const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
	let [red, see_through] = [0, 0];
	for (let i = 0; i < data.length; i += 4) {
		red += Number(data[i] > 250 && data[i + 1] < 5 && data[i + 3] > 250);
		see_through += Number(data[i + 3] < 250);
	}
	return { red, see_through };
});

test("a 16 color bitmap with an odd width, and other kinds of BMP, are read whole", async ({ page }) => {
	await openApp(page);
	const result = await page.evaluate(async () => {
		const { read_image_file, write_image_file } = await import("/src/functions.js");
		const { make_canvas } = await import("/src/helpers.js");
		const read = (blob) => new Promise((resolve, reject) => {
			read_image_file(blob, (error, info) => (error ? reject(error) : resolve(make_canvas(info.image ?? info.image_data))));
		});
		const picture = make_canvas(61, 43);
		picture.ctx.fillStyle = "blue";
		picture.ctx.fillRect(0, 0, 61, 43);
		const four_bits = await read(await new Promise((resolve) => { write_image_file(picture, "image/x-bmp-4bpp", resolve); }));
		// 32 bits with alpha (as ImageMagick writes them): two opaque red pixels, one half transparent green one.
		const header = new DataView(new ArrayBuffer(14 + 108 + 12));
		[[0, 0x4d42, 2], [2, 134, 4], [10, 122, 4], [14, 108, 4], [18, 3, 4], [22, 1, 4], [26, 1, 2], [28, 32, 2], [30, 3, 4], [34, 12, 4],
			[54, 0x00ff0000, 4], [58, 0x0000ff00, 4], [62, 0x000000ff, 4], [66, 0xff000000, 4], [122, 0xffff0000, 4], [126, 0xffff0000, 4], [130, 0x8000ff00, 4]].forEach(([at, value, bytes]) => { header[bytes === 2 ? "setUint16" : "setUint32"](at, value, true); });
		const alpha = await read(new Blob([header.buffer]));
		const look = (canvas, x, y) => [...canvas.ctx.getImageData(x, y, 1, 1).data].map((value) => Math.round(value / 64));
		return { size: [four_bits.width, four_bits.height], corners: [look(four_bits, 0, 0), look(four_bits, 60, 0), look(four_bits, 0, 42), look(four_bits, 60, 42)], alpha: [look(alpha, 0, 0), look(alpha, 1, 0)] };
	});
	expect(result).toEqual({ size: [61, 43], corners: Array(4).fill([0, 0, 4, 4]), alpha: Array(2).fill([4, 0, 0, 4]) });
});

/** Transparent selection on or off. */
const leave_out = (page, on) => page.evaluate((on) => {
	tool_transparent_mode = on;
	$(window).trigger("option-changed");
}, on);

test("a tiled TIFF with a predictor is read where the tile is as wide as the picture, else refused", async ({ page }) => {
	await openApp(page);
	const read = (tile_width) => page.evaluate(async (tile_width) => {
		const { read_image_file } = await import("/src/functions.js");
		const { make_canvas } = await import("/src/helpers.js");
		const [width, height, start] = [32, 16, 8];
		const entries = [[256, width], [257, height], [258, 8], [259, 1], [262, 1], [277, 1], [317, 2], [322, tile_width], [323, height], [324, 200], [325, tile_width * height]];
		const bytes = new Uint8Array(200 + width * height).fill(2, 200); // (each pixel 2 lighter than the one before)
		const view = new DataView(bytes.buffer);
		view.setUint32(0, 0x49492a00);
		view.setUint32(4, start, true);
		view.setUint16(start, entries.length, true);
		entries.forEach(([tag, value], i) => {
			const at = start + 2 + i * 12;
			view.setUint16(at, tag, true);
			view.setUint16(at + 2, 4, true);
			view.setUint32(at + 4, 1, true);
			view.setUint32(at + 8, value, true);
		});
		return new Promise((resolve) => {
			read_image_file(new Blob([bytes]), (error, info) => {
				resolve(error ? "refused" : [0, 1, 31].map((x) => make_canvas(info.image ?? info.image_data).ctx.getImageData(x, 9, 1, 1).data[0]));
			});
		});
	}, tile_width);
	const values = await read(32);
	expect(values.length).toBe(3);
	[2, 4, 64].forEach((value, i) => { expect(Math.abs(values[i] - value)).toBeLessThan(3); }); // (Brave's noise)
	expect(await read(16)).toBe("refused");
});

test("where nothing can be stored the first start says so", async ({ page, guard }) => {
	guard.allowErrors.push(/SecurityError|local storage/);
	await page.addInitScript(() => {
		IDBFactory.prototype.open = () => { throw new DOMException("No", "SecurityError"); };
	});
	await openApp(page);
	await expect(page.locator(".window:visible", { hasText: "local storage" })).toHaveCount(1);
});

test("Undo and History know whether the picture was transparent before Make Opaque", async ({ page }) => {
	await openApp(page);
	const seen = await page.evaluate(async () => {
		const { apply_transparency, go_to_history_node, undo, undoable } = await import("/src/functions.js");
		transparency = true;
		apply_transparency();
		const node = (name, change = () => { }) => { undoable({ name }, change); return current_history_node; };
		const hole = node("Hole", () => { main_ctx.clearRect(0, 0, 50, 50); });
		const line = node("Line");
		const marquee = node("Select");
		marquee.soft = true;
		transparency = false;
		apply_transparency();
		const opaque = current_history_node;
		const after = node("After");
		const at = (state) => { go_to_history_node(state); return transparency; };
		const jumps = [at(hole), at(after), at(line), at(opaque), at(marquee), at(after)];
		undo();
		undo();
		// Chosen again, without a step: it stays, also after a step and its undo.
		const undone = transparency;
		go_to_history_node(after);
		transparency = true;
		apply_transparency();
		node("More");
		undo();
		return { jumps, undone, chosen: transparency };
	});
	expect(seen).toEqual({ jumps: [true, false, true, false, true, false], undone: true, chosen: true });
});

test("Just: a transparent selection leaves half see-through pixels as they are, and no ghost of them", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	await page.evaluate(() => {
		transparency = true;
		main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
		main_ctx.fillStyle = "rgba(0, 0, 255, 0.5)";
		main_ctx.fillRect(80, 70, 30, 40);
		main_ctx.fillStyle = "#ff0000";
		main_ctx.fillRect(110, 70, 30, 40);
	});
	const alpha_at = (...points) => page.evaluate((points) => points.map(([x, y]) => main_ctx.getImageData(x, y, 1, 1).data[3]), points);
	const [half] = await alpha_at([90, 90]);
	await leave_out(page, true);
	for (let i = 0; i < 3; i++) {
		await drag(page, [[60, 60], [159, 129]]);
		await page.keyboard.press("Enter");
	}
	expect(await alpha_at([90, 90], [120, 90])).toEqual([half, 255]);
	await drag(page, [[60, 60], [159, 129]]);
	await drag(page, [[90, 90], [290, 90]]);
	expect(await alpha_at([90, 90], [120, 90])).toEqual([0, 0]);
	await page.keyboard.press("Enter");
	expect(await alpha_at([290, 90], [320, 90])).toEqual([half, 0]);
});

test("Just: what a transparent selection leaves out, and the option turned off, is in the history as it was", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	const red = async () => (await count(page)).red;
	const stroke_and_undo = async () => {
		await page.keyboard.press("p");
		await drag(page, [[20, 200], [60, 200]]);
		await page.keyboard.press("Control+z");
	};
	// Turned off while it is selected, then deleted.
	await leave_out(page, true);
	await drag(page, [[60, 60], [159, 129]]);
	await leave_out(page, false);
	await page.keyboard.press("Delete");
	expect(await red()).toBe(0);
	await stroke_and_undo();
	expect(await red(), "deleted").toBe(0);
	await page.keyboard.press("Control+z");
	expect(await red()).toBe(2400);
	// Deleted while a handle is held.
	await prepare(page);
	await leave_out(page, true);
	await drag(page, [[60, 60], [159, 129]]);
	const handle = await page.locator(".selection > .grab-region").last().boundingBox();
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
	await page.mouse.down();
	await page.mouse.move(handle.x + 60, handle.y + 60, { steps: 4 });
	await page.keyboard.press("Delete");
	await page.mouse.up();
	expect(await red()).toBe(0);
	await stroke_and_undo();
	expect(await red(), "deleted, the button down").toBe(0);
});

test("Just: a selection that comes back with Redo knows that nothing has happened to it", async ({ page }) => {
	await openJust(page);
	const red = async () => (await count(page)).red;
	const again = async (options) => {
		await page.keyboard.press("Enter");
		await page.evaluate(() => {
			main_ctx.fillStyle = "#ffffff";
			main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
		});
		await prepare(page);
		await leave_out(page, options[0]);
		await drag(page, [[60, 60], [159, 129]]);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+y");
		await expect(page.locator(".selection")).toHaveCount(1);
		await leave_out(page, options[1]);
	};
	await again([true, true]);
	await drag(page, [[100, 90], [300, 200]]);
	expect(await red(), "moved").toBe(0);
	await again([true, false]);
	await drag(page, [[100, 90], [300, 200]]);
	await page.keyboard.press("Enter");
	expect(await red(), "the option off, moved").toBe(2400);
	await again([false, true]);
	await page.keyboard.press("Enter");
	expect(await red(), "the option on, put down").toBe(2400);
});

test("Just: Ctrl and a drag copy a transparent selection; the original loses what is left out, as in Paint", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	await page.evaluate(() => { main_ctx.fillStyle = "#0000ff"; main_ctx.fillRect(100, 80, 10, 10); });
	await leave_out(page, true);
	await drag(page, [[60, 60], [159, 129]]);
	await page.keyboard.down("Control");
	await drag(page, [[105, 85], [305, 185]]);
	await page.keyboard.up("Control");
	await page.keyboard.press("Enter");
	expect((await count(page)).red).toBe(0);
	expect(await page.evaluate(() => [[105, 85], [305, 185], [285, 185]].map(([x, y]) => [...main_ctx.getImageData(x, y, 1, 1).data].map((n) => Math.round(n / 255)).join("")))).toEqual(["0011", "0011", "1111"]); // (blue, blue, white)
});

for (const [name, open] of both) {
	test(`${name}: a stroke made while the file is being written stays, and is not taken for saved`, async ({ page }) => {
		await open(page);
		await prepare(page, "TOOL_PENCIL");
		await page.evaluate(async () => {
			const { systemHooks } = window;
			const { undoable, file_save_as } = await import("/src/functions.js");
			// (Until it is written: on a busy computer the Worker that packs it takes a while, D-086.)
			await new Promise((done) => {
				systemHooks.showSaveFileDialog = async ({ getBlob, savedCallbackUnreliable }) => {
					const blob = await getBlob("image/png");
					undoable({ name: "Meanwhile" }, () => { main_ctx.fillRect(0, 0, 20, 20); });
					savedCallbackUnreliable({ newFileName: "a.png", newFileFormatID: "image/png", newBlob: blob });
					done();
				};
				file_save_as();
			});
		});
		await page.waitForTimeout(500);
		expect(await page.evaluate(() => [current_history_node.name, saved, main_ctx.getImageData(5, 5, 1, 1).data[1] < 5])).toEqual(["Meanwhile", false, true]);
	});

	test(`${name}: what is opened on the picture while Save As is there is in the file`, async ({ page }) => {
		await open(page);
		/** Saves with something done to the picture meanwhile; how many pixels of the file are red and black. */
		const save = async (tool, meanwhile) => {
			await prepare(page, tool);
			await page.evaluate(async () => { (await import("/src/functions.js")).file_save_as(); });
			await expect(page.locator(".save-as")).toBeVisible();
			await meanwhile();
			// (By key: in the Win98 UI the Fonts window can lie over the button.)
			const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".save-as button", { hasText: "Save" }).press("Enter")]);
			await page.waitForFunction(() => saved);
			const bytes = readFileSync(await download.path()).toString("base64");
			return page.evaluate(async (bytes) => {
				const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${bytes}`)).blob());
				const ctx = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
				ctx.drawImage(picture, 0, 0);
				const { data } = ctx.getImageData(0, 0, picture.width, picture.height);
				let [red, black] = [0, 0];
				for (let i = 0; i < data.length; i += 4) {
					red += Number(data[i] > 250 && data[i + 1] < 5);
					black += Number(data[i] < 5 && data[i + 1] < 5);
				}
				return { red, black };
			}, bytes);
		};
		expect.soft((await save("TOOL_SELECT", () => drag(page, [[70, 60], [120, 100]]))).red, "a selection").toBe(60 * 40); // (a hole is white, or Color 2: that red)
		expect.soft((await save("TOOL_TEXT", async () => {
			await page.evaluate(() => { selected_colors.background = "#ffffff"; });
			await drag(page, [[20, 130], [200, 180]]);
			await page.keyboard.type("MMMM");
		})).black, "a text").toBeGreaterThan(50);
		expect.soft((await save("TOOL_RECTANGLE", () => drag(page, [[20, 20], [60, 60]]))).black, "a shape").toBeGreaterThan(100);
	});

	test(`${name}: another drawing opened while a file is being written: the file is written, and the drawing is not taken for saved`, async ({ page }) => {
		await open(page);
		const after = await page.evaluate(async () => {
			const f = await import("/src/functions.js");
			// (As with "Open with": Save writes into the file.)
			const handle = await (await navigator.storage.getDirectory()).getFileHandle("first.png", { create: true });
			const opened = (name) => new Promise((done) => {
				main_canvas.toBlob(async (blob) => {
					const file = await handle.createWritable();
					await file.write(blob);
					await file.close();
					f.open_from_file(await handle.getFile(), handle);
					const look = setInterval(() => {
						if (file_name === name) {
							clearInterval(look);
							done();
						}
					}, 20);
				});
			});
			await opened("first.png");
			const opened_at = (await handle.getFile()).lastModified;
			let went_on = false;
			f.file_save(() => { went_on = true; });
			f.file_new();
			f.undoable({ name: "Dot" }, () => { main_ctx.fillRect(9, 9, 9, 9); });
			await new Promise((done) => { setTimeout(done, 2500); });
			return { name: file_name.toLowerCase(), saved, size: f.file_info.size, went_on, written: (await handle.getFile()).lastModified > opened_at };
		});
		// (What was to come after the save, e.g. another picture, would take the place of this drawing.)
		expect(after).toEqual({ name: "untitled", saved: false, size: null, went_on: false, written: true });
	});

	test(`${name}: a transparent selection that is put down where it was changes nothing`, async ({ page }) => {
		await open(page);
		await prepare(page);
		await page.evaluate(() => {
			tool_transparent_mode = true;
			$(window).trigger("option-changed");
		});
		await drag(page, [[60, 60], [159, 129]]);
		await page.keyboard.press("Enter");
		expect(await count(page)).toEqual({ red: 2400, see_through: 0 });
		// Undo and Redo keep the pixels that are left out.
		await drag(page, [[60, 60], [159, 129]]);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+y");
		await page.evaluate(() => {
			tool_transparent_mode = false;
			$(window).trigger("option-changed");
		});
		await page.keyboard.press("Enter");
		expect((await count(page)).red).toBe(2400);
		if (name === "Just") {
			// Moved, turned or deleted, it leaves nothing behind, as in Windows 11 Paint; Undo brings all of it back.
			for (const change of [() => drag(page, [[100, 90], [300, 200]]), () => page.keyboard.press("Delete"), () => page.keyboard.press("ArrowRight")]) {
				await page.evaluate(() => {
					tool_transparent_mode = true;
					$(window).trigger("option-changed");
				});
				await drag(page, [[60, 60], [159, 129]]);
				expect((await count(page)).red).toBe(2400);
				await change();
				expect(await count(page)).toEqual({ red: 0, see_through: 0 });
				await page.keyboard.press("Enter");
				await expect.poll(async () => {
					await page.keyboard.press("Control+z");
					return (await count(page)).red;
				}).toBe(2400);
				await page.keyboard.press("Enter");
			}
		}
	});

	test(`${name}: Redo brings a selection back where the arrow keys had moved it; up takes as many rows as down`, async ({ page }) => {
		await open(page);
		await prepare(page);
		await drag(page, [[140, 110], [79, 69]]);
		expect(await page.evaluate(() => [selection.x, selection.y, selection.width, selection.height])).toEqual([79, 69, 62, 42]);
		await drag(page, [[100, 90], [120, 90]]);
		for (let i = 0; i < 10; i++) {
			await page.keyboard.press("ArrowRight");
		}
		expect(await page.evaluate(() => selection.x)).toBe(109);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+y");
		await expect.poll(() => page.evaluate(() => selection?.x)).toBe(109);
	});
}

test("a transparent picture saved as JPEG or BMP is white there, not black", async ({ page }) => {
	await openJust(page);
	const colors = await page.evaluate(async () => {
		const { read_image_file, write_image_file } = await import("/src/functions.js");
		const { make_canvas } = await import("/src/helpers.js");
		transparency = true;
		const out = [];
		for (const type of ["image/jpeg", "image/bmp", "image/x-bmp-8bpp"]) {
			const blob = await new Promise((resolve) => { write_image_file(make_canvas(20, 20), type, resolve); });
			const info = await new Promise((resolve, reject) => { read_image_file(blob, (error, info) => (error ? reject(error) : resolve(info))); });
			out.push([...make_canvas(info.image ?? info.image_data).ctx.getImageData(5, 5, 1, 1).data].every((value) => value > 250));
		}
		return out;
	});
	expect(colors).toEqual([true, true, true]);
});

test("a turned selection that ends at its edge has no half covered pixels; Invert selection keeps the picture opaque", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	await drag(page, [[80, 70], [139, 109]]);
	const handle = await page.locator(".selection .turning-handle").boundingBox();
	const picture = await page.locator(".main-canvas").boundingBox();
	await drag(page, [[handle.x + 13 - picture.x, handle.y + 13 - picture.y], [150, 48]]);
	await expect(page.locator(".turned-frame")).toBeVisible();
	await page.evaluate(async () => { (await import("/src/functions.js")).invert_selection?.(); });
	await page.keyboard.press("Enter");
	expect((await count(page)).see_through).toBe(0);
	const mixed = await page.evaluate(() => {
		const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
		let mixed = 0;
		for (let i = 0; i < data.length; i += 4) {
			mixed += Number(data[i + 1] > 5 && data[i + 1] < 250);
		}
		return mixed;
	});
	expect(mixed).toBe(0);
});

test("a press in the empty corner of a turned selection's box puts it down", async ({ page }) => {
	await openJust(page);
	await prepare(page);
	await drag(page, [[60, 50], [259, 169]]);
	const handle = await page.locator(".selection .turning-handle").boundingBox();
	const picture = await page.locator(".main-canvas").boundingBox();
	await drag(page, [[handle.x + 13 - picture.x, handle.y + 13 - picture.y], [230, 40]]);
	const [x, y] = await page.evaluate(() => [selection.x, selection.y]);
	await drag(page, [[x + 4, y + 4]]);
	await expect(page.locator(".selection")).toHaveCount(0);
});

/** The color (in steps of 51) at 100, 85 of a stored autosave, null if there is none. */
const stored_color = (page, id) => page.evaluate(async (id) => {
	const { autosave_store } = await import("/src/storage.js");
	const image = (await autosave_store.get(`image#${id}`))?.image;
	if (!image) {
		return null;
	}
	const { ctx } = (await import("/src/helpers.js")).make_canvas(await createImageBitmap(image));
	return [...ctx.getImageData(100, 85, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 51));
}, id);
const session_id = (page) => page.evaluate(() => location.hash.replace("#local:", ""));

test("the newest drawing, opened again and left before it has loaded, is not overwritten by the one before", async ({ page }) => {
	await openJust(page);
	const ids = [];
	for (const color of ["#ff0000", "#0000ff"]) {
		await page.evaluate(async (color) => {
			const { undoable } = await import("/src/functions.js");
			const { new_local_session } = await import("/src/sessions.js");
			if (color === "#0000ff") {
				new_local_session();
			}
			undoable({ name: "Test" }, () => {
				main_ctx.fillStyle = color;
				main_ctx.fillRect(80, 70, 60, 40);
			});
		}, color);
		ids.push(await session_id(page));
		await expect.poll(() => stored_color(page, ids[ids.length - 1]), { timeout: 15000 }).toEqual(color === "#ff0000" ? [5, 0, 0] : [0, 0, 5]);
	}
	const [red, blue] = ids;
	await page.evaluate((hash) => { location.hash = hash; }, `local:${red}`);
	await expect.poll(() => page.evaluate(() => main_ctx.getImageData(100, 85, 1, 1).data[0] > 250)).toBe(true);
	// The blue one takes a moment to load now, and is left before it is there.
	await page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const { get } = autosave_store;
		autosave_store.get = async (key) => {
			await new Promise((resolve) => { setTimeout(resolve, 800); });
			return get.call(autosave_store, key);
		};
	});
	await page.evaluate((hash) => { location.hash = hash; }, `local:${blue}`);
	await page.waitForTimeout(200);
	await page.evaluate((hash) => { location.hash = hash; }, `local:${red}`);
	await page.waitForTimeout(1500);
	expect(await stored_color(page, blue)).toEqual([0, 0, 5]);
	expect(await stored_color(page, red)).toEqual([5, 0, 0]);
});

test("what was drawn while \"Recover Document\" was open is stored once that is closed", async ({ page }) => {
	await openApp(page);
	await prepare(page);
	const id = await session_id(page);
	await expect.poll(() => stored_color(page, id), { timeout: 15000 }).toEqual([5, 0, 0]);
	await page.evaluate(async () => {
		transparency = true;
		(await import("/src/functions.js")).undoable({ name: "Empty" }, () => { main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height); });
	});
	const recover = page.locator(".window", { hasText: "Recover Document" });
	await expect(recover).toBeVisible({ timeout: 15000 });
	await page.evaluate(async () => {
		(await import("/src/functions.js")).undoable({ name: "Blue" }, () => {
			main_ctx.fillStyle = "#0000ff";
			main_ctx.fillRect(80, 70, 60, 40);
		});
	});
	await page.waitForTimeout(1500);
	await recover.locator("button", { hasText: "Close" }).last().click();
	await expect.poll(() => stored_color(page, id), { timeout: 15000 }).toEqual([0, 0, 5]);
});

test("the graphics memory is lost: nothing blank is stored, and the app starts again with the autosave (D-096)", async ({ page }) => {
	await openJust(page);
	await drag(page, [[50, 50], [200, 50]]);
	const ink = () => page.evaluate(() => {
		const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
		let count = 0;
		for (let i = 0; i < data.length; i += 4) { count += Number(data[i + 3] > 128 && data[i] < 128); }
		return count;
	});
	const drawn = await ink();
	expect(drawn).toBeGreaterThan(100);
	await page.waitForTimeout(1500);
	const hash = await page.evaluate(() => location.hash);
	/** What a crash of the GPU process does to a page (tried with a real one). */
	const lose = () => page.evaluate(() => {
		window.before_reload = true;
		main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
		main_canvas.dispatchEvent(new Event("contextlost"));
		main_ctx.fillRect(300, 200, 4, 4); // (a stroke right after)
		main_canvas.dispatchEvent(new Event("contextrestored"));
	});
	await lose();
	await page.waitForFunction(() => !window.before_reload && typeof main_ctx !== "undefined" && document.querySelector(".just-toolbar"));
	expect(await page.evaluate(() => location.hash)).toBe(hash);
	await expect.poll(ink).toBeGreaterThan(drawn * 0.95);
	expect(await ink()).toBeLessThan(drawn * 1.05);
	// Again, at once: no endless starting, but a word about it, and the autosave stays.
	await lose();
	await expect(page.getByText("The graphics memory was lost")).toBeVisible();
	await page.evaluate(async () => { (await import("/src/functions.js")).undoable({ name: "Dot" }, () => { main_ctx.fillRect(9, 9, 9, 9); }); });
	await page.waitForTimeout(1500);
	expect(await page.evaluate(() => window.before_reload)).toBe(true);
	await page.reload();
	await expect.poll(ink).toBeGreaterThan(drawn * 0.95);
});
