// Security audit 2026-12-22 (D-049): files and links that broke saving,
// autosave or the tab.
/* global main_canvas, main_ctx, UTIF */
import { test, expect } from "./fixtures.js";
import { openApp, waitForAutosave } from "./helpers.js";

/** Reads a file as the app does: "WxH", or "error". */
const readFile = (page, bytes, type = "") => page.evaluate(async ([bytes, type]) => {
	const { read_image_file } = await import("/src/functions.js");
	const start = performance.now();
	const result = await new Promise((resolve) => {
		read_image_file(new Blob([new Uint8Array(bytes)], { type }), (error, info) => {
			const image = info?.image ?? info?.image_data;
			resolve(error ? "error" : `${image.width}x${image.height}`);
		});
	});
	return { result, ms: performance.now() - start };
}, [[...bytes], type]);

const draw = (page, color) => page.evaluate(async (color) => {
	const { undoable } = await import("/src/functions.js");
	undoable({ name: "Test" }, () => {
		main_ctx.fillStyle = color;
		main_ctx.fillRect(10, 10, 100, 100);
	});
}, color);

test("an SVG with a foreignObject (draw.io, Mermaid) leaves the picture savable", async ({ page }) => {
	await openApp(page);
	const saved = await page.evaluate(async () => {
		const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='40'><rect width='60' height='40' fill='#0a0'/><foreignObject width='60' height='40'><p xmlns='http://www.w3.org/1999/xhtml'>Hi</p></foreignObject></svg>";
		const { deselect, paste_image_from_file, write_image_file } = await import("/src/functions.js");
		paste_image_from_file(new Blob([svg], { type: "image/svg+xml" }));
		await new Promise((resolve) => { setTimeout(resolve, 500); });
		deselect();
		return new Promise((resolve) => {
			try {
				write_image_file(main_canvas, "image/png", (blob) => { resolve(blob.size > 0); });
			} catch (error) {
				resolve(error.name);
			}
		});
	});
	expect(saved).toBe(true);
	const [, green] = await page.evaluate(() => [...main_ctx.getImageData(50, 35, 1, 1).data]);
	expect(green).toBeGreaterThan(150);
});

test("one autosave that fails does not stop the later ones", async ({ page }) => {
	await openApp(page);
	await page.evaluate(() => {
		// No memory for a copy, nor for reading the pixels, once.
		const { createImageBitmap } = window;
		const { getImageData } = CanvasRenderingContext2D.prototype;
		window.createImageBitmap = () => Promise.reject(new DOMException("no memory", "InvalidStateError"));
		CanvasRenderingContext2D.prototype.getImageData = () => { throw new RangeError("out of memory"); };
		window.memory_is_back = () => {
			window.createImageBitmap = createImageBitmap;
			CanvasRenderingContext2D.prototype.getImageData = getImageData;
		};
	});
	await draw(page, "red");
	await page.waitForTimeout(1800);
	await page.evaluate(() => { window.memory_is_back(); });
	await draw(page, "blue");
	await waitForAutosave(page);
	await page.reload();
	await expect.poll(() => page.evaluate(() => main_ctx.getImageData(50, 50, 1, 1).data[2])).toBeGreaterThan(250);
});

for (const hash of ["#local:", "#local:%", "#local:50%", "#x:%", "#local:%E0%A4%A"]) {
	test(`a malformed link (${hash}) starts a session that is autosaved`, async ({ page }) => {
		await openApp(page, hash);
		await draw(page, "blue");
		await waitForAutosave(page);
		await page.evaluate(() => import("/src/functions.js").then((m) => { m.file_new(); }));
		await page.locator(".window:visible button", { hasText: "Discard" }).or(page.locator(".window:visible button", { hasText: "No" })).first().click({ timeout: 2000 }).catch(() => { });
		await expect.poll(() => page.evaluate(() => main_ctx.getImageData(50, 50, 1, 1).data[0])).toBeGreaterThan(250);
	});
}

test("a header that claims a giant picture is refused at once, before any memory is taken", async ({ page }) => {
	await openApp(page);
	const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
	const u32le = (n) => u32(n).reverse();
	const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
	const make_png = (width, height) => [0x89, ...ascii("PNG\r\n\x1a\n"), ...u32(13), ...ascii("IHDR"), ...u32(width), ...u32(height), 8, 6, 0, 0, 0, 0, 0, 0, 0, ...u32(20), ...ascii("IDAT"), ...new Array(24).fill(0), ...u32(0), ...ascii("IEND"), 0, 0, 0, 0];
	const bmp = [...ascii("BM"), ...u32le(100), 0, 0, 0, 0, ...u32le(54), ...u32le(40), ...u32le(30000), ...u32le(30000), 1, 0, 24, 0, ...new Array(24 + 40).fill(0)];
	const files = [];
	page.on("request", (request) => { files.push(request.url()); });
	// (70000 x 100: few pixels, but no canvas is that wide.)
	for (const bytes of [make_png(30000, 30000), make_png(70000, 100), bmp]) {
		const { result, ms } = await readFile(page, bytes);
		expect(result).toBe("error");
		expect(ms).toBeLessThan(1500);
	}
	expect(files.some((file) => file.includes("UPNG")), "UPNG.js, which would inflate it").toBe(false);
});

test("a damaged TIFF ends in an error, not in a frozen tab", async ({ page }) => {
	await openApp(page);
	const tiff = await page.evaluate(async () => {
		const { load_script } = await import("/src/helpers.js");
		await load_script("lib/UTIF.js");
		return [...new Uint8Array(UTIF.encodeImage(new Uint8Array(7 * 5 * 4).fill(200), 7, 5))];
	});
	expect((await readFile(page, tiff)).result).toBe("7x5");
	const view = new DataView(new Uint8Array(tiff).buffer);
	const little = tiff[0] === 0x49;
	const ifd = view.getUint32(4, little);
	const entries = view.getUint16(ifd, little);
	const broken = {};
	for (let i = 0; i < entries; i++) {
		const copy = new Uint8Array(tiff);
		new DataView(copy.buffer).setUint32(ifd + 2 + i * 12 + 4, 0xEFFFFFFF, little);
		broken[`entry ${i} claims 4 billion values`] = copy;
	}
	const loop = new Uint8Array(tiff);
	new DataView(loop.buffer).setUint32(ifd + 2 + entries * 12, ifd, little);
	broken["the next page is the same page"] = loop;
	const giant = new Uint8Array(tiff);
	for (let i = 0; i < entries; i++) {
		const at = ifd + 2 + i * 12;
		if ([256, 257].includes(view.getUint16(at, little))) {
			new DataView(giant.buffer).setUint16(at + 2, 4, little);
			new DataView(giant.buffer).setUint32(at + 8, 60000, little);
		}
	}
	broken["60000 x 60000"] = giant;
	for (const [name, bytes] of Object.entries(broken)) {
		const { result, ms } = await readFile(page, bytes);
		expect(result, name).toBe("error");
		expect(ms, name).toBeLessThan(1500);
	}
});
