// Ways to lose a drawing, or a part of it, without a word: found by the audit before 2.1.
/* global current_history_node, main_canvas, main_ctx, saved, selected_colors, selection, tool_transparent_mode:writable, transparency:writable */
/* exported tool_transparent_mode, transparency */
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

for (const [name, open] of both) {
	test(`${name}: a stroke made while the file is being written stays, and is not taken for saved`, async ({ page }) => {
		await open(page);
		await prepare(page, "TOOL_PENCIL");
		await page.evaluate(async () => {
			const { systemHooks } = window;
			const { undoable, file_save_as } = await import("/src/functions.js");
			systemHooks.showSaveFileDialog = async ({ getBlob, savedCallbackUnreliable }) => {
				const blob = await getBlob("image/png");
				undoable({ name: "Meanwhile" }, () => { main_ctx.fillRect(0, 0, 20, 20); });
				savedCallbackUnreliable({ newFileName: "a.png", newFileFormatID: "image/png", newBlob: blob });
			};
			file_save_as();
		});
		await page.waitForTimeout(500);
		expect(await page.evaluate(() => [current_history_node.name, saved, main_ctx.getImageData(5, 5, 1, 1).data[1] < 5])).toEqual(["Meanwhile", false, true]);
	});

	test(`${name}: a transparent selection that is put down where it was changes nothing`, async ({ page }) => {
		await open(page);
		await prepare(page);
		await page.evaluate(() => {
			tool_transparent_mode = true;
			$(window).trigger("option-changed");
		});
		await drag(page, [[60, 60], [159, 129]]);
		await page.keyboard.press("Escape");
		expect(await count(page)).toEqual({ red: 2400, see_through: 0 });
		// Undo and Redo keep the pixels that are left out.
		await drag(page, [[60, 60], [159, 129]]);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+y");
		await page.evaluate(() => {
			tool_transparent_mode = false;
			$(window).trigger("option-changed");
		});
		await page.keyboard.press("Escape");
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
				await page.keyboard.press("Escape");
				await expect.poll(async () => {
					await page.keyboard.press("Control+z");
					return (await count(page)).red;
				}).toBe(2400);
				await page.keyboard.press("Escape");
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
	await page.keyboard.press("Escape");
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
