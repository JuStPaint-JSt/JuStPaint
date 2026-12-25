// The engine's documents, history and autosave (functions.js, sessions.js), in both interfaces.
// (App globals, read inside page.evaluate().)
/* global current_history_node, main_canvas, main_ctx, palette, saved, selection, show_thumbnail, textbox, transparency */
import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, menu, openApp, openJust, waitForAutosave } from "./helpers.js";

const select_tool = (page, id) => page.evaluate(async (id) => {
	const { get_tool_by_id, select_tool } = await import("/src/functions.js");
	select_tool(get_tool_by_id(id));
}, id);

/** Fills a part of the picture, as a step of the history. */
const paint = (page, color, x, y, width, height) => page.evaluate(async ([color, ...rect]) => {
	(await import("/src/functions.js")).undoable({ name: "Test" }, () => {
		main_ctx.fillStyle = color;
		main_ctx.fillRect(...rect);
	});
}, [color, x, y, width, height]);

const hide_app = (page) => page.evaluate(() => {
	Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
	document.dispatchEvent(new Event("visibilitychange"));
	delete document.visibilityState;
});

/** How far the stored autosave is from what is shown: the picture with the selection on it. */
const autosave_difference = (page) => page.evaluate(async () => {
	const { autosave_store } = await import("/src/storage.js");
	const { make_canvas } = await import("/src/helpers.js");
	const blob = (await autosave_store.get(location.hash.replace("#local:", "image#")))?.image;
	if (!blob) {
		return Infinity;
	}
	const stored = make_canvas(await createImageBitmap(blob));
	const shown = make_canvas(main_canvas);
	if (selection) {
		shown.ctx.drawImage(selection.canvas, selection.x, selection.y);
	}
	const [a, b] = [stored, shown].map(({ ctx, width, height }) => ctx.getImageData(0, 0, width, height).data);
	return a.length === b.length ? a.reduce((max, value, i) => Math.max(max, Math.abs(value - b[i])), 0) : Infinity;
});

for (const [name, open] of /** @type {const} */ ([["Win98", openApp], ["Just", openJust]])) {
	test(`${name}: the autosave has a selection where it was moved, nudged, smeared and scaled to`, async ({ page }) => {
		await open(page);
		await paint(page, "red", 60, 60, 60, 40);
		await select_tool(page, "TOOL_SELECT");
		await dragOnCanvas(page, [0.05, 0.1], [0.25, 0.35]);
		await dragOnCanvas(page, [0.12, 0.2], [0.4, 0.4]);
		const is_stored = (what) => expect.poll(() => autosave_difference(page), { message: what, timeout: 8000 }).toBeLessThanOrEqual(2);
		await is_stored("moved");
		await dragOnCanvas(page, [0.4, 0.4], [0.6, 0.6]);
		await is_stored("moved again");
		await page.keyboard.press("ArrowLeft", { delay: 50 });
		await page.keyboard.press("ArrowUp", { delay: 50 });
		await is_stored("nudged");
		await page.keyboard.down("Shift");
		await dragOnCanvas(page, [0.6, 0.6], [0.3, 0.6]);
		await is_stored("smeared");
		await dragOnCanvas(page, [0.3, 0.6], [0.3, 0.3]);
		await page.keyboard.up("Shift");
		await is_stored("smeared on");
		await page.keyboard.press("NumpadAdd");
		await is_stored("scaled");
	});

	test(`${name}: the eraser leaves white in a new picture, also after a transparent one`, async ({ page }) => {
		await open(page);
		await page.evaluate(async () => {
			const { make_canvas } = await import("/src/helpers.js");
			(await import("/src/functions.js")).open_from_image_info({ image: make_canvas(100, 80), file_format: "image/png" });
		});
		expect(await page.evaluate(() => transparency)).toBe(true);
		await page.evaluate(async () => (await import("/src/functions.js")).file_new());
		await select_tool(page, "TOOL_ERASER");
		await dragOnCanvas(page, [0.2, 0.2], [0.5, 0.2]);
		const erased = await page.evaluate(() => [...main_ctx.getImageData(main_canvas.width * 0.3, main_canvas.height * 0.2, 1, 1).data]);
		expect(Math.min(...erased)).toBeGreaterThan(252);
	});

	test(`${name}: undo while a selection or a text box is dragged out leaves neither over the picture`, async ({ page }) => {
		await open(page);
		const on_canvas = page.locator(".selection, .textbox");
		for (const tool of ["TOOL_SELECT", "TOOL_TEXT"]) {
			await paint(page, "red", 60, 60, 60, 40);
			await select_tool(page, tool);
			const { x, y } = await page.locator(".main-canvas").boundingBox();
			await page.mouse.move(x + 40, y + 40);
			await page.mouse.down();
			await page.mouse.move(x + 200, y + 150, { steps: 5 });
			await page.keyboard.press("Control+z");
			await page.mouse.up();
			await expect(on_canvas, tool).toHaveCount(0);
			expect(await page.evaluate(() => [current_history_node.name, Boolean(selection || textbox)]), tool).toEqual(["New", false]);
		}
	});
}

