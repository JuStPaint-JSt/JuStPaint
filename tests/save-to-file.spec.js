// Save writes into the file that was opened (D-102). The files are real ones in the browser's private folder (OPFS):
// it writes them as those on the disk, into a copy that takes the file's place at the end. Brave as it comes has no
// windows for files ("pickers"); the tests that need them put in their own.
/* global current_history_node, file_format, file_name, main_canvas, main_ctx, saved:writable, system_file_handle, undos */
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { openApp, openJust, waitForAutosave } from "./helpers.js";

const families = [["Just", openJust], ["Win98", openApp]];
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];

/** Helpers in the page, and counters of what the browser is asked for. */
const prepare = (page, { pickers = false } = {}) => page.addInitScript((pickers) => {
	if (!navigator.storage?.getDirectory) {
		return; // (about:blank)
	}
	const file = async (name) => (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
	const write = async (handle, data) => {
		const writable = await window.t.create_writable.call(handle);
		await writable.write(data);
		await writable.close();
	};
	const { createWritable, requestPermission } = FileSystemFileHandle.prototype;
	const t = window.t = {
		create_writable: createWritable,
		asked: 0, // for permission
		opened: 0, // to be written
		windows: [], // the options of each picker
		permission: null,
		file,
		write,
		/** A picture of one color as a file. */
		make: async (name, color, type) => {
			const canvas = new OffscreenCanvas(300, 200);
			const ctx = canvas.getContext("2d");
			ctx.fillStyle = color;
			ctx.fillRect(0, 0, 300, 200);
			const handle = await file(name);
			await write(handle, await canvas.convertToBlob({ type }));
			return handle;
		},
		/** The first bytes, the size, and the color in the middle; of a file nobody can open: null. */
		look: async (name) => {
			const blob = await (await file(name)).getFile();
			const head = String.fromCharCode(...new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
			const { read_image_file } = await import("/src/functions.js");
			const info = blob.size && await new Promise((resolve) => { read_image_file(blob, (_error, info) => { resolve(info); }); });
			if (!info) {
				return { head, size: blob.size, middle: null };
			}
			const ctx = new OffscreenCanvas(300, 200).getContext("2d");
			if (info.image_data) ctx.putImageData(info.image_data, 0, 0); else ctx.drawImage(info.image, 0, 0);
			return { head, size: blob.size, format: info.file_format, layers: info.layers?.list.length, middle: [...ctx.getImageData(150, 100, 1, 1).data].map((value) => Math.round(value / 51) * 51) };
		},
		names: async () => {
			const names = [];
			for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name);
			return names.sort();
		},
	};
	FileSystemFileHandle.prototype.requestPermission = function (...args) {
		t.asked++;
		return t.permission ? t.permission() : requestPermission.apply(this, args);
	};
	FileSystemFileHandle.prototype.createWritable = async function (...args) {
		t.opened++;
		await t.before_writing?.();
		return createWritable.apply(this, args);
	};
	if (pickers) {
		// As Chromium's: the chosen file is there from then on, and empty.
		window.showSaveFilePicker = async (options) => {
			t.windows.push({ ...options, startIn: options.startIn?.name });
			if (!navigator.userActivation.isActive) throw new DOMException("Must be handling a user gesture to show a file picker.", "SecurityError");
			if (!t.answer) throw new DOMException("The user aborted a request.", "AbortError");
			const handle = await file(t.answer);
			await write(handle, "");
			return handle;
		};
		window.showOpenFilePicker = async (options) => {
			t.windows.push({ open: true, ...options });
			if (!t.answer) throw new DOMException("The user aborted a request.", "AbortError");
			return [await file(t.answer)];
		};
	}
}, pickers);

/** Opens a file as "Open with" does, with its handle. */
const open_file = async (page, name, color = "#ff0000", type = "image/png") => {
	await page.evaluate(async ([name, color, type]) => {
		const handle = await window.t.make(name, color, type);
		(await import("/src/functions.js")).open_from_file(await handle.getFile(), handle);
	}, [name, color, type]);
	await expect.poll(() => page.evaluate(() => file_name)).toBe(name);
};
/** A rectangle over the middle, as one step. */
const paint = (page, color = "#0000ff") => page.evaluate(async (color) => {
	(await import("/src/functions.js")).undoable({ name: "Test" }, () => {
		main_ctx.fillStyle = color;
		main_ctx.fillRect(50, 50, 200, 100);
	});
}, color);
const look = (page, name) => page.evaluate((name) => window.t.look(name), name);
/** For a poll: null while the file is being replaced, when it cannot be read. */
const middle_of = (page, name) => look(page, name).then(({ middle }) => middle, () => null);
const state = (page) => page.evaluate(() => ({ name: file_name, format: file_format, saved, handle: system_file_handle?.name ?? null }));
const wait_until_saved = (page) => expect.poll(() => page.evaluate(() => saved)).toBe(true);
const message = (page) => page.locator(".window.message-box:visible");
const own_window = (page) => page.locator(".save-as:visible");
const add_layer = (page) => page.evaluate(async () => {
	const { empty_picture } = await import("/src/picture-snapshots.js");
	(await import("/src/functions.js")).change_layers("New layer", ({ list, active, background }) => ({ background, active: active + 1, list: [...list, { hidden: false, picture: empty_picture(main_canvas.width, main_canvas.height) }] }));
});
/** What the storage has about the drawing's file. */
const stored_file = (page, id) => page.evaluate(async (id) => {
	const { autosave_store } = await import("/src/storage.js");
	const file = (await autosave_store.get(`image#${id ?? location.hash.replace("#local:", "")}`))?.file;
	return file && { name: file.name, format: file.format, saved: file.saved, handle: file.handle?.name };
}, id);

// #region Ctrl+S
for (const [family, open] of families) {
	test(`${family}: Ctrl+S writes into the opened file, without a window or a download`, async ({ page }) => {
		await prepare(page);
		await open(page);
		let downloads = 0;
		page.on("download", () => { downloads++; });
		await open_file(page, "red.png");
		await paint(page);
		expect((await look(page, "red.png")).middle).toEqual(RED);
		await page.keyboard.press("Control+s");
		await wait_until_saved(page);
		expect(await look(page, "red.png")).toMatchObject({ format: "image/png", middle: BLUE });
		expect(await state(page)).toEqual({ name: "red.png", format: "image/png", saved: true, handle: "red.png" });
		// Again, and the browser is asked for its permission each time (it remembers the answer).
		await paint(page, "#ff0000");
		await page.keyboard.press("Control+s");
		await wait_until_saved(page);
		expect((await look(page, "red.png")).middle).toEqual(RED);
		expect(await page.evaluate(() => [window.t.asked, window.t.opened])).toEqual([2, 2]);
		// Nothing is unsaved: File > New asks nothing.
		await page.evaluate(async () => { (await import("/src/functions.js")).file_new(); });
		expect(await state(page)).toMatchObject({ saved: true, handle: null });
		await expect(page.locator(".window:visible:not(.tool-window)")).toHaveCount(0);
		expect(downloads).toBe(0);
	});
}

test("each kind of file stays what it is, whatever its extension", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	for (const [name, type, head] of [
		["a.jpe", "image/jpeg", "\xFF\xD8\xFF"],
		["b.webp", "image/webp", "RIFF"],
		["c.png", "image/jpeg", "\xFF\xD8\xFF"], // (a JPEG that is called .png)
		["no extension", "image/png", "\x89PNG"],
	]) {
		await open_file(page, name, "#ff0000", type);
		await paint(page);
		await page.keyboard.press("Control+s");
		await wait_until_saved(page);
		const file = await look(page, name);
		expect(file.head.startsWith(head), name).toBe(true);
		expect(file.middle, name).toEqual(BLUE);
	}
	// Those the browser cannot make by itself: written by us first.
	for (const [name, format, head] of [["d.dib", "image/bmp", "BM"], ["e.tif", "image/tiff", "MM"], ["f.paint", "application/x-paint", "\0\0\0"]]) {
		await page.evaluate(async ([name, format]) => {
			const f = await import("/src/functions.js");
			const handle = await window.t.make("source.png", "#ff0000");
			f.open_from_file(await handle.getFile());
			await new Promise((resolve) => setTimeout(resolve, 300));
			const file = await window.t.file(name);
			const blob = format === "application/x-paint" ?
				await (await import("/src/paint-codec.js")).make_project({ width: 300, height: 200, active: 0, background: { color: "#ffffff", hidden: false }, list: [{ hidden: false, get_image: () => createImageBitmap(main_canvas) }] }) :
				await f.get_image_blob(main_canvas, format);
			await window.t.write(file, blob);
			f.open_from_file(await file.getFile(), file);
		}, [name, format]);
		await expect.poll(() => page.evaluate(() => file_name)).toBe(name);
		await paint(page);
		await page.keyboard.press("Control+s");
		await wait_until_saved(page);
		const file = await look(page, name);
		expect(file, name).toMatchObject({ format, middle: BLUE });
		expect(file.head.startsWith(head), name).toBe(true);
	}
	await expect(message(page)).toHaveCount(0);
});

