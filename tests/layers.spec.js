// Layers inside the engine (D-094): the active one is the canvas, the others are in the history, and one
// flattened picture is what the screen, a file and the autosave get.
/* global $G, current_history_node, magnification, main_canvas, main_ctx, redos, saved:writable, selected_colors, selection, transparency, undos */
import { test, expect } from "./fixtures.js";
import { openJust, start_in } from "./helpers.js";

/** A picture of 200 x 150 with a red square on the lower layer and a blue one, half over it, on the upper. */
const two_layers = async (page, { zoom = 1 } = {}) => {
	await openJust(page);
	await page.evaluate(async (zoom) => {
		const f = await import("/src/functions.js");
		const { box_of } = await import("/src/picture-snapshots.js");
		window.f = f;
		window.l = await import("/src/layers.js");
		window.square = (color, x, y, size = 60) => f.undoable({ name: "Rectangle" }, () => {
			main_ctx.fillStyle = color;
			main_ctx.fillRect(x, y, size, size);
		}, () => box_of({ x, y, width: size, height: size }));
		window.add_layer = () => f.change_layers("New layer", (layers) => {
			const list = [...layers.list];
			const { width, height } = main_canvas;
			list.splice(layers.active + 1, 0, { hidden: false, picture: window.empty_picture(width, height) });
			return { ...layers, list, active: layers.active + 1 };
		});
		window.empty_picture = (await import("/src/picture-snapshots.js")).empty_picture;
		f.resize_canvas_and_save_dimensions(200, 150);
		f.set_magnification(zoom);
		window.square("#ff0000", 20, 20);
		window.add_layer();
		window.square("#0000ff", 50, 50);
	}, zoom);
};
/** Colors of the whole picture (or of the active layer) at some places, as "r,g,b,a", within Brave's noise. */
const colors = (page, places, of_layer = false) => page.evaluate(([places, of_layer]) => {
	const canvas = of_layer ? main_canvas : window.l.whole_canvas();
	const copy = document.createElement("canvas");
	[copy.width, copy.height] = [canvas.width, canvas.height];
	copy.getContext("2d").drawImage(canvas, 0, 0);
	return places.map(([x, y]) => [...copy.getContext("2d").getImageData(x, y, 1, 1).data].map((v) => (v < 6 ? 0 : v > 249 ? 255 : v)).join());
}, [places, of_layer]);
const [RED, BLUE, WHITE, NOTHING] = ["255,0,0,255", "0,0,255,255", "255,255,255,255", "0,0,0,0"];
/** On the red one alone, on both, on the blue one alone, on none. */
const PLACES = [[30, 30], [60, 60], [100, 100], [180, 20]];

/** Everything that is not on the picture, away; then what the screen shows at places of the picture. */
const screen_colors = async (page, places) => {
	await page.mouse.move(5, 5);
	await page.waitForTimeout(150);
	const box = await page.locator(".main-canvas").boundingBox();
	const png = (await page.screenshot()).toString("base64");
	return page.evaluate(async ([png, box, places]) => {
		const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
		const canvas = new OffscreenCanvas(image.width, image.height);
		const ctx = canvas.getContext("2d");
		ctx.drawImage(image, 0, 0);
		return places.map(([x, y]) => [...ctx.getImageData(Math.floor(box.x + (x + 0.5) * magnification), Math.floor(box.y + (y + 0.5) * magnification), 1, 1).data].map((v) => (v < 6 ? 0 : v > 249 ? 255 : v)).join());
	}, [png, box, places]);
};

test("a drawing on two layers: the whole picture has both, each layer its own", async ({ page }) => {
	await two_layers(page);
	expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	expect(await colors(page, PLACES, true)).toEqual([NOTHING, BLUE, BLUE, NOTHING]);
	expect(await page.evaluate(() => [current_history_node.layers.list.length, current_history_node.layers.active, transparency])).toEqual([2, 1, true]);
	// Another layer: no step, and Redo stays.
	const steps = await page.evaluate(() => { window.f.undo(); return [undos.length, redos.length]; });
	await page.evaluate(() => { window.f.select_layer(0); });
	expect(await page.evaluate(() => [undos.length, redos.length])).toEqual(steps);
	expect(await colors(page, PLACES, true)).toEqual([RED, RED, WHITE, WHITE]); // (the first one was painted white)
	await page.evaluate(() => { window.f.redo(); });
	expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	expect(await colors(page, PLACES, true)).toEqual([NOTHING, BLUE, BLUE, NOTHING]);
	// Before the layers it is a plain picture again.
	await page.evaluate(() => { window.f.undo(); window.f.undo(); });
	expect(await page.evaluate(() => [current_history_node.layers, transparency])).toEqual([null, false]);
	expect(await colors(page, PLACES)).toEqual([RED, RED, WHITE, WHITE]);
});