test("a nudged selection is stored at once when the app is hidden, also with the key still down", async ({ page }) => {
	await openApp(page);
	await paint(page, "red", 60, 60, 60, 40);
	await select_tool(page, "TOOL_SELECT");
	await dragOnCanvas(page, [0.05, 0.1], [0.25, 0.35]);
	await expect.poll(() => autosave_difference(page)).toBeLessThanOrEqual(2);
	await page.keyboard.down("ArrowRight");
	await page.waitForTimeout(1500);
	expect(await autosave_difference(page)).toBeGreaterThan(200);
	await hide_app(page);
	await expect.poll(() => autosave_difference(page)).toBeLessThanOrEqual(2);
});

test("hiding the app before the stored picture has loaded stores nothing over it", async ({ page }) => {
	await openApp(page);
	await paint(page, "red", 60, 60, 60, 40);
	await waitForAutosave(page);
	await page.addInitScript(() => {
		window.writes = 0;
		const { get, put } = IDBObjectStore.prototype;
		IDBObjectStore.prototype.put = function (...args) {
			window.writes++;
			return put.apply(this, args);
		};
		IDBObjectStore.prototype.get = function (key) {
			// (Now the database is asked, and has not answered.)
			Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
			document.dispatchEvent(new Event("visibilitychange"));
			delete document.visibilityState;
			window.dispatchEvent(new PointerEvent("pointerup"));
			return get.call(this, key);
		};
	});
	await page.reload();
	await expect.poll(() => page.evaluate(() => main_ctx.getImageData(80, 80, 1, 1).data[1])).toBeLessThan(5);
	await page.mouse.click(5, 5);
	await hide_app(page);
	await page.waitForTimeout(1500);
	expect(await page.evaluate(() => window.writes)).toBe(0);
});

test("a pan with two fingers takes back the fill of the first one, and Redo gives what was undone before", async ({ page }) => {
	await openApp(page);
	await paint(page, "red", 60, 60, 60, 40);
	await select_tool(page, "TOOL_FILL");
	const names = await page.evaluate(async () => {
		const { redo, undo } = await import("/src/functions.js");
		undo();
		const { left, top } = main_canvas.getBoundingClientRect();
		const finger = (type, pointerId) => {
			const place = { clientX: left + 20 * pointerId, clientY: top + 20 };
			main_canvas.dispatchEvent(new PointerEvent(type, { ...place, pointerId, pointerType: "touch", buttons: 1, bubbles: true }));
		};
		const names = [];
		const add_name = () => { names.push(current_history_node.name); };
		finger("pointerdown", 2);
		add_name();
		finger("pointerdown", 3);
		add_name();
		finger("pointerup", 2);
		finger("pointerup", 3);
		redo();
		add_name();
		return names;
	});
	expect(names).toEqual(["Fill With Color", "New", "Test"]);
});

test("a picture saved as a 256 Color Bitmap stays one when it is saved again", async ({ page }) => {
	await openApp(page);
	await page.keyboard.press("Control+Shift+S");
	const type = page.locator(".save-as .file-type-select");
	await type.selectOption("image/x-bmp-8bpp");
	const download = page.waitForEvent("download");
	await page.locator(".save-as button", { hasText: "Save" }).click();
	await download;
	await expect.poll(() => page.evaluate(() => current_history_node.name)).toBe("Save As 256 Color Bitmap");
	await page.keyboard.press("Control+S");
	await expect(type).toHaveValue("image/x-bmp-8bpp");
});

test("Convert to Black and White: Cancel right after a move of the slider brings the colors back", async ({ page }) => {
	await openApp(page);
	await paint(page, "red", 60, 60, 60, 40);
	await menu(page, "Image", "Attributes...");
	await page.locator("label[for=attribute-monochrome]").click();
	await page.locator(".attributes-window button", { hasText: "OK" }).click();
	const name = () => page.evaluate(() => current_history_node.name);
	expect(await name()).toBe("Make Monochrome");
	await page.evaluate(() => {
		const dialog = document.querySelector(".convert-to-black-and-white");
		dialog.querySelector("input").dispatchEvent(new Event("input"));
		[...dialog.querySelectorAll("button")].find((button) => button.textContent === "Cancel").click();
	});
	await page.waitForTimeout(300);
	expect(await name()).toBe("Test");
});

