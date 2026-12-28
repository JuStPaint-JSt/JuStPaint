// Saving a PNG with the browser's own deflate (D-086 Am. 1): the same pixels as with pako, and never a clearly bigger file.
/* global UPNG */
import { test, expect } from "./fixtures.js";
import { openApp } from "./helpers.js";

/** Pictures of every kind the packer treats differently; `color_type`: what the PNG has to say (3 a palette, 2 RGB, 6 RGBA). */
const make_pictures = () => {
	let seed = 5;
	const random = (/** @type {number} */ n) => {
		seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
		return (seed >> 8) % n; // (the low bits repeat themselves)
	};
	/** @param {number} width @param {number} height @param {(x: number, y: number) => number[]} color */
	const paint = (width, height, color) => {
		const pixels = new Uint8Array(width * height * 4);
		for (let y = 0, i = 0; y < height; y++) {
			for (let x = 0; x < width; x++, i += 4) {
				const [r, g, b, a = 255] = color(x, y);
				pixels.set([r, g, b, a], i);
			}
		}
		return { width, height, pixels };
	};
	const blob = (x, y, cx, cy, r, soft) => Math.max(0, Math.min(1, (r + soft - Math.hypot(x - cx, y - cy)) / Math.max(soft, 0.001)));
	/** @type {Record<string, { width: number, height: number, pixels: Uint8Array, color_type?: number }>} */
	const pictures = {
		"one color": { ...paint(900, 700, () => [20, 120, 220]), color_type: 3 },
		"nothing at all": { ...paint(300, 200, () => [0, 0, 0, 0]), color_type: 3 },
		"flat shapes": { ...paint(900, 700, (x, y) => blob(x, y, 300, 300, 200, 0) ? [255, 0, 0] : blob(x, y, 600, 400, 150, 0) ? [0, 0, 255] : [255, 255, 255]), color_type: 3 },
		"gray": { ...paint(400, 300, (x, y) => [(x + y) & 255, (x + y) & 255, (x + y) & 255]), color_type: 3 },
		"soft shapes": { ...paint(900, 700, (x, y) => { const c = Math.round(blob(x, y, 300, 300, 200, 30) * 255); return [255, 255 - c, 255 - (c >> 1)]; }) },
		"gradients": { ...paint(900, 700, (x, y) => [x >> 2, y >> 2, (x + y) >> 3]), color_type: 2 },
		"a grainy photo": { ...paint(900, 700, (x, y) => [(x >> 2) + random(5), (y >> 2) + random(5), 90 + random(5)]), color_type: 2 },
		"noise": { ...paint(500, 400, () => [random(256), random(256), random(256)]), color_type: 2 },
		"noise with alpha": { ...paint(500, 400, () => [random(256), random(256), random(256), random(256)]), color_type: 6 },
		"soft on nothing": { ...paint(900, 700, (x, y) => [200, x & 255, y & 255, Math.round(blob(x, y, 400, 300, 200, 60) * 255)]), color_type: 6 },
		"wide": paint(6000, 30, (x, y) => [x & 255, x >> 8, y]),
	};
	for (let i = 0; i < 20; i++) {
		const colors = Array.from({ length: [1, 2, 3, 16, 17, 256, 257, 5000][random(8)] }, () => [random(256), random(256), random(256), random(3) ? 255 : random(256)]);
		pictures[`random ${i}`] = paint(1 + random(70), 1 + random(70), () => colors[random(colors.length)]);
	}
	return pictures;
};

