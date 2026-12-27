// Layers inside the engine (D-094): the active one is the canvas, the others are in the history, and one
// flattened picture is what the screen, a file and the autosave get.
/* global current_history_node, magnification, main_canvas, main_ctx, redos, selection, transparency, undos */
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