test("a swatch edited in the black and white palette is still there when it is chosen again", async ({ page }) => {
	await openApp(page);
	const choose_colors = async (id) => {
		await menu(page, "Image", "Attributes...");
		await page.locator(`label[for=${id}]`).click();
		await page.locator(".attributes-window button", { hasText: "OK" }).click();
		await expect(page.locator(".attributes-window")).toBeHidden();
	};
	const swatch = () => page.evaluate(() => typeof palette[3] === "string" ? palette[3] : "pattern");
	await choose_colors("attribute-monochrome");
	expect(await swatch()).toBe("pattern");
	await page.locator(".palette .swatch").nth(3).dblclick();
	await page.locator("#basic-colors .swatch").nth(1).click();
	await page.locator(".edit-colors-window button", { hasText: "OK" }).click();
	const edited = await swatch();
	expect(edited).not.toBe("pattern");
	await choose_colors("attribute-polychrome");
	expect(await swatch()).not.toBe(edited);
	await choose_colors("attribute-monochrome");
	expect(await swatch()).toBe(edited);
});

test("Attributes in centimeters: OK keeps the size of the picture", async ({ page }) => {
	await openApp(page);
	await page.evaluate(async () => {
		(await import("/src/functions.js")).resize_canvas_without_saving_dimensions(251, 253);
	});
	await menu(page, "Image", "Attributes...");
	await page.locator("label[for=unit-cm]").click();
	await page.locator(".attributes-window button", { hasText: "OK" }).click();
	await expect(page.locator(".attributes-window")).toBeHidden();
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([251, 253]);
});

test("a WebP picture is known by its bytes, whatever it is called", async ({ page }) => {
	await openApp(page);
	const format = await page.evaluate(async () => {
		const { read_image_file } = await import("/src/functions.js");
		const webp = await new Promise((resolve) => { main_canvas.toBlob(resolve, "image/webp"); });
		return new Promise((resolve) => {
			read_image_file(new File([webp], "photo.jpg", { type: "image/jpeg" }), (error, info) => { resolve(error?.message ?? info.file_format); });
		});
	});
	expect(format).toBe("image/webp");
});

test("Save As in a format that the browser cannot write says so and saves nothing", async ({ page }) => {
	await openApp(page);
	const downloads = [];
	page.on("download", (download) => { downloads.push(download.suggestedFilename()); });
	await page.keyboard.press("Control+Shift+S");
	await page.locator(".save-as .file-type-select").selectOption("image/gif");
	await page.locator(".save-as button", { hasText: "Save" }).click();
	await expect(page.locator(".window:visible", { hasText: "Your browser does not support writing images in this file format." })).toBeVisible();
	expect(downloads).toEqual([]);
});

test("Edit > Copy To... saves the selection alone", async ({ page }) => {
	await openApp(page);
	await select_tool(page, "TOOL_SELECT");
	await dragOnCanvas(page, [0.1, 0.1], [0.3, 0.4]);
	const size = await page.evaluate(() => [selection.width, selection.height]);
	await menu(page, "Edit", "Copy To...");
	const download = page.waitForEvent("download");
	await page.locator(".save-as button", { hasText: "Save" }).click();
	expect((await download).suggestedFilename()).toBe("selection.png");
	const png = await readFile(await (await download).path());
	expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(size);
});

test("Custom Zoom shows the zoom while it is open, and then leaves nothing listening", async ({ page }) => {
	await openApp(page);
	const listeners = () => page.evaluate(() => $._data(window, "events")["magnification-changed"]?.length ?? 0);
	const before = await listeners();
	await menu(page, "View", "Zoom", "Custom...");
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(3); });
	await expect(page.locator(".custom-zoom-window .current-zoom")).toHaveText("Current zoom: 300%");
	await page.locator(".custom-zoom-window button", { hasText: "Cancel" }).click();
	expect(await listeners()).toBe(before);
});