for (const zoom of [1, 0.5, 0.3, 1.3, 2]) {
	test(`the screen shows all layers at ${zoom * 100} %, also while something is drawn or erased under another one`, async ({ page }) => {
		await two_layers(page, { zoom });
		expect(await screen_colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
		await page.evaluate(() => { window.f.change_layers("Hide layer", (layers) => ({ ...layers, list: layers.list.map((layer, i) => ({ ...layer, hidden: i === 1 })) })); });
		expect(await screen_colors(page, PLACES)).toEqual([RED, RED, WHITE, WHITE]);
		await page.evaluate(() => { window.f.undo(); });
		// The eraser on the lower layer: the background shows, and the blue square stays over it.
		await page.evaluate(() => {
			window.f.select_layer(0);
			window.f.select_tool(window.f.get_tool_by_id("TOOL_ERASER"));
			// eslint-disable-next-line no-undef
			eraser_size = 40;
			window.f.change_layers("Background", (layers) => ({ ...layers, background: { color: "#00ff00", hidden: false } }));
		});
		const box = await page.locator(".main-canvas").boundingBox();
		const at = (x, y) => /** @type {[number, number]} */ ([box.x + x * zoom, box.y + y * zoom]);
		await page.mouse.move(...at(20, 60));
		await page.mouse.down();
		await page.mouse.move(...at(75, 60), { steps: 8 });
		const during = await (async () => {
			const png = (await page.screenshot()).toString("base64");
			return page.evaluate(async ([png, points]) => {
				const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
				const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
				ctx.drawImage(image, 0, 0);
				return points.map(([x, y]) => [...ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].map((v) => (v < 6 ? 0 : v > 249 ? 255 : v)).join());
			}, /** @type {const} */ ([png, [at(35, 60), at(74, 64)]]));
		})();
		expect(during).toEqual(["0,255,0,255", BLUE]);
		await page.mouse.up();
		expect(await screen_colors(page, [[35, 60], [74, 64], [100, 100]])).toEqual(["0,255,0,255", BLUE, BLUE]);
		expect(await colors(page, [[35, 60], [74, 64]])).toEqual(["0,255,0,255", BLUE]);
	});
}

test("a shape that is moved on an empty layer leaves nothing behind (found by the monkey)", async ({ page }) => {
	await two_layers(page);
	await page.evaluate(() => {
		window.add_layer();
		window.f.select_tool(window.f.get_tool_by_id("TOOL_RECTANGLE"));
		selected_colors.foreground = "#00ff00";
	});
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(x + 100, y + 20);
	await page.mouse.down();
	await page.mouse.move(x + 140, y + 60, { steps: 4 });
	await page.mouse.up();
	await page.mouse.move(x + 120, y + 40);
	await page.mouse.down();
	await page.mouse.move(x + 160, y + 80, { steps: 4 });
	await page.mouse.up();
	expect(await colors(page, [[100, 40], [140, 80]], true)).toEqual([NOTHING, "0,255,0,255"]);
});

test("size changes and Crop take every layer along", async ({ page }) => {
	await two_layers(page);
	const run = (name, ...args) => page.evaluate(async ([name, args]) => {
		const image = await import("/src/image-manipulation.js");
		(image[name] ?? window.f[name])(...args);
		return [main_canvas.width, main_canvas.height];
	}, /** @type {const} */ ([name, args]));
	expect(await run("rotate", Math.PI / 2)).toEqual([150, 200]);
	expect(await colors(page, PLACES.map(([x, y]) => [149 - y, x]))).toEqual([RED, BLUE, BLUE, WHITE]);
	await page.evaluate(() => { window.f.undo(); });
	expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	expect(await run("resize_canvas_from_sides", { x: -10, y: -10, width: 230, height: 170 })).toEqual([230, 170]);
	expect(await colors(page, PLACES.map(([x, y]) => [x + 10, y + 10]))).toEqual([RED, BLUE, BLUE, WHITE]);
	await page.evaluate(() => { window.f.select_layer(0); });
	expect(await colors(page, [[40, 40], [5, 5]], true)).toEqual([RED, NOTHING]); // (new room is see-through)
	await page.evaluate(() => { window.f.undo(); window.f.select_layer(1); window.f.select_all(); });
	await page.evaluate(() => { selection.x = 40; selection.y = 40; });
	await page.evaluate(() => { window.f.undo(); });
	expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
});

test("a reload brings all layers back", async ({ page }) => {
	await two_layers(page);
	await page.evaluate(() => { window.f.select_layer(0); });
	await page.waitForTimeout(1800);
	await page.reload();
	await expect.poll(() => page.evaluate(() => current_history_node?.layers?.list.length)).toBe(2);
	await page.evaluate(async () => { window.l = await import("/src/layers.js"); });
	expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	expect(await colors(page, PLACES, true)).toEqual([RED, RED, WHITE, WHITE]);
});

test("a window closed right after a stroke: the Service Worker stores all layers", async ({ page, context }) => {
	await two_layers(page);
	const hash = await page.evaluate(() => location.hash);
	await page.waitForFunction(() => navigator.serviceWorker.controller);
	await page.evaluate(() => { window.square("#00ff00", 120, 20, 40); });
	await page.close({ runBeforeUnload: false });
	const next = await context.newPage();
	await next.goto(`/${hash}`);
	await expect.poll(() => next.evaluate(() => current_history_node?.layers?.list.length)).toBe(2);
	await next.evaluate(async () => { window.l = await import("/src/layers.js"); });
	expect(await colors(next, [...PLACES, [130, 30]])).toEqual([RED, BLUE, BLUE, WHITE, "0,255,0,255"]);
	expect(await colors(next, [[30, 30], [130, 30]], true)).toEqual([NOTHING, "0,255,0,255"]);
});

test("a damaged layer: the whole picture opens as a drawing of its own, and nothing is written over", async ({ page }) => {
	await two_layers(page);
	await page.waitForTimeout(1800);
	const before = await page.evaluate(() => location.hash);
	const stored = () => page.evaluate(async (hash) => {
		const { autosave_store } = await import("/src/storage.js");
		const { layers } = await autosave_store.get(hash.replace("#local:", "image#"));
		return layers?.list.map(({ image }) => image?.size);
	}, before);
	await page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const key = location.hash.replace("#local:", "image#");
		const { image, file, layers } = await autosave_store.get(key);
		layers.list[1].image = new Blob(["no picture"], { type: "image/png" });
		await autosave_store.set(key, image, file, layers);
	});
	await page.reload();
	await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(before);
	await page.evaluate(async () => { window.l = await import("/src/layers.js"); });
	await expect.poll(() => colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	expect(await page.evaluate(() => current_history_node.layers)).toBe(null);
	await page.waitForTimeout(1500);
	expect((await stored())[1]).toBe(10); // (as it was found)
});