for (const pickers of [false, true]) {
	test(`a file of a kind that cannot be written (GIF, an icon, SVG): Save as, a PNG first${pickers ? ", in the system's window" : ""}`, async ({ page }) => {
		await prepare(page, { pickers });
		await openJust(page);
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="red"/></svg>';
		const gif = "R0lGODdhAQABAIAAAP8AAAAAACwAAAAAAQABAAACAkQBADs=";
		for (const [name, type, data] of [["a.svg", "image/svg+xml", btoa(svg)], ["b.gif", "image/gif", gif]]) {
			await page.evaluate(async ([name, type, data]) => {
				const handle = await window.t.file(name);
				await window.t.write(handle, new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
				const file = await handle.getFile();
				(await import("/src/functions.js")).open_from_file(new File([file], name, { type }), handle);
			}, [name, type, data]);
			await expect.poll(() => page.evaluate(() => file_name)).toBe(name);
			await paint(page);
			await page.keyboard.press("Control+s");
			if (pickers) {
				await expect.poll(() => page.evaluate(() => window.t.windows.at(-1)?.suggestedName)).toBe(name.replace(/\..*/, ".png"));
				expect(await page.evaluate(() => Object.keys(window.t.windows.at(-1).types[0].accept))).toEqual(["image/png"]);
			} else {
				await expect(own_window(page)).toHaveCount(1);
				await page.keyboard.press("Escape");
				await expect(own_window(page)).toHaveCount(0);
			}
			expect(await page.evaluate(() => [saved, window.t.opened])).toEqual([false, 0]);
			await page.evaluate(() => { saved = true; });
		}
	});
}

for (const [family, open] of families) {
	test(`${family}: the browser's question answered with no: said so, nothing is touched, Save as is there`, async ({ page, guard }) => {
		guard.allowErrors.push(/The file was not saved/);
		await prepare(page);
		await open(page);
		await open_file(page, "red.png");
		await paint(page);
		const before = await look(page, "red.png");
		for (const answer of ["denied", "prompt"]) {
			await page.evaluate((answer) => { window.t.permission = () => Promise.resolve(answer); }, answer);
			await page.keyboard.press("Control+s");
			await expect(message(page)).toContainText("The file was not saved: the browser has no permission to change it.");
			expect(await page.evaluate(() => [saved, window.t.opened])).toEqual([false, 0]);
			await message(page).locator("button", { hasText: "Cancel" }).click();
			await expect(message(page)).toHaveCount(0);
		}
		await page.keyboard.press("Control+s");
		await message(page).locator("button", { hasText: "Save as" }).click();
		await expect(own_window(page).locator(".file-name")).toHaveValue("red.png");
		const [download] = await Promise.all([page.waitForEvent("download"), own_window(page).locator("button", { hasText: "Save" }).click()]);
		expect(download.suggestedFilename()).toBe("red.png");
		await wait_until_saved(page);
		expect(await look(page, "red.png")).toEqual(before);
		// (The download is the drawing's file now, and there is no way back to that.)
		expect((await state(page)).handle).toBe(null);
	});
}

test("the messages are in the chosen language", async ({ page, guard }) => {
	guard.allowErrors.push(/Plik nie został zapisany/);
	await page.addInitScript(() => { localStorage["jspaint language"] = "pl"; });
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	await page.evaluate(() => { window.t.permission = () => Promise.resolve("denied"); });
	await page.keyboard.press("Control+s");
	await expect(message(page)).toContainText("Plik nie został zapisany: przeglądarka nie ma zgody na jego zmianę.");
	await expect(message(page).locator("button:visible")).toHaveText(["Zapisz jako", "Anuluj"]);
});

test("a write that fails leaves the old file whole; what waited for the save does not go on", async ({ page, guard }) => {
	guard.allowErrors.push(/The file (could not be|was not) saved/);
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	await paint(page);
	const before = await look(page, "red.png");
	for (const [method, error, text] of [
		["write", "QuotaExceededError", "The file could not be saved."],
		["close", "AbortError", "The file could not be saved."],
		["write", "NoModificationAllowedError", "The file was not saved: it or its folder is read-only."],
	]) {
		await page.evaluate(([method, error]) => {
			const real = FileSystemWritableFileStream.prototype[method];
			FileSystemWritableFileStream.prototype[method] = function () {
				FileSystemWritableFileStream.prototype[method] = real;
				return Promise.reject(new DOMException("No room", error));
			};
		}, [method, error]);
		// File > New > Save.
		await page.evaluate(async () => { (await import("/src/functions.js")).file_new(); });
		await message(page).locator("button", { hasText: /^Save$/ }).click();
		await expect(message(page)).toContainText(text);
		expect(await state(page)).toMatchObject({ name: "red.png", saved: false, handle: "red.png" });
		expect(await look(page, "red.png")).toEqual(before);
		await message(page).locator("button", { hasText: "Cancel" }).click();
	}
	// It works again, and then the new drawing comes.
	await page.evaluate(async () => { (await import("/src/functions.js")).file_new(); });
	await message(page).locator("button", { hasText: /^Save$/ }).click();
	await expect.poll(() => state(page)).toMatchObject({ name: "Untitled", handle: null });
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
});

test("a file that was deleted or moved away meanwhile is not made anew: said so, and Save as is there", async ({ page, guard }) => {
	guard.allowErrors.push(/The file was not saved/);
	await prepare(page, { pickers: true });
	await openJust(page);
	await open_file(page, "red.png");
	await paint(page);
	await page.evaluate(async () => {
		await (await window.t.file("red.png")).remove();
		window.t.answer = "again.png";
	});
	await page.keyboard.press("Control+s");
	await expect(message(page)).toContainText("The file was not saved: it has been moved or deleted.");
	expect(await page.evaluate(() => window.t.names())).toEqual([]);
	await message(page).locator("button", { hasText: "Save as" }).click();
	await wait_until_saved(page);
	expect(await state(page)).toMatchObject({ name: "again.png", handle: "again.png" });
	expect((await look(page, "again.png")).middle).toEqual(BLUE);
});

test("a file that was changed elsewhere is not overwritten unasked: another window, another program, an older copy from Recent", async ({ page, context, guard }) => {
	guard.allowErrors.push(/it was changed elsewhere/);
	const GREEN = [0, 255, 0, 255];
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	const other = await context.newPage();
	await prepare(other);
	await openJust(other);
	await other.evaluate(async () => {
		const handle = await window.t.file("red.png");
		(await import("/src/functions.js")).open_from_file(await handle.getFile(), handle);
	});
	await expect.poll(() => state(other)).toMatchObject({ name: "red.png" });
	await paint(other, "#00ff00");
	await other.keyboard.press("Control+s");
	await wait_until_saved(other);
	// This window has the older one.
	const changed = "The file was not saved: it was changed elsewhere since it was opened here.";
	await page.bringToFront();
	await paint(page);
	await page.keyboard.press("Control+s");
	await expect(message(page)).toContainText(changed);
	await message(page).locator("button", { hasText: "Cancel" }).click();
	expect((await look(page, "red.png")).middle).toEqual(GREEN);
	expect(await state(page)).toMatchObject({ saved: false, handle: "red.png" });
	// It knows that after a reload, too.
	await waitForAutosave(page);
	await page.reload();
	await expect.poll(() => state(page)).toMatchObject({ name: "red.png", saved: false });
	await page.keyboard.press("Control+s");
	await expect(message(page)).toContainText(changed);
	await message(page).locator("button", { hasText: "Overwrite" }).click();
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
	// From then on it is its own again, also after a reload.
	await paint(page, "#ff0000");
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	await expect.poll(() => stored_file(page)).toMatchObject({ saved: true });
	await page.waitForTimeout(1500);
	await page.reload();
	await expect.poll(() => state(page)).toMatchObject({ name: "red.png", saved: true });
	await paint(page);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
	await expect(message(page)).toHaveCount(0);
});

test("Ctrl+S held down or pressed again while the file is being written: one after the other, with what was drawn since", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	await paint(page);
	await page.evaluate(() => {
		window.t.at_once = window.t.most = 0;
		window.t.before_writing = async () => {
			window.t.most = Math.max(window.t.most, ++window.t.at_once);
			await new Promise((resolve) => setTimeout(resolve, 600));
			window.t.at_once--;
		};
	});
	await page.keyboard.down("Control");
	await page.keyboard.down("s");
	for (let i = 0; i < 5; i++) await page.keyboard.down("s"); // (the key repeats)
	await page.keyboard.up("s");
	await page.keyboard.up("Control");
	await expect.poll(() => page.evaluate(() => window.t.at_once)).toBe(1);
	await paint(page, "#00ff00");
	await page.keyboard.press("Control+s");
	await page.keyboard.press("Control+s");
	expect(await page.evaluate(() => saved)).toBe(false);
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual([0, 255, 0, 255]);
	await page.waitForTimeout(900);
	expect(await page.evaluate(() => [window.t.opened, window.t.most])).toEqual([2, 1]);
});

