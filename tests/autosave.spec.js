// What the autosave writes and what it leaves alone: a canvas nobody drew on leaves nothing (D-079),
// and a drawing that is left as it is stored gets only a new name and time, no new picture.
/* global current_history_node, file_name:writable, main_canvas, main_ctx, saved:writable, undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, menu, openApp, openJust, waitForAutosave } from "./helpers.js";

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
const no_work = { copied: 0, packed: 0, files_read: 0 };
const start_counting = (page) => page.evaluate(() => { Object.assign(window.work, { copied: 0, packed: 0, files_read: 0 }); });
const work = (page) => page.evaluate(() => window.work);

const open_file = (page, name, color, type = "image/png") => page.evaluate(async ([name, color, type]) => {
	const { open_from_file } = await import("/src/functions.js");
	const canvas = new OffscreenCanvas(300, 200);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 300, 200);
	const file = new File([await canvas.convertToBlob({ type })], name, { type });
	open_from_file(file);
	return name;
}, [name, color, type]).then((name) => expect.poll(() => page.evaluate(() => file_name)).toBe(name));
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
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];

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

// #region Left as it is stored
for (const type of ["image/png", "image/jpeg"]) {
	test(`a drawing left as it is stored: no picture is copied, packed or read again (${type})`, async ({ page }) => {
		await count_work(page);
		await openJust(page);
		await open_file(page, "red", "#ff0000", type);
		await waitForAutosave(page);
		await quiet(page); // (the Worker's answer is in the storage, and noted)
		const id = await id_of(page);
		const before = (await stored(page))[id];
		await start_counting(page);
		await file_new(page);
		await quiet(page);
		expect(await work(page)).toEqual(no_work);
		const after = (await stored(page))[id];
		expect(after).toEqual({ ...before, saved: expect.any(Number) });
		expect(after.saved).toBeGreaterThan(before.saved);
		expect(after.file).toEqual({ name: "red", format: type, saved: true });
		// It opens as it was.
		await page.evaluate(async (id) => { (await import("/src/sessions.js")).open_drawing(id); }, id);
		await expect.poll(() => page.evaluate(() => [file_name, main_canvas.width])).toEqual(["red", 300]);
		expect((await stored(page))[id].middle).toEqual(RED);
	});
}

test("its new name, and that a file has all of it, are stored; without recent drawings no name is", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.jpg", "#ff0000", "image/jpeg");
	await paint(page);
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	expect((await stored(page))[id].file).toEqual({ name: "red.jpg", format: "image/jpeg", saved: false });
	// (As Save As does.)
	await page.evaluate(() => { file_name = "blue.png"; file_format = "image/png"; saved = true; }); // eslint-disable-line no-undef
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id].file).toEqual({ name: "blue.png", format: "image/png", saved: true });
	expect((await stored(page))[id].middle).toEqual(BLUE);

	await open_file(page, "gray.png", "#333333");
	await waitForAutosave(page);
	await quiet(page);
	const second = await id_of(page);
	expect((await stored(page))[second].file.name).toBe("gray.png");
	await page.evaluate(() => { localStorage["jspaint recent drawings"] = "off"; });
	await file_new(page);
	await expect.poll(async () => (await stored(page))[second].file).toBe(undefined);
});

test("left with a change that is not stored yet: the change is stored", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	await paint(page);
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id].middle).toEqual(BLUE);
	expect((await stored(page))[id].file.name).toBe("red.png");
});

test("left while an older state is still being written: the last one is stored", async ({ page }) => {
	await page.addInitScript(() => {
		const { postMessage } = Worker.prototype;
		Worker.prototype.postMessage = function (...args) {
			setTimeout(() => { postMessage.apply(this, args); }, window.slow_worker ?? 0);
		};
	});
	await openJust(page);
	await open_file(page, "red.jpg", "#ff0000", "image/jpeg");
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	await page.evaluate(() => { window.slow_worker = 1500; });
	await paint(page);
	await page.waitForTimeout(1400); // (blue is on its way)
	await undo(page); // red again, the picture that is in the storage now
	await file_new(page);
	await page.waitForTimeout(4500);
	expect((await stored(page))[id].middle).toEqual(RED);
});

test("the last write failed: the drawing is stored when it is left; taken back to what is there, it stays there", async ({ page }) => {
	await page.addInitScript(() => {
		const { put } = IDBObjectStore.prototype;
		IDBObjectStore.prototype.put = function (...args) {
			if (window.disk_is_full) {
				this.transaction.abort();
				return undefined;
			}
			return put.apply(this, args);
		};
	});
	await openJust(page);
	await open_file(page, "red.jpg", "#ff0000", "image/jpeg");
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	const before = (await stored(page))[id];
	const fail = async () => {
		await page.evaluate(() => { window.disk_is_full = true; });
		await paint(page);
		await quiet(page);
		expect((await stored(page))[id].middle).toEqual(RED);
	};
	await fail();
	await undo(page);
	await file_new(page);
	await quiet(page);
	expect((await stored(page))[id].sum).toBe(before.sum);
	await page.evaluate(async (id) => {
		window.disk_is_full = false;
		(await import("/src/sessions.js")).open_drawing(id);
	}, id);
	await expect.poll(() => page.evaluate(() => [file_name, undos.length])).toEqual(["red.jpg", 0]);
	await quiet(page);
	await fail();
	await page.evaluate(() => { window.disk_is_full = false; });
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id].middle).toEqual(BLUE);
});

test("removed in Manage Storage while it is open, then left: it is stored again, as before", async ({ page }) => {
	await openApp(page);
	await open_file(page, "red.png", "#ff0000");
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	await menu(page, "File", "Manage Storage");
	await page.locator(".storage-manager .remove-button").first().click();
	await expect.poll(async () => Object.keys(await stored(page))).toEqual([]);
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id]?.middle).toEqual(RED);
});

test("the same drawing in two windows, by its link: the one left unchanged does not touch what the other stored", async ({ page, context }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	const other = await context.newPage();
	await openJust(other);
	await other.evaluate((id) => { location.hash = `local:${id}`; }, id);
	await expect.poll(() => other.evaluate(() => [file_name, main_canvas.width])).toEqual(["red.png", 300]);
	await paint(other);
	await waitForAutosave(other);
	await quiet(other);
	const newer = (await stored(page))[id];
	expect(newer.middle).toEqual(BLUE);
	expect(newer.file.saved).toBe(false);
	await file_new(page);
	await quiet(page);
	expect((await stored(page))[id]).toEqual(newer);
});

test("handed over to the Service Worker, then the window stays and the change is taken back: that is stored", async ({ page }) => {
	await openJust(page);
	await page.waitForFunction(() => navigator.serviceWorker.controller);
	await open_file(page, "red.jpg", "#ff0000", "image/jpeg");
	await waitForAutosave(page);
	await quiet(page);
	const id = await id_of(page);
	await paint(page);
	await page.evaluate(() => { window.dispatchEvent(new Event("pagehide")); });
	await expect.poll(async () => (await stored(page))[id].middle).toEqual(BLUE);
	await undo(page);
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id].middle).toEqual(RED);
});

test("layers: left as they are stored nothing is packed again; another active layer is stored", async ({ page }) => {
	await count_work(page);
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await page.evaluate(async () => {
		const { change_layers, undoable } = await import("/src/functions.js");
		const { empty_picture } = await import("/src/picture-snapshots.js");
		change_layers("Add", (layers) => ({ ...layers, list: [...layers.list, { picture: empty_picture(main_canvas.width, main_canvas.height), hidden: false }], active: 1 }));
		undoable({ name: "Test" }, () => {
			main_ctx.fillStyle = "#0000ff";
			main_ctx.fillRect(100, 50, 100, 100);
		});
	});
	const id = await id_of(page);
	await expect.poll(async () => (await stored(page))[id]?.layers?.active).toBe(1);
	await quiet(page);
	const before = (await stored(page))[id];
	expect(before.layers.sums.filter(Boolean)).toHaveLength(2);
	await start_counting(page);
	await file_new(page);
	await quiet(page);
	expect(await work(page)).toEqual(no_work);
	expect((await stored(page))[id]).toEqual({ ...before, file: { ...before.file, saved: true }, saved: expect.any(Number) });
	const left = (await stored(page))[id];
	await start_counting(page);
	await page.evaluate(async (id) => { (await import("/src/sessions.js")).open_drawing(id); }, id);
	await expect.poll(() => page.evaluate(() => current_history_node.layers?.list.length)).toBe(2);
	expect(await page.evaluate(() => current_history_node.layers.active)).toBe(1);
	await quiet(page);
	// Now it is the last one that was open; its pictures are not packed again for that.
	expect(await work(page)).toMatchObject({ copied: 0, packed: 0 });
	const opened = (await stored(page))[id];
	expect(opened).toEqual({ ...left, saved: expect.any(Number) });
	expect(opened.saved).toBeGreaterThan(left.saved);
	await page.evaluate(async () => { (await import("/src/functions.js")).select_layer(0); });
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id].layers.active).toBe(0);
	expect((await stored(page))[id].layers.sums).toEqual(before.layers.sums);
});

test("a random session: what is stored of each drawing is what was there when it was left", async ({ page }) => {
	test.setTimeout(240_000);
	let seed = 20261228;
	const random = (n) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return (seed >>> 8) % n;
	};
	await openJust(page);
	/** By id: its layers and file as they were when the drawing was left. (The pixels: `window.left`.) */
	const left = {};
	const look = (id) => page.evaluate(async (id) => {
		const { picture_as_shown } = await import("/src/sessions.js");
		const { deselect } = await import("/src/functions.js");
		deselect(); // (as every way out does)
		const picture = picture_as_shown(true);
		(window.left ??= {})[id] = picture.ctx.getImageData(0, 0, picture.width, picture.height).data;
		return {
			size: [picture.width, picture.height],
			layers: current_history_node.layers && [current_history_node.layers.active, current_history_node.layers.list.length],
			file: { name: file_name === "Untitled" ? "" : file_name, saved },
		};
	}, id);
	const check = async () => {
		// (After all writes that are on their way.)
		const all = await page.evaluate(async () => {
			await (await import("/src/sessions.js")).get_recent_drawings();
			const { autosave_store } = await import("/src/storage.js");
			return Object.fromEntries(await Promise.all((await autosave_store.entries()).map(async ([key, { image, layers, file }]) => {
				const bitmap = await createImageBitmap(image, { colorSpaceConversion: "none" });
				const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
				ctx.drawImage(bitmap, 0, 0);
				const id = key.replace("image#", "");
				const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
				return [id, {
					same_pixels: window.left[id]?.every((value, i) => Math.abs(value - data[i]) <= 2),
					size: [bitmap.width, bitmap.height],
					layers: layers ? [layers.active, layers.list.length] : null,
					file: { name: file.name, saved: file.saved },
				}];
			})));
		});
		for (const [id, what] of Object.entries(left)) {
			expect(all[id], id).toEqual({ ...what, same_pixels: true });
		}
	};
	const actions = {
		paint: () => page.evaluate(async ([x, y, color]) => {
			(await import("/src/functions.js")).undoable({ name: "Test" }, () => {
				main_ctx.fillStyle = color;
				main_ctx.fillRect(x, y, 60, 40);
			}, () => ({ x1: x, y1: y, x2: x + 60, y2: y + 40 }));
		}, [random(200), random(150), ["#f00", "#0f0", "#00f", "#ff0"][random(4)]]),
		undo: () => undo(page),
		redo: () => page.evaluate(async () => { if (redos.length) (await import("/src/functions.js")).redo(); }), // eslint-disable-line no-undef
		add_layer: () => page.evaluate(async () => {
			const { change_layers } = await import("/src/functions.js");
			const { empty_picture } = await import("/src/picture-snapshots.js");
			change_layers("Add", (layers) => ({ ...layers, list: [...layers.list, { picture: empty_picture(main_canvas.width, main_canvas.height), hidden: false }], active: layers.list.length }));
		}),
		other_layer: () => page.evaluate(async () => {
			const { layers } = current_history_node;
			if (layers) (await import("/src/functions.js")).select_layer((layers.active + 1) % layers.list.length);
		}),
		save: () => page.evaluate(() => { file_name = file_name === "Untitled" ? "saved.png" : file_name; saved = true; }),
		wait: () => page.waitForTimeout([200, 900, 1300, 2300][random(4)]),
	};
	const names = ["paint", "paint", "undo", "undo", "redo", "add_layer", "other_layer", "save", "wait", "wait", "wait"];
	let opened = 0;
	for (let round = 0; round < 14; round++) {
		for (let i = random(5); i >= 0; i--) {
			await actions[names[random(names.length)]]();
		}
		const id = await id_of(page);
		const known = Object.keys(left).filter((other) => other !== id);
		left[id] = await look(id);
		if (left[id].file.name === "" && left[id].file.saved) {
			delete left[id]; // (nobody drew on it)
		}
		await page.evaluate(() => { saved = Boolean(saved); window.was_saved = saved; });
		if (known.length && random(2)) {
			const next = known[random(known.length)];
			await page.evaluate(async (id) => {
				const { open_drawing } = await import("/src/sessions.js");
				open_drawing(id);
			}, next);
			const answer = page.locator(".window.message-box:visible button", { hasText: "Don't save" });
			if (!await page.evaluate(() => window.was_saved)) {
				await answer.click();
			}
			await expect.poll(() => id_of(page)).toBe(next);
			await expect.poll(() => page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual(left[next].size);
			await page.waitForTimeout(400);
		} else {
			opened++;
			await page.evaluate(() => { window.asked = !saved; });
			await page.evaluate(async (name) => {
				const { open_from_file } = await import("/src/functions.js");
				const canvas = new OffscreenCanvas(280, 200);
				const ctx = canvas.getContext("2d");
				ctx.fillStyle = "#eee";
				ctx.fillRect(0, 0, 280, 200);
				open_from_file(new File([await canvas.convertToBlob({ type: "image/png" })], name, { type: "image/png" }));
			}, `file ${opened}.png`);
			if (await page.evaluate(() => window.asked)) {
				await page.locator(".window.message-box:visible button", { hasText: "Don't save" }).click();
			}
			await expect.poll(() => page.evaluate(() => file_name)).toBe(`file ${opened}.png`);
		}
		await check();
	}
	expect(Object.keys(left).length).toBeGreaterThan(3);
});

test("a selection that is open: moved and left at once, it is stored where it is", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await page.evaluate(async () => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_SELECT"));
	});
	await dragOnCanvas(page, [0.4, 0.4], [0.7, 0.7]);
	await waitForAutosave(page, { timeout: 8000 }).catch(() => { }); // (the canvas has a hole there)
	await quiet(page);
	const id = await id_of(page);
	expect((await stored(page))[id].middle).toEqual(RED);
	await page.keyboard.press("Shift+ArrowRight");
	await page.evaluate(() => { selection.nudge(120, 0); }); // eslint-disable-line no-undef
	await file_new(page);
	await expect.poll(async () => (await stored(page))[id].middle).toEqual([255, 255, 255, 255]);
});
// #endregion
