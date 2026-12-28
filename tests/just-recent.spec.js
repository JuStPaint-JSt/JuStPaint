// File > Recent and "Earlier drawings" in the History window (D-079).
/* global file_format, file_name, main_canvas, main_ctx, saved, undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, openJust, waitForAutosave } from "./helpers.js";

const functions = "/src/functions.js";
/** Opens a one-color picture as a file, as File > Open does. */
const open_file = (page, name, color, type = "image/png") => page.evaluate(async ([functions, name, color, type]) => {
	const { open_from_file } = await import(functions);
	const canvas = new OffscreenCanvas(300, 200);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 300, 200);
	open_from_file(new File([await canvas.convertToBlob({ type })], name, { type }));
}, [functions, name, color, type]);
const wait_for_file = async (page, name) => {
	await expect.poll(() => page.evaluate(() => file_name)).toBe(name);
	await waitForAutosave(page);
};
const pixel = (page) => page.evaluate(() => [...main_ctx.getImageData(150, 100, 1, 1).data].map((value) => Math.round(value / 51) * 51));
const file_menu = (page) => page.locator(".menu-button", { hasText: "File" });
const recent = (page) => page.locator('.menu-item[aria-label="Recent"]');
const recent_items = (page) => page.locator(".menu-item:visible", { has: page.locator(".just-recent-thumbnail") });
const open_recent = async (page) => {
	await file_menu(page).click();
	await expect(recent(page)).not.toHaveAttribute("aria-disabled", "true");
	await recent(page).click();
	await expect(recent_items(page).first()).toBeVisible();
};
const labels = (page) => recent_items(page).evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
const question = (page) => page.locator(".window.message-box:visible");
const earlier = (page) => page.locator(".just-earlier-drawing");
/** The color in the middle of a small picture. */
const thumbnail_color = (canvas) => canvas.evaluate((canvas) => [...canvas.getContext("2d").getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data].map((value) => Math.round(value / 51) * 51));

test("File > Recent: the last drawings, named, each opens as it was; not the open one, not an empty canvas", async ({ page }) => {
	await openJust(page);
	// Nothing was drawn here before.
	await file_menu(page).click();
	await page.waitForTimeout(300);
	await expect(recent(page)).toHaveAttribute("aria-disabled", "true");
	await page.keyboard.press("Escape");

	await open_file(page, "red & round.png", "#ff0000");
	await wait_for_file(page, "red & round.png");
	await open_file(page, "blue.jpg", "#0000ff", "image/jpeg");
	await wait_for_file(page, "blue.jpg");
	await page.evaluate(async (functions) => { (await import(functions)).file_new(); }, functions);
	await open_recent(page);
	expect(await labels(page)).toEqual(["blue.jpg", "red & round.png"]);
	await expect.poll(() => thumbnail_color(recent_items(page).nth(0).locator("canvas"))).toEqual([0, 0, 255, 255]);
	await expect.poll(() => thumbnail_color(recent_items(page).nth(1).locator("canvas"))).toEqual([255, 0, 0, 255]);
	// They are copies, and the list says so.
	await expect(page.locator(".menu-item[disabled]:visible", { hasText: "without later changes to the files" })).toHaveCount(1);
	await recent_items(page).nth(1).click();
	await expect.poll(() => pixel(page)).toEqual([255, 0, 0, 255]);
	expect(await page.evaluate(() => [file_name, file_format, saved, undos.length, main_canvas.width])).toEqual(["red & round.png", "image/png", true, 0, 300]);
	expect(await page.title()).toContain("red & round.png");
	// Opened again, it is the last one; the format comes back too.
	await page.waitForTimeout(1500);
	await open_recent(page);
	expect(await labels(page)).toEqual(["blue.jpg"]);
	await recent_items(page).first().click();
	await expect.poll(() => pixel(page)).toEqual([0, 0, 255, 255]);
	expect(await page.evaluate(() => [file_name, file_format])).toEqual(["blue.jpg", "image/jpeg"]);
	await open_recent(page);
	expect(await labels(page)).toEqual(["red & round.png"]);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	// A reload keeps the name.
	await page.reload();
	await expect.poll(() => page.evaluate(() => typeof file_name === "undefined" ? "" : file_name)).toBe("blue.jpg");
});