test("another drawing opened while a file is written, or while the browser asks: each file gets its own", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	const open_other = () => page.evaluate(async () => {
		saved = true; // (not asked about)
		const handle = await window.t.make("other.png", "#00ff00");
		(await import("/src/functions.js")).open_from_file(await handle.getFile(), handle);
	});
	// While it is written.
	await open_file(page, "red.png");
	await paint(page);
	await page.evaluate(() => { window.t.before_writing = () => new Promise((resolve) => { window.go_on = resolve; }); });
	await page.keyboard.press("Control+s");
	await expect.poll(() => page.evaluate(() => "go_on" in window)).toBe(true);
	await open_other();
	await expect.poll(() => state(page)).toMatchObject({ name: "other.png" });
	await paint(page, "#ffff00");
	await page.evaluate(() => { window.t.before_writing = null; window.go_on(); });
	await expect.poll(() => middle_of(page, "red.png")).toEqual(BLUE);
	expect(await state(page)).toEqual({ name: "other.png", format: "image/png", saved: false, handle: "other.png" });
	expect((await look(page, "other.png")).middle).toEqual([0, 255, 0, 255]);
	// While the browser asks: the answer is for the drawing before, as it was when it was saved.
	await page.evaluate(() => { window.t.permission = () => new Promise((resolve) => { window.answer = resolve; }); });
	await page.keyboard.press("Control+s");
	await expect.poll(() => page.evaluate(() => "answer" in window)).toBe(true);
	await page.evaluate(async () => { saved = true; (await import("/src/functions.js")).file_new(); });
	await paint(page, "#ff00ff");
	await page.evaluate(() => { window.answer("granted"); });
	await expect.poll(() => middle_of(page, "other.png")).toEqual([255, 255, 0, 255]);
	expect(await state(page)).toEqual({ name: "Untitled", format: "image/png", saved: false, handle: null });
});

