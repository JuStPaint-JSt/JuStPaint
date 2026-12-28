// What the autosave writes and what it leaves alone: a canvas nobody drew on leaves nothing (D-079).
/* global main_ctx, saved:writable, undos */ // eslint-disable-line no-unused-vars
import { test, expect } from "./fixtures.js";
import { menu, openApp, openJust, waitForAutosave } from "./helpers.js";

/** Counts what costs time in an autosave: pictures copied for the Worker or packed on the page, and files read. */
const count_work = (page) => page.addInitScript(() => {
	window.work = { copied: 0, packed: 0, files_read: 0 };
	const { createImageBitmap } = window;
	window.createImageBitmap = (source, ...rest) => {
		window.work.copied += source instanceof HTMLCanvasElement ? 1 : 0;
		return createImageBitmap(source, ...rest);
	};
	const { toBlob } = HTMLCanvasElement.prototype;
	HTMLCanvasElement.prototype.toBlob = function (...args) {
		window.work.packed++;
		return toBlob.apply(this, args);
	};
	const { arrayBuffer } = Blob.prototype;
	Blob.prototype.arrayBuffer = function (...args) {
		window.work.files_read++;
		return arrayBuffer.apply(this, args);
	};
});
const start_counting = (page) => page.evaluate(() => { Object.assign(window.work, { copied: 0, packed: 0, files_read: 0 }); });
const work = (page) => page.evaluate(() => window.work);

/** Lets the timer of the autosave (1 s) and what it starts pass. */
const quiet = (page) => page.waitForTimeout(2200);
const id_of = (page) => page.evaluate(() => location.hash.replace("#local:", ""));
/** All that is stored: by the drawing's id, with a sum over the bytes of each picture and the color in the middle. */
const stored = (page) => page.evaluate(async () => {
	const { autosave_store } = await import("/src/storage.js");
	const sum = async (blob) => blob && new Uint8Array(await new Response(blob).arrayBuffer()).reduce((hash, byte) => Math.imul(hash ^ byte, 16777619), 2166136261);
	const all = {};
	for (const [key, { image, file, saved, layers }] of await autosave_store.entries()) {
		const ctx = new OffscreenCanvas(1, 1).getContext("2d");
		const bitmap = await createImageBitmap(image);
		ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
		all[key.replace("image#", "")] = {
			sum: await sum(image),
			file,
			saved,
			middle: [...ctx.getImageData(0, 0, 1, 1).data].map((value) => Math.round(value / 51) * 51),
			layers: layers && { active: layers.active, sums: await Promise.all(layers.list.map(({ image }) => sum(image))) },
		};
	}
	return all;
});
const file_new = (page) => page.evaluate(async () => {
	saved = true; // (not asked about)
	(await import("/src/functions.js")).file_new();
});
/** A blue rectangle over the middle, as one step. */
const paint = (page, color = "#0000ff") => page.evaluate(async (color) => {
	(await import("/src/functions.js")).undoable({ name: "Test" }, () => {
		main_ctx.fillStyle = color;
		main_ctx.fillRect(100, 50, 100, 100);
	});
}, color);
const undo = (page) => page.evaluate(async () => { (await import("/src/functions.js")).undo(); });

// #region Nothing drawn
for (const [name, open] of [["Just", openJust], ["Win98", openApp]]) {
	test(`${name}: a start stores nothing, and no Worker starts, until somebody draws`, async ({ page }) => {
		const workers = [];
		page.on("worker", (worker) => { workers.push(worker.url()); });
		await count_work(page);
		await open(page);
		await start_counting(page);
		await quiet(page);
		expect(await stored(page)).toEqual({});
		// (The Worker of the canvas: none. And closing the window hands over nothing.)
		expect(workers).toEqual([]);
		await page.reload();
		await page.waitForFunction(() => document.readyState === "complete" && typeof undos !== "undefined");
		await quiet(page);
		expect(await stored(page)).toEqual({});
		expect(await work(page)).toMatchObject({ copied: 0, packed: 0 });
		await paint(page);
		await waitForAutosave(page);
		const id = await id_of(page);
		expect(Object.keys(await stored(page))).toEqual([id]);
		// File > New: the drawing stays, the new empty one is not there.
		await file_new(page);
		await quiet(page);
		expect(await id_of(page)).not.toBe(id);
		expect(Object.keys(await stored(page))).toEqual([id]);
		// Nor when it is left again, or closed.
		await file_new(page);
		await page.evaluate(() => { window.dispatchEvent(new Event("pagehide")); });
		await quiet(page);
		expect(Object.keys(await stored(page))).toEqual([id]);
	});
}

test("Manage Storage is empty after the first start", async ({ page }) => {
	await openApp(page);
	await quiet(page);
	await menu(page, "File", "Manage Storage");
	await expect(page.locator(".storage-manager")).toContainText("All clear!");
});

test("an empty canvas somebody worked on is stored: a stroke taken back, a new size", async ({ page }) => {
	await openJust(page);
	await paint(page);
	await undo(page);
	await waitForAutosave(page);
	const first = await id_of(page);
	await file_new(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).resize_canvas_and_save_dimensions(320, 240); });
	await waitForAutosave(page);
	expect(Object.keys(await stored(page)).sort()).toEqual([first, await id_of(page)].sort());
});

test("a stroke drawn before the storage has answered is stored", async ({ page }) => {
	// The database opens 2.5 s late: the autosave's own time has passed by then.
	await page.addInitScript(() => {
		const { open } = IDBFactory.prototype;
		IDBFactory.prototype.open = function (...args) {
			const request = open.apply(this, args);
			Object.defineProperty(request, "onsuccess", {
				set(handler) { request.addEventListener("success", () => { setTimeout(handler, 2500); }); },
			});
			return request;
		};
	});
	await openJust(page);
	await paint(page);
	await page.waitForTimeout(1500);
	await waitForAutosave(page, { timeout: 15000 });
});

test("a link to a drawing that is gone starts an empty one, and stores nothing", async ({ page }) => {
	await openApp(page, "#local:gone");
	await quiet(page);
	expect(await stored(page)).toEqual({});
	await paint(page);
	await waitForAutosave(page);
	expect(Object.keys(await stored(page))).toEqual(["gone"]);
});
// #endregion