test("File > Recent asks about unsaved changes; the drawing left behind is in the list", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	await page.evaluate(async (functions) => { (await import(functions)).file_new(); }, functions);
	await page.evaluate(async (functions) => {
		const { get_tool_by_id, select_tool } = await import(functions);
		select_tool(get_tool_by_id("TOOL_BRUSH"));
	}, functions);
	await dragOnCanvas(page, [0.2, 0.2], [0.4, 0.2]);
	await open_recent(page);
	await recent_items(page).first().click();
	await question(page).locator("button", { hasText: "Cancel" }).click();
	expect(await page.evaluate(() => [undos.length, saved])).toEqual([1, false]);
	await open_recent(page);
	await recent_items(page).first().click();
	await question(page).locator("button", { hasText: "Don't save" }).click();
	await expect.poll(() => pixel(page)).toEqual([255, 0, 0, 255]);
	expect(await page.evaluate(() => saved)).toBe(true);
	await open_recent(page);
	expect(await labels(page)).toEqual(["Untitled"]);
	// (Its stroke was handed over with it. It is in no file, so it still is not saved.)
	await recent_items(page).first().click();
	await expect.poll(() => page.evaluate(() => main_canvas.width)).not.toBe(300);
	expect(await page.evaluate(() => saved)).toBe(false);
	expect(await page.evaluate(() => {
		const { data } = main_ctx.getImageData(main_canvas.width * 0.3 - 20, main_canvas.height * 0.2 - 20, 40, 40);
		return data.some((value, i) => i % 4 === 0 && value < 100);
	})).toBe(true);
});

test("a drawing that is open in another window is not in the list, and does not open", async ({ page, context }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	const id = new URL(page.url()).hash.replace("#local:", "");
	const other = await context.newPage();
	await openJust(other);
	await file_menu(other).click();
	await other.waitForTimeout(300);
	await expect(recent(other)).toHaveAttribute("aria-disabled", "true");
	await other.keyboard.press("Escape");
	const hash = await other.evaluate(() => location.hash);
	await other.evaluate(async (id) => { (await import("/src/sessions.js")).open_drawing(id); }, id);
	await expect(question(other)).toContainText("open in another window");
	expect(await other.evaluate(() => location.hash)).toBe(hash);
});

test("a drawing that was removed since the list was made does not open", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	const hash = await page.evaluate(async () => {
		(await import("/src/sessions.js")).open_drawing("nothing-here");
		return location.hash;
	});
	await expect(question(page)).toContainText("removed in Manage storage");
	expect(await page.evaluate(() => [location.hash, file_name])).toEqual([hash, "red.png"]);
});

test("a window closed right after a stroke: the drawing keeps its name in the list", async ({ page, context }) => {
	await openJust(page);
	await page.waitForFunction(() => navigator.serviceWorker.controller);
	await open_file(page, "red.jpg", "#ff0000", "image/jpeg");
	await wait_for_file(page, "red.jpg");
	const before = await page.evaluate(async () => (await (await import("/src/storage.js")).autosave_store.entries())[0][1].saved);
	await page.evaluate(async (functions) => {
		(await import(functions)).undoable({ name: "Test", icon: null }, () => {
			main_ctx.fillStyle = "#0000ff";
			main_ctx.fillRect(0, 0, 300, 200);
		});
	}, functions);
	const closed = page.waitForEvent("close");
	await page.close({ runBeforeUnload: true }); // (its picture goes to the Service Worker)
	await closed;
	const next = await context.newPage();
	await openJust(next);
	const last = () => next.evaluate(async () => {
		const [, { saved, file }] = (await (await import("/src/storage.js")).autosave_store.entries()).find(([, { file }]) => file) ?? [null, {}];
		return [saved, file];
	});
	await expect.poll(async () => (await last())[0]).toBeGreaterThan(before);
	expect((await last())[1]).toEqual({ name: "red.jpg", format: "image/jpeg", saved: false });
	await question(next).locator("button", { hasText: "Start fresh" }).click();
	await open_recent(next);
	expect(await labels(next)).toEqual(["red.jpg"]);
	await expect.poll(() => thumbnail_color(recent_items(next).first().locator("canvas"))).toEqual([0, 0, 255, 255]);
});