test("layers: the question comes before the file is touched; Continue writes into it", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	const before = await look(page, "red.png");
	await add_layer(page);
	await paint(page);
	await page.keyboard.press("Control+s");
	await expect(message(page)).toContainText("The file will have all layers in one picture.");
	await message(page).locator("button", { hasText: "Cancel" }).click();
	expect(await look(page, "red.png")).toEqual(before);
	expect(await page.evaluate(() => [window.t.asked, window.t.opened, saved])).toEqual([0, 0, false]);
	await page.keyboard.press("Control+s");
	await message(page).locator("button", { hasText: "Continue" }).click();
	await wait_until_saved(page);
	expect(await look(page, "red.png")).toMatchObject({ format: "image/png", middle: BLUE });
	expect(await page.evaluate(() => current_history_node.layers.list.length)).toBe(2);
	// Asked once for each drawing.
	await paint(page, "#ff0000");
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual(RED);
	await expect(message(page)).toHaveCount(0);
});

test("a project keeps its layers in its file; the Win98 UI saves none into it", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	const project = readFileSync(new URL("./files/paint-three-layers.paint", import.meta.url)).toString("base64");
	await page.evaluate(async (project) => {
		const handle = await window.t.file("three.paint");
		await window.t.write(handle, Uint8Array.from(atob(project), (c) => c.charCodeAt(0)));
		(await import("/src/functions.js")).open_from_file(await handle.getFile(), handle);
	}, project);
	await expect.poll(() => state(page)).toMatchObject({ name: "three.paint", handle: "three.paint" });
	await paint(page);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	const written = await look(page, "three.paint");
	expect(written).toMatchObject({ format: "application/x-paint", layers: 3 });
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect.poll(() => state(page)).toMatchObject({ name: "three", format: "image/png", handle: null });
	await message(page).locator("button").first().click();
	await paint(page, "#ff0000");
	await page.keyboard.press("Control+s");
	await expect(own_window(page)).toHaveCount(1);
	expect(await look(page, "three.paint")).toEqual(written);
});

test("a big picture gets into its file whole", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	await page.evaluate(async () => {
		(await import("/src/functions.js")).resize_canvas_and_save_dimensions(5000, 4000);
	});
	await paint(page);
	await page.keyboard.press("Control+s");
	await expect.poll(() => page.evaluate(() => saved), { timeout: 40_000 }).toBe(true);
	expect(await page.evaluate(async () => {
		const image = await createImageBitmap(await (await window.t.file("red.png")).getFile());
		return [image.width, image.height];
	})).toEqual([5000, 4000]);
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
});
// #endregion