test("a PNG packed by the browser has every pixel, a palette for few colors, and is not bigger", async ({ page }) => {
	await openApp(page);
	const pictures = Object.entries(make_pictures()).map(([name, { pixels, ...picture }]) => ({ name, ...picture, base64: Buffer.from(pixels).toString("base64") }));
	const results = await page.evaluate(async (pictures) => {
		const { decode_with_upng, pack_png } = await import("/src/png-codec.js");
		await (await import("/src/helpers.js")).load_script("lib/UPNG.js");
		const results = [];
		for (const { name, width, height, base64, color_type } of pictures) {
			const pixels = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
			const file = await pack_png(pixels.slice().buffer, width, height);
			const before = UPNG.encode([pixels.slice().buffer], width, height); // (with pako)
			const decoded = await decode_with_upng(file);
			const by_browser = await createImageBitmap(new Blob([file])).then((image) => [image.width, image.height]);
			results.push({
				name,
				same: decoded.data.every((value, i) => value === pixels[i]),
				size: [decoded.width, decoded.height],
				by_browser,
				expected: [width, height],
				share: (file.byteLength - 60) / before.byteLength, // (a tiny one may differ by some bytes)
				color_type: new Uint8Array(file)[25],
				expected_type: color_type ?? new Uint8Array(before)[25],
			});
		}
		return results;
	}, pictures);
	expect(results).toHaveLength(31);
	for (const { name, same, size, by_browser, expected, share, color_type, expected_type } of results) {
		expect.soft(same, name).toBe(true);
		expect.soft([size, by_browser], name).toEqual([expected, expected]);
		expect.soft(share, name).toBeLessThan(1.05);
		expect.soft(color_type, name).toBe(expected_type);
	}
	// What a filter is for: before, none was tried on a big picture.
	const share_of = (name) => results.find((result) => result.name === name)?.share;
	expect(share_of("gradients")).toBeLessThan(0.5);
	expect(share_of("a grainy photo")).toBeLessThan(0.95);
});

test("saving a PNG goes on without the browser's deflate, and when the Worker fails", async ({ page }) => {
	await openApp(page);
	const [as_before, size] = await page.evaluate(async () => {
		const { encode_png, pack_png } = await import("/src/png-codec.js");
		const { load_script, make_canvas } = await import("/src/helpers.js");
		await load_script("lib/UPNG.js");
		// @ts-ignore (a Worker that answers with an error)
		window.Worker = class {
			postMessage() { this.onmessage({ data: "Error: no memory" }); }
			terminate() { }
		};
		const file = await encode_png(make_canvas(40, 30));
		const { width, height } = await createImageBitmap(new Blob([file]));
		delete window.CompressionStream;
		const pixels = Uint8Array.from({ length: 4 * 60 * 50 }, (_value, i) => (i * 7919) >> 5);
		const [a, b] = [await pack_png(pixels.slice().buffer, 60, 50), UPNG.encode([pixels.slice().buffer], 60, 50)].map((buffer) => new Uint8Array(buffer).join());
		return [a === b, [width, height]];
	});
	expect(size).toEqual([40, 30]);
	expect(as_before).toBe(true);
});

test("the Worker saves a big picture with soft and transparent parts, without pako", async ({ page }) => {
	const libraries = [];
	page.on("request", (request) => { if (/UPNG|pako/.test(request.url())) libraries.push(request.url().split("/").pop()); });
	await openApp(page);
	const [color_type, worst] = await page.evaluate(async () => {
		const { encode_png } = await import("/src/png-codec.js");
		const { make_canvas } = await import("/src/helpers.js");
		const canvas = make_canvas(1200, 900);
		const { ctx } = canvas;
		const gradient = ctx.createLinearGradient(0, 0, 1200, 0);
		gradient.addColorStop(0, "#f00");
		gradient.addColorStop(1, "#08f");
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, 1200, 500);
		ctx.globalAlpha = 0.5;
		ctx.arc(600, 600, 250, 0, 7);
		ctx.fill();
		const file = await encode_png(canvas);
		const image = await createImageBitmap(new Blob([file]));
		// What differs, over white and over black (within the noise Brave adds to what is read, D-035).
		let worst = 0;
		for (const color of ["white", "black"]) {
			const [a, b] = [canvas, image].map((picture) => {
				const copy = make_canvas(1200, 900);
				copy.ctx.fillStyle = color;
				copy.ctx.fillRect(0, 0, 1200, 900);
				copy.ctx.drawImage(picture, 0, 0);
				return copy.ctx.getImageData(0, 0, 1200, 900).data;
			});
			for (let i = 0; i < a.length; i++) {
				worst = Math.max(worst, Math.abs(a[i] - b[i]));
			}
		}
		return [new Uint8Array(file)[25], worst];
	});
	expect(color_type).toBe(6); // (RGBA)
	expect(worst).toBeLessThanOrEqual(4);
	expect(libraries).toEqual(["UPNG.js"]);
});