test("ten at most; the same file opened twice is there once", async ({ page }) => {
	await openJust(page);
	await open_file(page, "a.png", "#ff0000");
	await wait_for_file(page, "a.png");
	await open_file(page, "a.png", "#ff0000");
	await wait_for_file(page, "a.png");
	// (Straight into the storage: eleven more, a moment apart.)
	await page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const [[, { image }]] = await autosave_store.entries();
		for (const name of "bcdefghijkl") {
			await autosave_store.set(`image#${name}`, image, { name: `${name}.png`, format: "image/png" });
			await new Promise((resolve) => setTimeout(resolve, 2));
		}
	});
	// On a low screen the list moves up, and is all there.
	await page.setViewportSize({ width: 1100, height: 580 });
	await open_recent(page);
	const box = await page.locator(".menu-popup:visible").first().boundingBox();
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.y + box.height).toBeLessThanOrEqual(580);
	expect(await labels(page)).toEqual([..."lkjihgfedc"].map((name) => `${name}.png`));
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	// On a very low one there are fewer, the newest: a menu does not scroll.
	await page.setViewportSize({ width: 1100, height: 360 });
	await open_recent(page);
	const low = await page.locator(".menu-popup:visible").first().boundingBox();
	expect(low.y + low.height).toBeLessThanOrEqual(360);
	expect(await labels(page)).toEqual([..."lkjihg"].map((name) => `${name}.png`));
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.evaluate(async (functions) => {
		const { autosave_store } = await import("/src/storage.js");
		await Promise.all([..."bcdefghijkl"].map((name) => autosave_store.remove(`image#${name}`)));
		(await import(functions)).file_new();
	}, functions);
	await open_recent(page);
	expect(await labels(page)).toEqual(["a.png"]);
});

test("Settings > Remember recent drawings: off empties the list, and it stays empty", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	await open_file(page, "blue.png", "#0000ff");
	await wait_for_file(page, "blue.png");
	const set = async (on) => {
		await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
		await page.locator(".just-settings").getByRole("switch", { name: "Remember recent drawings" }).setChecked(on);
		await page.locator('.just-settings [data-tooltip="Back"]').click();
	};
	await set(false);
	await open_file(page, "green.png", "#00ff00");
	await wait_for_file(page, "green.png");
	const check_empty = async () => {
		await file_menu(page).click();
		await page.waitForTimeout(300);
		await expect(recent(page)).toHaveAttribute("aria-disabled", "true");
		await page.keyboard.press("Escape");
	};
	await check_empty();
	const files = () => page.evaluate(async () => (await (await import("/src/storage.js")).autosave_store.entries()).map(([, { file }]) => file?.name));
	expect((await files())[0]).toBe(undefined); // (green.png: no name was kept)
	await set(true);
	await check_empty();
	await open_file(page, "gray.png", "#333333");
	await wait_for_file(page, "gray.png");
	await open_file(page, "white.png", "#ffffff");
	await wait_for_file(page, "white.png");
	await open_recent(page);
	expect((await labels(page))[0]).toBe("gray.png");
	expect(await labels(page)).not.toContain("red.png");
});

test("History has the earlier drawings under the steps, and follows when one is opened", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async (functions) => { (await import(functions)).show_document_history(); }, functions);
	await expect(page.locator(".just-history-list")).toBeVisible();
	await page.waitForTimeout(300);
	await expect(page.locator(".just-earlier")).toBeHidden();
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	await open_file(page, "blue.png", "#0000ff");
	await wait_for_file(page, "blue.png");
	await expect(earlier(page)).toHaveCount(1);
	await expect(earlier(page).first()).toHaveAttribute("aria-label", /^red\.png, /);
	await expect.poll(() => thumbnail_color(earlier(page).first().locator("canvas"))).toEqual([255, 0, 0, 255]);
	await earlier(page).first().click();
	await expect.poll(() => pixel(page)).toEqual([255, 0, 0, 255]);
	await expect(earlier(page).first()).toHaveAttribute("aria-label", /^blue\.png, /);
	await expect(earlier(page)).toHaveCount(1);
	await expect(page.locator(".just-history-step")).toHaveCount(1);
});