// #region The file belongs to the drawing
test("a reload, File > Recent and a window that closes at once keep the file; the browser is asked only when it is saved", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	await page.waitForFunction(() => navigator.serviceWorker.controller);
	await open_file(page, "red.jpg", "#ff0000", "image/jpeg");
	await waitForAutosave(page);
	const id = await page.evaluate(() => location.hash.replace("#local:", ""));
	await expect.poll(() => stored_file(page)).toEqual({ name: "red.jpg", format: "image/jpeg", saved: true, handle: "red.jpg" });
	await page.reload();
	await expect.poll(() => state(page)).toEqual({ name: "red.jpg", format: "image/jpeg", saved: true, handle: "red.jpg" });
	// Left for another one, and opened again.
	await open_file(page, "green.png", "#00ff00");
	await page.evaluate(async (id) => { (await import("/src/sessions.js")).open_drawing(id); }, id);
	await expect.poll(() => state(page)).toMatchObject({ name: "red.jpg", handle: "red.jpg" });
	// Reloaded right after a stroke: the Service Worker stores the picture, and the file with it.
	await paint(page);
	await page.reload();
	await expect.poll(() => state(page)).toEqual({ name: "red.jpg", format: "image/jpeg", saved: false, handle: "red.jpg" });
	expect(await page.evaluate(() => window.t.asked)).toBe(0);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect(await look(page, "red.jpg")).toMatchObject({ format: "image/jpeg", middle: BLUE });
	expect(await page.evaluate(() => window.t.asked)).toBe(1);
	expect((await look(page, "green.png")).middle).toEqual([0, 255, 0, 255]);
});

for (const [family, open] of families) {
	test(`${family}: after Save as, a reload keeps the name, the format and that it is saved`, async ({ page }) => {
		await prepare(page);
		await open(page);
		await paint(page);
		await waitForAutosave(page);
		const save_as = async (name) => {
			await page.evaluate(async () => { (await import("/src/functions.js")).file_save_as(); });
			await own_window(page).locator(".file-name").fill(name);
			await Promise.all([page.waitForEvent("download"), own_window(page).locator("button", { hasText: "Save" }).click()]);
			await wait_until_saved(page);
		};
		await save_as("kept.jpg");
		await expect.poll(() => stored_file(page)).toEqual({ name: "kept.jpg", format: "image/jpeg", saved: true, handle: undefined });
		await page.reload();
		await expect.poll(() => state(page)).toEqual({ name: "kept.jpg", format: "image/jpeg", saved: true, handle: null });
		await page.evaluate(async () => { (await import("/src/functions.js")).file_new(); });
		// Also an empty canvas, which is stored only because it is a file now.
		await save_as("empty.png");
		await expect.poll(() => stored_file(page)).toMatchObject({ name: "empty.png", saved: true });
	});
}

test("without recent drawings nothing of the file is kept", async ({ page }) => {
	await page.addInitScript(() => { localStorage["jspaint recent drawings"] = "off"; });
	await prepare(page);
	await openJust(page);
	await open_file(page, "red.png");
	await waitForAutosave(page);
	await paint(page);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
	await page.waitForTimeout(1500);
	expect(await stored_file(page)).toBe(undefined);
	await page.reload();
	await expect.poll(() => page.evaluate(() => main_canvas.width)).toBe(300);
	expect(await state(page)).toMatchObject({ name: "Untitled", handle: null });
});
// #endregion

// #region The system's windows
test("Just: Save as is the system's window: name, types, folder; the name decides the format", async ({ page }) => {
	await prepare(page, { pickers: true });
	await openJust(page);
	await open_file(page, "photo.png");
	for (const [name, format] of [
		["x.png", "image/png"], ["x.jpg", "image/jpeg"], ["x.JPE", "image/jpeg"], ["x.dib", "image/bmp"], ["x.tif", "image/tiff"], ["x.webp", "image/webp"], ["x.paint", "application/x-paint"],
		["bare", "image/png"], ["x.xyz", "image/png"], ["x.gif", "image/png"], // (none, or one that cannot be written: the one that was asked for)
	]) {
		await page.evaluate((name) => { window.t.answer = name; file_format = "image/png"; }, name); // eslint-disable-line no-global-assign
		await paint(page);
		await page.keyboard.press("F12");
		await expect.poll(() => state(page), name).toEqual({ name, format, saved: true, handle: name });
		expect(await look(page, name), name).toMatchObject({ format, middle: BLUE });
	}
	const windows = await page.evaluate(() => window.t.windows);
	expect(windows[0]).toMatchObject({ suggestedName: "photo.png", startIn: "photo.png" });
	expect(windows[0].types.map(({ accept }) => accept)).toEqual([
		{ "image/png": [".png"] }, { "image/webp": [".webp"] }, { "image/tiff": [".tif", ".tiff"] }, { "image/jpeg": [".jpg", ".jpeg", ".jpe", ".jfif"] }, { "image/bmp": [".bmp", ".dib"] },
	]);
	expect(windows[1].suggestedName).toBe("x.png");
	expect(windows[4].suggestedName).toBe("x.png"); // (after x.dib)
	await expect(own_window(page)).toHaveCount(0);
	// And Ctrl+S goes on in the last one.
	await paint(page, "#ff0000");
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect((await look(page, "x.gif")).middle).toEqual(RED);
	expect(await page.evaluate(() => window.t.windows.length)).toBe(10);
});