test("layers in a form this version does not know: a copy, and they stay as they are", async ({ page }) => {
	await two_layers(page);
	await page.waitForTimeout(1800);
	const before = await page.evaluate(() => location.hash);
	const change = (broken) => page.evaluate(async ([hash, broken]) => {
		const { autosave_store } = await import("/src/storage.js");
		const key = hash.replace("#local:", "image#");
		const { image, file, layers } = await autosave_store.get(key);
		if (broken) {
			await autosave_store.set(key, image, file, { ...layers, ...broken });
		}
		return [layers.list.length, layers.active];
	}, [before, broken]);
	await change({ active: 7 });
	await page.reload();
	await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(before);
	await page.waitForTimeout(1500);
	expect(await change(null)).toEqual([2, 7]);
});

test("the Service Worker stores no drawing whose layers are all blank and were not: the canvas lost its memory", async ({ page }) => {
	await two_layers(page);
	await page.waitForTimeout(1800);
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.reload(); // (now the worker has the page)
	await page.waitForTimeout(500);
	const layers = () => page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		return (await autosave_store.get(location.hash.replace("#local:", "image#"))).layers.list.map(({ image }) => image?.size > 0);
	});
	expect(await layers()).toEqual([true, true]);
	const hand_over = (may_be_empty) => page.evaluate(async (may_be_empty) => {
		const blank = () => {
			const canvas = new OffscreenCanvas(200, 150);
			canvas.getContext("2d");
			return canvas.transferToImageBitmap();
		};
		const white = new OffscreenCanvas(200, 150);
		white.getContext("2d").fillRect(0, 0, 200, 150);
		const list = [{ image: blank(), hidden: false }, { image: blank(), hidden: false }];
		navigator.serviceWorker.controller.postMessage({ key: location.hash.replace("#local:", "image#"), threshold: -1, may_be_empty, pixels: white.transferToImageBitmap(), layers: { list, active: 0, background: { color: "#ffffff", hidden: false } } });
		await new Promise((done) => { setTimeout(done, 800); });
	}, may_be_empty);
	await hand_over(false);
	expect(await layers()).toEqual([true, true]);
	await hand_over(true);
	expect(await layers()).toEqual([false, false]);
});

test("a drawing without layers is stored and read as before", async ({ page }) => {
	await start_in(page, "just-light.css");
	await openJust(page);
	await page.evaluate(async () => {
		const f = await import("/src/functions.js");
		f.undoable({ name: "Rectangle" }, () => { main_ctx.fillRect(10, 10, 50, 50); });
	});
	await page.waitForTimeout(1600);
	expect(await page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		return Object.keys(await autosave_store.get(location.hash.replace("#local:", "image#"))).sort();
	})).toEqual(["file", "image", "saved"]);
});