test("two quick clicks: the first drawing is not overwritten by what was on the canvas", async ({ page }) => {
	await openJust(page);
	const ids = {};
	for (const [name, color] of [["red.png", "#ff0000"], ["blue.png", "#0000ff"], ["green.png", "#00ff00"]]) {
		await open_file(page, name, color);
		await wait_for_file(page, name);
		ids[name] = new URL(page.url()).hash.replace("#local:", "");
	}
	/** What is stored of a drawing. */
	const stored = (id) => page.evaluate(async (id) => {
		const { image, file } = await (await import("/src/storage.js")).autosave_store.get(`image#${id}`);
		const ctx = new OffscreenCanvas(1, 1).getContext("2d");
		ctx.drawImage(await createImageBitmap(image), -100, -100);
		return [file.name, ...[...ctx.getImageData(0, 0, 1, 1).data].map((value) => Math.round(value / 51) * 51)];
	}, id);
	expect(await stored(ids["red.png"])).toEqual(["red.png", 255, 0, 0, 255]);
	await page.evaluate(async ([red, blue]) => {
		const { open_drawing } = await import("/src/sessions.js");
		await open_drawing(red);
		await open_drawing(blue); // (red has not been loaded yet)
	}, [ids["red.png"], ids["blue.png"]]);
	await expect.poll(() => page.evaluate(() => file_name)).toBe("blue.png");
	await page.waitForTimeout(1500);
	expect(await stored(ids["red.png"])).toEqual(["red.png", 255, 0, 0, 255]);
	expect(await stored(ids["green.png"])).toEqual(["green.png", 0, 255, 0, 255]);
	await open_recent(page);
	expect((await labels(page)).toSorted()).toEqual(["green.png", "red.png"]);
});

test("a double click opens a drawing, without a message", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	await open_file(page, "blue.png", "#0000ff");
	await wait_for_file(page, "blue.png");
	await page.evaluate(async (functions) => { (await import(functions)).show_document_history(); }, functions);
	await earlier(page).first().dblclick();
	await expect.poll(() => pixel(page)).toEqual([255, 0, 0, 255]);
	await page.waitForTimeout(700); // (it waited 500 ms for the window that has the drawing open: this one)
	await expect(question(page)).toHaveCount(0);
});

test("turned off, nothing of it is loaded: neither its code nor the autosaves", async ({ page }) => {
	await page.addInitScript(() => { localStorage["jspaint recent drawings"] = "off"; });
	const loaded = [];
	page.on("request", (request) => { loaded.push(new URL(request.url()).pathname); });
	await openJust(page);
	await page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		window.lists_read = 0;
		const { entries } = autosave_store;
		autosave_store.entries = () => { window.lists_read++; return entries(); };
	});
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	await file_menu(page).click();
	await page.waitForTimeout(300);
	await expect(recent(page)).toHaveAttribute("aria-disabled", "true");
	await page.keyboard.press("Escape");
	await page.evaluate(async (functions) => { (await import(functions)).show_document_history(); }, functions);
	await expect(page.locator(".just-history-list")).toBeVisible();
	await page.waitForTimeout(300);
	expect(loaded.filter((path) => path.includes("just-recent"))).toEqual([]);
	expect(await page.evaluate(() => window.lists_read)).toBe(0);
	await expect(page.locator(".just-earlier")).toHaveCount(0);
});

test("the File menu reads the autosaves once, also when Recent has something for the first time", async ({ page }) => {
	await openJust(page);
	await open_file(page, "red.png", "#ff0000");
	await wait_for_file(page, "red.png");
	await page.evaluate(async (functions) => { (await import(functions)).file_new(); }, functions);
	await expect.poll(() => page.evaluate(() => file_name)).not.toBe("red.png"); // (the new one is empty: nothing of it is stored)
	const reads = await page.evaluateHandle(() => {
		const counted = { all: 0 };
		const { getAll } = IDBObjectStore.prototype;
		IDBObjectStore.prototype.getAll = function (...args) {
			counted.all += 1;
			return getAll.apply(this, args);
		};
		return counted;
	});
	await file_menu(page).click();
	await expect(recent(page)).not.toHaveAttribute("aria-disabled", "true");
	await page.waitForTimeout(500);
	expect(await reads.evaluate(({ all }) => all)).toBe(1);
	// Every opening looks again.
	await page.keyboard.press("Escape");
	await file_menu(page).click();
	await expect.poll(() => reads.evaluate(({ all }) => all)).toBe(2);
});