test("Just: File > Save as > JPEG picture offers only that, a project only a project; GIF says that it cannot", async ({ page }) => {
	await prepare(page, { pickers: true });
	await openJust(page);
	await paint(page);
	const choose = async (item) => {
		await page.locator(".just-menu-row .menu-button", { hasText: "File" }).click();
		await page.locator(".menu-popup:visible .menu-item", { hasText: /^Save as(?! project)/ }).first().click();
		await page.locator(".menu-popup:visible .menu-item", { hasText: item }).click();
	};
	await choose("JPEG picture"); // (canceled: there is no answer)
	await expect.poll(() => page.evaluate(() => window.t.windows.at(-1))).toMatchObject({ suggestedName: "Untitled.jpg", types: [{ accept: { "image/jpeg": [".jpg", ".jpeg", ".jpe", ".jfif"] } }] });
	expect(await page.evaluate(() => window.t.windows.at(-1).types.length)).toBe(1);
	expect(await state(page)).toEqual({ name: "Untitled", format: "image/png", saved: false, handle: null });
	await choose("Other format");
	await expect.poll(() => page.evaluate(() => window.t.windows.at(-1).types.length)).toBe(5);
	await choose("GIF picture");
	await expect(message(page)).toContainText("Your browser does not support writing images in this file format.");
	await message(page).locator("button", { hasText: "OK" }).click();
	expect(await page.evaluate(() => window.t.windows.length)).toBe(2);
	// A project, also under another name: its layers would be lost without a question.
	await page.evaluate(() => { window.t.answer = "layers.png"; });
	await page.keyboard.press("Control+Shift+s");
	await wait_until_saved(page);
	expect(await page.evaluate(() => window.t.windows.at(-1).types.map(({ accept }) => accept))).toEqual([{ "application/x-paint": [".paint"] }]);
	expect(await state(page)).toMatchObject({ name: "layers.png", format: "application/x-paint" });
	expect(await look(page, "layers.png")).toMatchObject({ format: "application/x-paint" });
	// Nothing was asked of the browser: its window is the permission.
	expect(await page.evaluate(() => window.t.asked)).toBe(0);
});

test("Just: nothing empty stays where a file could not be written", async ({ page, guard }) => {
	guard.allowErrors.push(/The file could not be saved|Failed to save document/);
	await prepare(page, { pickers: true });
	await openJust(page);
	await paint(page);
	await page.evaluate(() => {
		window.t.answer = "new.jpg";
		window.t.before_writing = () => { throw new DOMException("No room", "QuotaExceededError"); };
	});
	await page.keyboard.press("F12");
	await expect(message(page)).toContainText("The file could not be saved.");
	expect(await page.evaluate(() => window.t.names())).toEqual([]);
	expect(await state(page)).toEqual({ name: "Untitled", format: "image/png", saved: false, handle: null });
	await page.evaluate(() => { window.t.before_writing = null; });
	await message(page).locator("button", { hasText: "Save as" }).click();
	await wait_until_saved(page);
	expect(await page.evaluate(() => window.t.names())).toEqual(["new.jpg"]);
	// The picture could not be packed.
	await page.evaluate(() => {
		window.t.answer = "other.jpg";
		HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null); };
	});
	await page.keyboard.press("F12");
	await expect(message(page)).toContainText("Failed to save document.");
	expect(await page.evaluate(() => window.t.names())).toEqual(["new.jpg"]);
	expect(await state(page)).toMatchObject({ name: "new.jpg", handle: "new.jpg" });
});

test("Just: File > Open is the system's window, and Ctrl+S writes back; canceled, nothing happens", async ({ page }) => {
	await prepare(page, { pickers: true });
	await openJust(page);
	await page.keyboard.press("Control+o");
	await expect.poll(() => page.evaluate(() => window.t.windows.length)).toBe(1);
	expect(await state(page)).toMatchObject({ name: "Untitled" });
	await page.evaluate(async () => {
		await window.t.make("red.png", "#ff0000");
		window.t.answer = "red.png";
	});
	await page.keyboard.press("Control+o");
	await expect.poll(() => state(page)).toMatchObject({ name: "red.png", handle: "red.png" });
	await paint(page);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
});

test("the Win98 UI and a phone keep our window and the page's own way to open", async ({ page, browser, baseURL }) => {
	const check = async (page) => {
		page.on("filechooser", () => { }); // (caught from now on: asked for only with the click, it can be too late, and the window is canceled)
		await page.evaluate(() => { window.t.answer = "x.png"; });
		const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.evaluate(async () => { (await import("/src/functions.js")).file_open(); })]);
		expect(chooser.isMultiple()).toBe(false);
		await page.evaluate(async () => { (await import("/src/functions.js")).file_save_as(); });
		await expect(own_window(page)).toHaveCount(1);
		expect(await page.evaluate(() => window.t.windows)).toEqual([]);
	};
	await prepare(page, { pickers: true });
	await openApp(page);
	await check(page);
	const context = await browser.newContext({ baseURL, viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true });
	const phone = await context.newPage();
	await prepare(phone, { pickers: true });
	await openJust(phone);
	await check(phone);
	await context.close();
});

test("a file dropped on the window is written back where the browser gives it, and is a copy elsewhere", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	const drop = (name, with_handle) => page.evaluate(async ([name, with_handle]) => {
		const handle = await window.t.make(name, "#ff0000");
		const dt = new DataTransfer();
		dt.items.add(await handle.getFile());
		if (with_handle !== null) {
			DataTransferItem.prototype.getAsFileSystemHandle = () => (with_handle ? Promise.resolve(handle) : Promise.reject(new DOMException("Gone", "NotFoundError")));
		}
		document.querySelector(".canvas-area").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
	}, [name, with_handle]);
	for (const [name, with_handle] of [["copy.png", null], ["same.png", true], ["gone.png", false]]) {
		await drop(name, with_handle);
		await expect.poll(() => state(page)).toMatchObject({ name, handle: with_handle ? name : null });
	}
});