test.describe("the panel (D-095)", () => {
	const tile = (page, i) => page.locator(".just-layer:not(.just-layer-background)").nth(i);
	const menu = async (page, locator, item) => {
		await locator.click({ button: "right" });
		await page.locator(".just-layer-menu .just-flyout-item", { hasText: item }).click();
	};
	const state = (page) => page.evaluate(() => {
		const { layers } = current_history_node;
		return layers && [layers.active, layers.list.map(({ hidden }) => (hidden ? "hidden" : "shown")).join()];
	});

	test("opened and closed with its button; a plain picture stays one until its second layer", async ({ page }) => {
		await openJust(page);
		const requests = [];
		page.on("request", (request) => { requests.push(request.url()); });
		const button = page.locator(".just-layers-button");
		const middle = async () => { const { x, width } = await page.locator(".main-canvas").boundingBox(); return x + width / 2; };
		const before = await middle();
		await button.click();
		await expect(button).toHaveAttribute("aria-pressed", "true");
		expect(requests.some((url) => url.endsWith("/src/just/just-layers.js"))).toBe(true);
		const panel = await page.locator(".just-layers").boundingBox();
		expect([panel.width, 1280 - panel.x - panel.width]).toEqual([108, 12]);
		await expect(tile(page, 0)).toHaveAttribute("aria-selected", "true");
		await expect(page.locator(".just-layer")).toHaveCount(2); // (and the background)
		await expect.poll(middle).toBeLessThan(before - 50); // (the picture is in the middle of what is left)
		expect(await state(page)).toBe(null);
		await button.click();
		await expect(page.locator(".just-layers")).toBeHidden();
		await expect.poll(middle).toBe(before);
	});

	test("the panel comes in from the edge, the picture glides aside, and a press stops it (D-095 Am. 1)", async ({ page }) => {
		await openJust(page, "just-light.css", { animation: "on" });
		await expect(page.locator("html.just-animations")).toHaveCount(1);
		const toggle = () => page.evaluate(() => { /** @type {HTMLElement} */ (document.querySelector(".just-layers-button")).click(); });
		await toggle(); // (loads it)
		await expect(page.locator(".just-layers")).toBeVisible();
		await page.waitForTimeout(400);
		/** Where the picture is and where the engine thinks it is, and how far the panel is out, in every frame. */
		const film = () => page.evaluate(async () => {
			const frames = [];
			/** @type {HTMLElement} */ (document.querySelector(".just-layers-button")).click();
			for (let i = 0; i < 40; i++) {
				await new Promise(requestAnimationFrame);
				frames.push([main_canvas.getBoundingClientRect().left, new DOMMatrix(getComputedStyle(document.querySelector(".just-layers")).transform).e]);
			}
			return { frames, engine: window.canvas_bounding_client_rect.left, tiles: document.querySelectorAll(".just-layer[role=option]").length };
		});
		const closing = await film(), opening = await film();
		for (const { frames, engine } of [closing, opening]) {
			const lefts = frames.map(([left]) => left);
			expect(Math.abs(lefts[0] - lefts.at(-1))).toBeGreaterThan(5); // (not there at once)
			expect(engine).toBeCloseTo(lefts.at(-1), 0);
		}
		expect(closing.frames.at(-1)[0] - opening.frames.at(-1)[0]).toBe(66); // (half of what the panel takes)
		expect(Math.max(...opening.frames.map(([, out]) => out))).toBeGreaterThan(20); // (not always in the first frame: the click waits for an import)
		expect([closing.tiles, opening.tiles]).toEqual([0, 1]);
		// Pressed on its way: it is where it stays, and the line begins under the pointer.
		await toggle();
		const [seen, engine] = await page.evaluate(async () => {
			await new Promise(requestAnimationFrame);
			main_canvas.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, clientX: 400, clientY: 300 }));
			const seen = main_canvas.getBoundingClientRect().left;
			window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true, pointerId: 1, pointerType: "mouse" }));
			return [seen, window.canvas_bounding_client_rect.left];
		});
		expect(seen).toBe(engine);
		expect(seen).toBe(closing.frames.at(-1)[0]);
		// Without animations at once.
		await page.evaluate(async () => { (await import("/src/just/just-ui.js")).set_animations(false); });
		const { frames } = await film();
		expect(new Set(frames.map(String)).size).toBeLessThanOrEqual(2); // (as it was, if the click takes a frame, and as it is: nothing between)
	});

	test("a layer added to a new, empty drawing: nothing was lost, so no window says so", async ({ page }) => {
		await openJust(page);
		await page.waitForTimeout(1500); // (the first autosave)
		await page.keyboard.press("Control+Shift+n");
		await page.waitForFunction(() => current_history_node.layers?.list.length === 2);
		await page.evaluate(async () => { await (await import("/src/sessions.js")).keep_drawing(); });
		await page.waitForTimeout(300);
		await expect(page.locator(".window")).toHaveCount(0);
		await page.reload();
		await page.waitForFunction(() => typeof current_history_node !== "undefined" && current_history_node?.layers?.list.length === 2);
	});

	test("the eye is crossed out only where a click hides", async ({ page }) => {
		await openJust(page);
		await page.locator(".just-layers-button").click();
		const layer = page.locator(".just-layer[role=option]").first();
		for (const [name, id] of [["Hide layer", "eye-off"], ["Show layer", "eye"]]) {
			await layer.click({ button: "right" });
			await expect(page.locator(".just-layer-menu button", { hasText: name }).locator("use")).toHaveAttribute("href", new RegExp(`#${id}$`));
			await page.keyboard.press("Escape");
			await layer.hover();
			await expect(layer.locator(".just-layer-eye use")).toHaveAttribute("href", new RegExp(`#${id}$`));
			await layer.locator(".just-layer-eye").click();
		}
		const background = page.locator(".just-layer-background");
		await background.hover();
		await background.locator(".just-layer-eye").click();
		await expect(background.locator(".just-layer-eye use")).toHaveAttribute("href", /#eye$/);
	});

	test("the menu of a layer: duplicate, merge down, move, hide, delete, and Undo of each", async ({ page }) => {
		await two_layers(page);
		await page.locator(".just-layers-button").click();
		await expect(page.locator(".just-layer")).toHaveCount(3);
		// The top one first: the blue square's.
		await expect(tile(page, 0)).toHaveAttribute("aria-selected", "true");
		await tile(page, 1).click();
		expect(await state(page)).toEqual([0, "shown,shown"]);
		await menu(page, tile(page, 1), "Move up");
		expect(await state(page)).toEqual([1, "shown,shown"]);
		expect(await colors(page, PLACES)).toEqual([RED, RED, WHITE, WHITE]); // (the lower one was painted white: it hides the other)
		await page.keyboard.press("Control+z");
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
		await menu(page, tile(page, 0), "Duplicate layer");
		expect(await state(page)).toEqual([2, "shown,shown,shown"]);
		await menu(page, tile(page, 0), "Hide layer");
		await expect(page.locator(".just-layer-bar")).toContainText("Active layer hidden");
		await menu(page, tile(page, 0), "Merge down"); // (hidden or not: the pixels of both)
		expect(await state(page)).toEqual([1, "shown,shown"]);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
		await menu(page, tile(page, 0), "Delete layer");
		expect(await state(page)).toEqual([0, "shown"]);
		expect(await colors(page, PLACES)).toEqual([RED, RED, WHITE, WHITE]);
		await tile(page, 0).click({ button: "right" });
		for (const item of ["Merge down", "Move up", "Move down", "Delete layer"]) {
			await expect(page.locator(".just-layer-menu .just-flyout-item", { hasText: item })).toBeDisabled();
		}
		await page.keyboard.press("Escape");
		for (let i = 0; i < 4; i++) { await page.keyboard.press("Control+z"); }
		expect(await state(page)).toEqual([0, "shown,shown"]);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	});

	test("a drawing started here: what was never drawn on is see-through, so its layer can go over others", async ({ page }) => {
		await openJust(page);
		await page.evaluate(async () => {
			window.f = await import("/src/functions.js");
			window.l = await import("/src/layers.js");
			window.f.resize_canvas_and_save_dimensions(200, 150);
			window.f.undoable({ name: "Rectangle" }, () => { main_ctx.fillStyle = "#f00"; main_ctx.fillRect(20, 20, 60, 60); });
		});
		await page.keyboard.press("Control+Shift+N");
		await expect.poll(() => state(page)).toEqual([1, "shown,shown"]);
		await page.evaluate(() => { window.f.undoable({ name: "Rectangle" }, () => { main_ctx.fillStyle = "#00f"; main_ctx.fillRect(50, 50, 60, 60); }); });
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
		await page.keyboard.press("Control+Shift+PageDown");
		expect(await state(page)).toEqual([0, "shown,shown"]);
		expect(await colors(page, PLACES)).toEqual([RED, RED, BLUE, WHITE]);
	});

	test("moved by hand to another place", async ({ page }) => {
		await two_layers(page);
		await page.locator(".just-layers-button").click();
		const { x, y } = await tile(page, 1).boundingBox();
		await page.mouse.move(x + 40, y + 40);
		await page.mouse.down();
		await page.mouse.move(x + 42, y - 30, { steps: 8 });
		await page.mouse.up();
		expect(await state(page)).toEqual([0, "shown,shown"]); // (the blue one is still active, now below)
		expect(await colors(page, PLACES)).toEqual([RED, RED, WHITE, WHITE]);
	});

	test("nothing is drawn on a hidden layer, and the bar shows it again", async ({ page }) => {
		await two_layers(page);
		await page.locator(".just-layers-button").click();
		await page.keyboard.press("Control+h");
		const steps = await page.evaluate(() => undos.length);
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		await page.mouse.move(x + 20, y + 100);
		await page.mouse.down();
		await page.mouse.move(x + 90, y + 100, { steps: 4 });
		await page.mouse.up();
		expect(await page.evaluate(() => undos.length)).toBe(steps);
		await page.locator(".just-layer-bar button").click();
		await expect(page.locator(".just-layer-bar")).toBeHidden();
		expect(await state(page)).toEqual([1, "shown,shown"]);
	});

	test("the Color picker takes what is seen; Copy visible layers copies it; Fill looks at its own layer", async ({ page, context }) => {
		await context.grantPermissions(["clipboard-read", "clipboard-write"]);
		await two_layers(page);
		await page.locator(".just-layers-button").click();
		await page.waitForTimeout(200); // (the picture moves to the middle of what is left)
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		const pick = (id) => page.evaluate((id) => { window.f.select_tool(window.f.get_tool_by_id(id)); }, id);
		await pick("TOOL_PICK_COLOR");
		await page.mouse.click(x + 30, y + 30); // (the red one, on the other layer)
		expect(await page.evaluate(() => selected_colors.foreground)).toMatch(/rgba\((25[0-5]),[0-5],[0-5],1\)/);
		await page.keyboard.press("Control+Shift+c");
		await expect.poll(() => page.evaluate(async () => {
			const [item] = await navigator.clipboard.read();
			const image = await createImageBitmap(await item.getType("image/png"));
			const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
			ctx.drawImage(image, 0, 0);
			return [[30, 30], [60, 60]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].map((v) => (v < 6 ? 0 : v > 249 ? 255 : v)).join());
		}).catch(() => null)).toEqual([RED, BLUE]);
		// The upper layer is empty around the blue square: all of it is filled, over the red one.
		await page.evaluate(() => { selected_colors.foreground = "#00ff00"; });
		await pick("TOOL_FILL");
		await page.mouse.click(x + 30, y + 30);
		expect(await colors(page, PLACES)).toEqual(["0,255,0,255", BLUE, BLUE, "0,255,0,255"]);
	});

	test("a file gets one picture, after a word about it; JPEG is white where nothing is", async ({ page }) => {
		await two_layers(page);
		await page.evaluate(() => { window.f.file_save_as(undefined, undefined, "image/png"); });
		const box = page.locator(".message-box");
		await expect(box).toContainText("Save as flattened image?");
		await box.locator("button", { hasText: "Continue" }).click();
		const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".save-as button", { hasText: "Save" }).click()]);
		const { readFileSync } = await import("node:fs");
		const bytes = readFileSync(await download.path()).toString("base64");
		expect(await page.evaluate(async (bytes) => {
			const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${bytes}`)).blob());
			const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
			ctx.drawImage(image, 0, 0);
			return [[30, 30], [60, 60], [180, 20]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].map((v) => (v < 6 ? 0 : v > 249 ? 255 : v)).join());
		}, bytes)).toEqual([RED, BLUE, WHITE]);
		expect(await state(page)).toEqual([1, "shown,shown"]); // (they are still there)
	});

	test("the Win98 UI opens a flattened copy, and the drawing with its layers comes back from Manage Storage", async ({ page }) => {
		await two_layers(page);
		const before = await page.evaluate(() => location.hash);
		await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
		await expect(page.locator(".message-box")).toContainText("no layers");
		await page.locator(".message-box button", { hasText: "OK" }).click();
		expect(await state(page)).toBe(null);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
		expect(await page.evaluate(() => location.hash)).not.toBe(before);
		await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("just-light.css"); });
		await page.waitForTimeout(300);
		await page.evaluate(() => { saved = true; }); // (else it asks)
		await page.evaluate(async (hash) => { await (await import("/src/sessions.js")).open_drawing(hash.replace("#local:", "")); }, before);
		await expect.poll(() => state(page)).toEqual([1, "shown,shown"]);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	});
});

// What a review found (2026-12-27): ways to lose something.
test.describe("nothing is lost", () => {
	const stored = (page) => page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const autosave = await autosave_store.get(location.hash.replace("#local:", "image#"));
		return autosave && { at: autosave.saved, layers: autosave.layers?.list.map(({ image, hidden }) => `${image ? "image" : "empty"}${hidden ? " hidden" : ""}`), saved: autosave.file?.saved };
	});
	const reopened = async (page) => {
		await page.reload();
		await expect.poll(() => page.evaluate(() => current_history_node?.name)).toMatch(/Open/);
		await page.evaluate(async () => { window.l = await import("/src/layers.js"); window.f = await import("/src/functions.js"); });
	};

	test("where nothing can be stored the app asks before a Classic theme takes the layers, and Cancel stays in Just", async ({ page }) => {
		await two_layers(page);
		await page.evaluate(() => {
			IDBObjectStore.prototype.put = () => { throw new DOMException("no room", "QuotaExceededError"); };
			window.square("#00ff00", 100, 20, 30);
		});
		const choose = () => page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
		await choose();
		const question = page.locator(".window, dialog").filter({ hasText: "could not be stored. The classic interface" });
		await question.getByText("Cancel", { exact: true }).click();
		await page.waitForTimeout(500);
		expect(await page.evaluate(() => [document.documentElement.dataset.uiFamily, localStorage["jspaint theme"], current_history_node.layers.list.length])).toEqual(["just", "just-light.css", 2]);
		await choose();
		await question.getByText("Continue", { exact: true }).click();
		await expect.poll(() => page.evaluate(() => [document.documentElement.dataset.uiFamily, current_history_node.layers])).toEqual(["win98", null]);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	});

	test("a click on the only tile changes nothing", async ({ page }) => {
		await openJust(page);
		await page.locator(".just-layers-button").click();
		await page.locator(".just-layer").first().click();
		await page.keyboard.press("Enter");
		expect(await page.evaluate(() => current_history_node.layers)).toBe(null);
		await page.evaluate(async () => { (await import("/src/functions.js")).undoable({ name: "Rectangle" }, () => { main_ctx.fillRect(5, 5, 30, 30); }); });
		await expect.poll(async () => Boolean(await stored(page)), { timeout: 8000 }).toBe(true);
	});

	test("Ctrl+drag with Select crops every layer", async ({ page }) => {
		await two_layers(page);
		await page.evaluate(() => { window.f.select_tool(window.f.get_tool_by_id("TOOL_SELECT")); });
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		await page.keyboard.down("Control");
		await page.mouse.move(x + 20, y + 20);
		await page.mouse.down();
		await page.mouse.move(x + 109, y + 109, { steps: 4 });
		await page.mouse.up();
		await page.keyboard.up("Control");
		expect(await page.evaluate(() => current_history_node.layers.list.map(({ picture }) => [picture.width, picture.height]))).toEqual([[90, 90], [90, 90]]);
		expect(await colors(page, [[10, 10], [40, 40], [80, 80]])).toEqual([RED, BLUE, BLUE]);
	});

	test("all hidden over a hidden background: no alarm, and the autosave goes on", async ({ page }) => {
		await two_layers(page);
		await page.evaluate(() => {
			window.f.change_layers("Hide", (layers) => ({ ...layers, background: { ...layers.background, hidden: true }, list: layers.list.map((layer) => ({ ...layer, hidden: true })) }));
		});
		await expect.poll(async () => (await stored(page))?.layers, { timeout: 8000 }).toEqual(["image hidden", "image hidden"]);
		await expect(page.locator(".window:visible")).toHaveCount(0);
		await reopened(page);
		await page.evaluate(() => { window.f.change_layers("Show", (layers) => ({ ...layers, list: layers.list.map((layer) => ({ ...layer, hidden: false })) })); });
		expect(await colors(page, PLACES.slice(0, 3))).toEqual([RED, BLUE, BLUE]);
	});

	const recover = (page) => page.locator(".window", { hasText: "Recover Document" });
	const change_empty = {
		"another size": (page) => page.evaluate(() => { window.f.resize_canvas_and_save_dimensions(300, 200); }),
		"Merge down": async (page) => {
			await page.locator(".just-layers-button").click();
			await page.locator(".just-layer[role=option]").first().click({ button: "right" });
			await page.locator(".just-layer-menu .just-flyout-item", { hasText: "Merge down" }).click();
		},
		"Select all": (page) => page.keyboard.press("Control+a"),
	};
	for (const [name, change] of Object.entries(change_empty)) {
		test(`layers with nothing on them yet, and ${name}: nothing was lost, and the autosave goes on`, async ({ page }) => {
			await openJust(page);
			await page.evaluate(async () => { window.f = await import("/src/functions.js"); });
			await page.keyboard.press("Control+Shift+n");
			await page.waitForFunction(() => current_history_node.layers?.list.length === 2);
			await change(page); // (before the layer is stored: the last autosave can be the white picture)
			await expect.poll(async () => (await stored(page))?.layers?.every((layer) => layer === "empty"), { timeout: 8000 }).toBe(true);
			await page.waitForTimeout(300);
			await expect(recover(page)).toHaveCount(0);
			// What is drawn now is stored; when all of it goes, that is a loss again.
			await page.evaluate(() => { window.f.deselect(); window.f.undoable({ name: "Rectangle" }, () => { main_ctx.fillRect(5, 5, 30, 30); }); });
			await expect.poll(async () => (await stored(page)).layers.includes("image"), { timeout: 8000 }).toBe(true);
			const before = await stored(page);
			await page.evaluate(() => { window.f.undoable({ name: "Lost" }, () => { main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height); }); });
			await expect(recover(page)).toBeVisible({ timeout: 8000 });
			expect(await stored(page)).toEqual(before);
		});
	}

	test("what a transparent selection leaves out is stored too, and survives a bigger picture that is pasted", async ({ page }) => {
		await two_layers(page);
		const select_with_option = () => page.evaluate(() => {
			// (Blue is Color 2: the selection leaves it out, and it stays on the picture.)
			selected_colors.background = "#0000ff";
			window.f.select_all();
			// eslint-disable-next-line no-undef
			tool_transparent_mode = true;
			$G.trigger("option-changed");
		});
		await select_with_option();
		await page.evaluate(() => { $G.triggerHandler("session-update"); });
		await page.waitForTimeout(1800);
		await reopened(page);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
		expect(await colors(page, [[100, 100]], true)).toEqual([BLUE]);
		await select_with_option();
		await page.evaluate(() => { window.f.resize_canvas_without_saving_dimensions(260, 200); });
		await page.evaluate(() => { window.f.deselect(); });
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	});

	test("to the Win98 UI and back: the drawing with its layers still counts as not saved, and is in Recent", async ({ page }) => {
		await two_layers(page);
		const id = await page.evaluate(() => location.hash.replace("#local:", ""));
		// eslint-disable-next-line no-undef
		await page.evaluate(() => { file_name = "House"; });
		await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
		await page.locator(".message-box button", { hasText: "OK" }).click();
		await page.waitForTimeout(1500);
		const [is_saved, recent] = await page.evaluate(async (id) => {
			const { autosave_store } = await import("/src/storage.js");
			const { get_recent_drawings } = await import("/src/sessions.js");
			return [(await autosave_store.get(`image#${id}`)).file.saved, (await get_recent_drawings()).some((drawing) => drawing.id === id)];
		}, id);
		expect([is_saved, recent]).toEqual([false, true]);
	});

	test("the printer gets the whole picture, also with Ctrl+P", async ({ page }) => {
		await two_layers(page);
		const seen = await page.evaluate(() => {
			window.dispatchEvent(new Event("beforeprint"));
			const shown = [...document.querySelectorAll(".main-canvas")].filter((canvas) => canvas.style.display !== "none");
			const copy = document.createElement("canvas");
			[copy.width, copy.height] = [200, 150];
			copy.getContext("2d").drawImage(shown[0], 0, 0);
			const [r, , b] = copy.getContext("2d").getImageData(30, 30, 1, 1).data;
			window.dispatchEvent(new Event("afterprint"));
			return [shown.length, r > 249 && b < 6, document.querySelectorAll(".main-canvas").length, main_canvas.style.display];
		});
		expect(seen).toEqual([1, true, 1, ""]);
	});

	test("a size change that fails on a lower layer leaves everything as it was", async ({ page }) => {
		await two_layers(page);
		const result = await page.evaluate(() => {
			const { change_every_layer } = window.l;
			let calls = 0;
			try {
				change_every_layer(() => {
					main_canvas.width = 20;
					if (++calls === 1) { throw new Error("no memory"); }
				});
			} catch (error) {
				return [error.message, main_canvas.width];
			}
			return null;
		});
		expect(result).toEqual(["no memory", 200]);
		expect(await colors(page, PLACES)).toEqual([RED, BLUE, BLUE, WHITE]);
	});

	test("a shape that jumps far in one move leaves nothing on the screen", async ({ page }) => {
		await two_layers(page);
		await page.evaluate(() => {
			window.f.select_tool(window.f.get_tool_by_id("TOOL_RECTANGLE"));
			selected_colors.foreground = "#00ff00";
			// eslint-disable-next-line no-undef
			stroke_size = 8;
		});
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		await page.mouse.move(x + 120, y + 10);
		await page.mouse.down();
		await page.mouse.move(x + 150, y + 40, { steps: 3 });
		await page.mouse.up();
		await page.mouse.move(x + 135, y + 25);
		await page.mouse.down();
		await page.mouse.move(x + 165, y + 120);
		await page.waitForTimeout(100);
		const png = (await page.screenshot()).toString("base64");
		const left = await page.evaluate(async ([png, x, y]) => {
			const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
			const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
			ctx.drawImage(image, 0, 0);
			const { data } = ctx.getImageData(x + 114, y + 4, 42, 40);
			let green = 0;
			for (let i = 0; i < data.length; i += 4) { green += Number(data[i + 1] > 200 && data[i] < 100); }
			return green;
		}, /** @type {const} */ ([png, Math.round(x), Math.round(y)]));
		await page.mouse.up();
		expect(left).toBe(0);
	});
});