test("the thumbnail shows the picture as big as its window, each time it is opened", async ({ page }) => {
	await openApp(page);
	await paint(page, "red", 0, 0, 683, 384);
	const thumbnail = page.locator(".thumbnail-window canvas");
	for (const time of ["first", "second", "third"]) {
		await page.evaluate(async () => { (await import("/src/functions.js")).toggle_thumbnail(); });
		await expect(thumbnail, time).toBeVisible();
		await expect.poll(() => thumbnail.evaluate((canvas) => {
			const { width, height } = canvas.getBoundingClientRect();
			const [red, green] = canvas.ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
			return [canvas.width - Math.round(width * devicePixelRatio), canvas.height - Math.round(height * devicePixelRatio), red > 250, green < 5];
		}), time).toEqual([0, 0, true, true]);
		await page.locator(".thumbnail-window .window-close-button").click();
		await expect(thumbnail, time).toBeHidden();
		expect(await page.evaluate(() => show_thumbnail), time).toBe(false);
	}
});

test("Edit > Cut, Copy and Paste of a selection, with and without the browser's clipboard", async ({ page, context, guard }) => {
	guard.allowErrors.push(/Please use the keyboard|can't be inserted into Paint/);
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openApp(page);
	await select_tool(page, "TOOL_SELECT");
	await dragOnCanvas(page, [0.1, 0.1], [0.3, 0.4]);
	const state = () => page.evaluate(() => [current_history_node.name, selection ? selection.width : 0]);
	const [, width] = await state();
	await menu(page, "Edit", "Cut");
	expect(await state()).toEqual(["Cut", 0]);
	await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.read())[0].types)).toEqual(["image/png"]);
	await menu(page, "Edit", "Paste");
	await expect.poll(state).toEqual(["Paste", width]);
	await page.evaluate(() => {
		const picture = Object.assign(document.createElement("canvas"), { width: 20, height: 10 }).toDataURL();
		return navigator.clipboard.writeText(picture);
	});
	await menu(page, "Edit", "Paste");
	await expect.poll(state).toEqual(["Paste", 20]);
	await page.evaluate(() => navigator.clipboard.writeText("just text"));
	await menu(page, "Edit", "Paste");
	const no_picture = page.locator(".window:visible", { hasText: "The information on the Clipboard can't be inserted into Paint." });
	await no_picture.locator("button", { hasText: "OK" }).click();

	await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: undefined }); });
	for (const command of ["Cut", "Copy", "Paste"]) {
		await menu(page, "Edit", command);
		const message = page.locator(".window:visible", { hasText: "Please use the keyboard" });
		await expect(message, command).toHaveCount(1);
		await message.locator("button", { hasText: "OK" }).click();
		expect(await state(), command).toEqual(["Paste", 20]);
	}
});

test("File > New with unsaved changes: Yes saves the picture, then starts the new one", async ({ page }) => {
	await openApp(page);
	await paint(page, "red", 60, 60, 60, 40);
	await menu(page, "File", "New");
	await page.locator(".window:visible button", { hasText: "Yes" }).click();
	const download = page.waitForEvent("download");
	await page.locator(".save-as button", { hasText: "Save" }).click();
	expect((await download).suggestedFilename()).toBe("untitled.png");
	await expect.poll(() => page.evaluate(() => [current_history_node.name, saved])).toEqual(["New", true]);
});

test("the size a picture was resized to is the size of the first one after a restart", async ({ page }) => {
	for (const [method, ...args] of [["resize_canvas_and_save_dimensions", 300, 200], ["resize_canvas_from_sides", { x: 5, y: 5, width: 250, height: 150 }]]) {
		await openApp(page);
		await page.evaluate(async ([method, args]) => { (await import("/src/functions.js"))[method](...args); }, [method, args]);
		await page.goto("about:blank");
		await openApp(page);
		expect(await page.evaluate(() => [main_canvas.width, main_canvas.height]), method).toEqual(method.endsWith("sides") ? [250, 150] : [300, 200]);
	}
});

test("the title is the name of the file that was opened or saved", async ({ page }) => {
	await openApp(page);
	const is_called = (name) => expect.poll(() => page.title()).toBe(`${name} - Paint`);
	await is_called("untitled");
	await page.evaluate(async () => {
		const { clear, open_from_file, undo } = await import("/src/functions.js");
		const blob = await new Promise((resolve) => { main_canvas.toBlob(resolve); });
		open_from_file(new File([blob], "cat.png"));
		window.after_opening = () => { clear(); undo(); };
	});
	await is_called("cat.png");
	await page.evaluate(() => { window.after_opening(); });
	await is_called("cat.png");
	expect(await page.evaluate(() => saved)).toBe(false);
	await page.keyboard.press("Control+Shift+S");
	await page.locator(".save-as .file-name").fill("dog");
	const download = page.waitForEvent("download");
	await page.locator(".save-as button", { hasText: "Save" }).click();
	await download;
	await is_called("dog.png");
	await menu(page, "File", "New");
	await is_called("untitled");
});