test("Brave as it comes: a file from the file manager is written, one from File > Open is saved as a new one", async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, "launchQueue", { value: { setConsumer: (consumer) => { window.launch = consumer; } } });
	});
	page.on("filechooser", () => { }); // (caught from now on, as above)
	await prepare(page);
	await openJust(page);
	expect(await page.evaluate(() => "showSaveFilePicker" in window)).toBe(false);
	await page.evaluate(async () => { window.launch({ files: [await window.t.make("red.png", "#ff0000")] }); });
	await expect.poll(() => state(page)).toMatchObject({ name: "red.png", handle: "red.png" });
	await paint(page);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	expect((await look(page, "red.png")).middle).toEqual(BLUE);
	const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Control+o")]);
	await chooser.setFiles({ name: "page.png", mimeType: "image/png", buffer: readFileSync("app/images/icons/32x32.png") });
	await expect.poll(() => state(page)).toMatchObject({ name: "page.png", handle: null });
	await page.keyboard.press("Control+s");
	await expect(own_window(page).locator(".file-name")).toHaveValue("page.png");
	expect(await page.evaluate(() => undos.length)).toBe(0);
});
// #endregion

// #region What the review before 3.2.0 found
/** Files with more in them than the app shows, made in the page. @param {import("@playwright/test").Page} page @param {string} kind @param {string} name */
const open_file_with_more = async (page, kind, name) => {
	const size = await page.evaluate(async ([kind, name]) => {
		const bytes_of = async (type) => new Uint8Array(await (await (await window.t.make("source", "#ff0000", type)).getFile()).arrayBuffer());
		const u24 = (value) => [value & 255, value >> 8 & 255, value >> 16];
		const u32 = (value) => [...u24(value), value >>> 24];
		const text = (letters) => [...letters].map((letter) => letter.charCodeAt(0));
		const make = {
			/** Pages of 30 x 20 pixels, RGB, not packed. */
			tiff: (pages) => {
				const [w, h] = [30, 20];
				const part = 8 + 2 + 10 * 12 + 4 + w * h * 3;
				const file = new DataView(new ArrayBuffer(8 + pages * part));
				[0x49, 0x49, 42, 0, 8].forEach((byte, i) => { file.setUint8(i, byte); });
				for (let page = 0; page < pages; page++) {
					const at = 8 + page * part;
					const bits = at + 2 + 10 * 12 + 4;
					file.setUint16(at, 10, true);
					[[256, 4, 1, w], [257, 4, 1, h], [258, 3, 3, bits], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, bits + 8], [277, 3, 1, 3], [278, 4, 1, h], [279, 4, 1, w * h * 3], [284, 3, 1, 1]].forEach(([tag, type, count, value], i) => {
						file.setUint16(at + 2 + i * 12, tag, true);
						file.setUint16(at + 4 + i * 12, type, true);
						file.setUint32(at + 6 + i * 12, count, true);
						file.setUint32(at + 10 + i * 12, value, true);
					});
					file.setUint32(at + 2 + 10 * 12, page < pages - 1 ? at + part : 0, true);
					[0, 2, 4].forEach((i) => { file.setUint16(bits + i, 8, true); });
					new Uint8Array(file.buffer).fill(200, bits + 8, bits + 8 + w * h * 3);
				}
				return new Uint8Array(file.buffer);
			},
			/** An animated PNG, of one frame: the picture itself. */
			png: async () => {
				const png = await bytes_of("image/png");
				const chunk = (type, data) => {
					const bytes = [...text(type), ...data];
					let crc = -1;
					for (const byte of bytes) {
						crc ^= byte;
						for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 ? 0xEDB88320 : 0);
					}
					return [...u32(data.length).reverse(), ...bytes, ...u32(~crc).reverse()];
				};
				const frames = [...chunk("acTL", [0, 0, 0, 1, 0, 0, 0, 0]), ...chunk("fcTL", [0, 0, 0, 0, ...png.slice(16, 24), 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 10, 0, 0])];
				return new Uint8Array([...png.slice(0, 33), ...frames, ...png.slice(33)]);
			},
			/** An animation of one frame. */
			webp: async () => {
				const webp = await bytes_of("image/webp");
				let at = 12; // (after its other parts, e.g. a color profile, comes the picture)
				const read_size = () => new DataView(webp.buffer).getUint32(at + 4, true);
				while (!/VP8[ L]/.test(String.fromCharCode(...webp.slice(at, at + 4)))) at += 8 + read_size() + read_size() % 2;
				const frame = [...webp.slice(at, at + 8 + read_size() + read_size() % 2)];
				const size = [...u24(299), ...u24(199)];
				const anmf = [...u24(0), ...u24(0), ...size, ...u24(100), 0, ...frame];
				const rest = [...text("WEBPVP8X"), ...u32(10), 2, 0, 0, 0, ...size, ...text("ANIM"), ...u32(6), 0, 0, 0, 0, 0, 0, ...text("ANMF"), ...u32(anmf.length), ...anmf];
				return new Uint8Array([...text("RIFF"), ...u32(rest.length), ...rest]);
			},
		};
		const handle = await window.t.file(name);
		await window.t.write(handle, kind === "tiff" ? make.tiff(2) : kind === "one page" ? make.tiff(1) : await make[kind]());
		const file = await handle.getFile();
		(await import("/src/functions.js")).open_from_file(file, handle);
		return file.size;
	}, [kind, name]);
	await expect.poll(() => page.evaluate(() => file_name)).toBe(name);
	return size;
};

for (const [family, open] of families) {
	test(`${family}: a file with pages, an animation or raw data in it is not written over: said so, and Save is Save as`, async ({ page }) => {
		await prepare(page);
		await open(page);
		for (const [kind, name] of [["tiff", "scan.tif"], ["png", "moves.png"], ["webp", "moves.webp"], ["one page", "photo.NEF"]]) {
			const size = await open_file_with_more(page, kind, name);
			await expect(message(page), name).toContainText("more in it than this one picture");
			await message(page).getByRole("button", { name: "OK" }).click();
			expect(await state(page), name).toMatchObject({ name, handle: null, saved: true });
			await paint(page);
			await page.keyboard.press("Control+s");
			await expect(own_window(page), name).toBeVisible();
			await own_window(page).getByRole("button", { name: "Cancel" }).click();
			expect(await page.evaluate(async (name) => (await (await window.t.file(name)).getFile()).size, name), name).toBe(size);
			await page.evaluate(() => { saved = true; });
		}
		expect(await page.evaluate(() => window.t.opened)).toBe(0);
		// One page, and called what it is: written, as before.
		await open_file_with_more(page, "one page", "page.TIFF");
		expect(await state(page)).toMatchObject({ handle: "page.TIFF" });
		await expect(message(page)).toHaveCount(0);
	});
}

test("Save as while Ctrl+S still writes: the drawing goes with the new file, whichever is ready first", async ({ page }) => {
	await prepare(page, { pickers: true });
	await openJust(page);
	await open_file(page, "a.png");
	await paint(page);
	await page.evaluate(() => {
		window.t.answer = "b.jpg";
		window.t.before_writing = () => {
			window.t.before_writing = null; // (only the first one waits)
			return new Promise((resolve) => { window.t.go_on = resolve; });
		};
	});
	await page.keyboard.press("Control+s");
	await page.waitForFunction(() => window.t.go_on);
	await page.keyboard.press("F12");
	await expect.poll(() => state(page)).toMatchObject({ name: "b.jpg", handle: "b.jpg" });
	await page.evaluate(() => { window.t.go_on(); });
	await expect.poll(async () => (await look(page, "a.png")).middle).toEqual(BLUE);
	await page.waitForTimeout(200);
	expect(await state(page)).toMatchObject({ name: "b.jpg", format: "image/jpeg", handle: "b.jpg", saved: true });
});

test("an answer about one drawing does nothing to the one opened meanwhile", async ({ page, guard }) => {
	guard.allowErrors.push(/changed elsewhere/);
	await prepare(page);
	await openJust(page);
	await open_file(page, "a.png");
	await paint(page);
	await page.waitForTimeout(20);
	await page.evaluate(async () => { await window.t.make("a.png", "#00ff00", "image/png"); });
	await page.keyboard.press("Control+s");
	await expect(message(page)).toContainText("changed elsewhere");
	await page.evaluate(() => { saved = true; });
	await open_file(page, "b.png");
	await paint(page);
	await message(page).getByRole("button", { name: "Overwrite" }).click();
	await page.waitForTimeout(400);
	expect((await look(page, "b.png")).middle).toEqual(RED);
	expect(await page.evaluate(() => window.t.opened)).toBe(0);
});

test("the graphics memory is lost: Ctrl+S does not write the blank canvas into the file; opened again, it has its file", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	await open_file(page, "a.png");
	await paint(page);
	await page.keyboard.press("Control+s");
	await wait_until_saved(page);
	await waitForAutosave(page);
	await expect.poll(() => stored_file(page)).toMatchObject({ handle: "a.png" });
	await page.evaluate(() => {
		sessionStorage["jspaint canvas lost"] = Date.now(); // (the second time: the app stays open)
		main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
		main_canvas.dispatchEvent(new Event("contextlost"));
		main_canvas.dispatchEvent(new Event("contextrestored"));
	});
	await message(page).getByRole("button", { name: "OK" }).click();
	await page.keyboard.press("Control+s");
	await expect(own_window(page)).toBeVisible();
	expect((await look(page, "a.png")).middle).toEqual(BLUE);
	await page.reload();
	await expect.poll(() => state(page)).toMatchObject({ name: "a.png", handle: "a.png" });
});

test("a project over the limits is refused before the system's window empties the chosen file", async ({ page, guard }) => {
	guard.allowErrors.push(/could not be saved/);
	await prepare(page, { pickers: true });
	await openJust(page);
	await paint(page);
	await page.evaluate(async () => {
		await window.t.write(await window.t.file("old.paint"), "the old one");
		window.t.answer = "old.paint";
		const { empty_picture } = await import("/src/picture-snapshots.js");
		const empty = empty_picture(main_canvas.width, main_canvas.height);
		(await import("/src/functions.js")).change_layers("Many", ({ list, active, background }) => ({ background, active, list: [...list, ...Array.from({ length: 1000 }, () => ({ hidden: false, picture: empty }))] }));
	});
	await page.keyboard.press("Control+Shift+S");
	await expect(message(page)).toContainText("The file could not be saved.");
	expect(await page.evaluate(async () => (await (await window.t.file("old.paint")).getFile()).size)).toBe(11);
});

test("the browser's Back to a drawing nobody drew on: an empty one, not the last one under a second name", async ({ page }) => {
	await prepare(page);
	await openJust(page);
	const first = await page.evaluate(() => location.hash);
	await open_file(page, "a.png");
	const second = await page.evaluate(() => location.hash);
	await paint(page);
	await page.goBack();
	expect(await page.evaluate(() => location.hash)).toBe(first);
	await expect.poll(() => state(page)).toMatchObject({ name: "Untitled", handle: null, saved: true });
	const middle = () => page.evaluate(() => [...main_ctx.getImageData(150, 100, 1, 1).data].map((value) => Math.round(value / 51) * 51));
	expect(await middle()).toEqual([255, 255, 255, 255]);
	await page.goForward();
	expect(await page.evaluate(() => location.hash)).toBe(second);
	await expect.poll(middle).toEqual(BLUE);
	expect(await state(page)).toMatchObject({ name: "a.png", handle: "a.png", saved: false });
});
// #endregion
