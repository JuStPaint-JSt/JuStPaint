// Windows 11 Paint's project files (D-098): read as it wrote them, written as it writes them, and what
// it has no place for (hidden layers, the active one) kept in a note of ours.
// tests/files/*.paint were drawn and saved in Paint 11.2609.441.0.
/* global current_history_node, file_format, file_name, main_canvas, main_ctx, redos, saved, selected_colors, undos */
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { openApp, openJust, start_in } from "./helpers.js";

const from_paint = (name) => readFileSync(new URL(`./files/${name}.paint`, import.meta.url));
const THREE = from_paint("paint-three-layers"), HIDDEN_BACKGROUND = from_paint("paint-background-hidden");

/** Opens a file as a click in the file dialog does. */
const open = async (page, bytes, name = "x.paint") => {
	await page.evaluate(async ([bytes, name]) => {
		const f = await import("/src/functions.js");
		window.l = await import("/src/layers.js");
		f.open_from_file(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], name));
	}, [Buffer.from(bytes).toString("base64"), name]);
	await page.waitForFunction((name) => file_name === name || file_name === name.replace(".paint", ""), name);
};
/** What is open: the layers from the lowest, and colors at places of each ("" for nothing), within Brave's noise. */
const state = (page, places) => page.evaluate((places) => {
	const color = (canvas, [x, y]) => {
		const { data } = canvas.getContext("2d").getImageData(x, y, 1, 1);
		return data[3] ? [...data].map((v) => (v < 6 ? 0 : v > 249 ? 255 : v)).join() : "";
	};
	const { list, active, background } = window.l.get_layers();
	return {
		name: file_name,
		format: file_format,
		saved,
		active,
		background,
		size: [main_canvas.width, main_canvas.height].join(),
		hidden: list.map(({ hidden }) => hidden),
		layers: list.map(({ picture: { image } }) => {
			const canvas = new OffscreenCanvas(main_canvas.width, main_canvas.height);
			canvas.getContext("2d").drawImage(image, 0, 0);
			return places.map((place) => color(canvas, place));
		}),
		whole: places.map((place) => color(window.l.whole_canvas(), place)),
	};
}, places);
const near = (color, [r, g, b]) => {
	const parts = color.split(",").map(Number);
	expect(parts[3]).toBe(255);
	[r, g, b].forEach((v, i) => { expect(Math.abs(parts[i] - v)).toBeLessThan(7); });
};
/** Colors at places, as state() gives them: the same but for Brave's noise. */
const expect_colors = (actual, expected) => {
	const numbers = (colors) => colors.flat().map((color) => color.split(",").map(Number));
	expect(actual.flat().map(Boolean)).toEqual(expected.flat().map(Boolean));
	const [a, b] = [numbers(actual), numbers(expected)];
	expect(Math.max(...a.map((color, i) => Math.max(...color.map((v, k) => Math.abs(v - b[i][k])))))).toBeLessThan(5);
};
/** Saves with Ctrl+Shift+S; the file. */
const save_project = async (page, keys = "Control+Shift+s") => {
	await page.keyboard.press(keys);
	const dialog = page.locator(".save-as");
	await expect(dialog.locator("option")).toHaveText(["Paint project (*.paint)"]);
	const [download] = await Promise.all([page.waitForEvent("download"), dialog.locator("button", { hasText: "Save" }).click()]);
	return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
};
/** Three layers of 120 x 90: the lowest hidden, the second active, over a pink background. */
const draw_three = async (page) => {
	await openJust(page);
	await page.evaluate(async () => {
		const f = await import("/src/functions.js");
		window.l = await import("/src/layers.js");
		const { empty_picture } = await import("/src/picture-snapshots.js");
		const paint = (color, x, y) => f.undoable({ name: "Rectangle" }, () => {
			main_ctx.fillStyle = color;
			main_ctx.fillRect(x, y, 40, 40);
		});
		const add = () => f.change_layers("New layer", ({ list, active, background }) => ({ background, active: active + 1, list: [...list, { hidden: false, picture: empty_picture(120, 90) }] }));
		f.resize_canvas_and_save_dimensions(120, 90);
		add();
		paint("rgb(0, 128, 0)", 10, 10);
		add();
		paint("rgba(0, 0, 255, 0.5)", 30, 30);
		f.change_layers("Hide layer", ({ list }) => ({ list: list.map((layer, i) => ({ ...layer, hidden: i === 0 })), active: 1, background: { color: "#ff80c0", hidden: false } }));
	});
};
const WHITE = "255,255,255,255";
const PLACES = [[5, 5], [15, 15], [45, 45], [65, 65]];

test("a project of Paint opens with its three layers, by File > Open, whatever its name", async ({ page }) => {
	page.on("filechooser", () => { }); // (caught from now on: asked for only with the key, it can be too late, and the window is canceled)
	const requests = [];
	page.on("request", (request) => { requests.push(new URL(request.url()).pathname); });
	await openJust(page);
	expect(requests.filter((path) => path.includes("paint-codec"))).toEqual([]); // (nobody needs it at the start)
	const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Control+o")]);
	await chooser.setFiles({ name: "mine.xyz", mimeType: "", buffer: THREE });
	await page.waitForFunction(() => file_name === "mine.xyz");
	await page.evaluate(async () => { window.l = await import("/src/layers.js"); });
	const places = [[25, 25], [60, 50], [110, 110], [190, 160], [300, 200]];
	const { layers, whole, ...rest } = await state(page, places);
	expect(rest).toEqual({ name: "mine.xyz", format: "application/x-paint", saved: true, active: 2, background: { color: "#ffffff", hidden: false }, size: "400,300", hidden: [false, false, false] });
	expect(layers.map((colors) => colors.map(Boolean))).toEqual([
		[true, true, false, false, false],
		[false, true, true, false, false],
		[false, false, false, true, false],
	]);
	near(layers[0][0], [0xed, 0x1c, 0x24]);
	near(layers[1][1], [0x22, 0xb1, 0x4c]);
	near(layers[2][3], [0xff, 0x7f, 0x27]);
	expect_colors(whole, [layers[0][0], layers[1][1], layers[1][2], layers[2][3], WHITE]);
	// It is a drawing like any other: a stroke, Undo, and the panel.
	await page.locator(".just-layers-button").click();
	await expect(page.locator(".just-layer[role=option]")).toHaveCount(3);
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Delete");
	expect((await state(page, places)).layers[2]).toEqual(["", "", "", "", ""]);
	await page.keyboard.press("Control+z");
	expect_colors((await state(page, places)).layers[2], layers[2]);
});

for (const [name, start] of [["Just", openJust], ["the Win98 UI", openApp]]) {
	test(`${name}: a project leaves no second copy of the whole picture behind`, async ({ page }) => {
		await start(page);
		const sizes = await page.evaluate(async (bytes) => {
			const { open_from_image_info, read_image_file } = await import("/src/functions.js");
			const info = await new Promise((resolve, reject) => {
				read_image_file(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))]), (error, info) => { if (error) reject(error); else resolve(info); });
			});
			const { width, height } = info.image;
			open_from_image_info(info);
			return [width, main_canvas.width, height, main_canvas.height, info.image.width * info.image.height];
		}, THREE.toString("base64"));
		expect(sizes[0]).toBeGreaterThan(1);
		expect(sizes).toEqual([sizes[0], sizes[0], sizes[2], sizes[2], 1]);
	});
}

test("a hidden background and an empty layer", async ({ page }) => {
	await openJust(page);
	await open(page, HIDDEN_BACKGROUND);
	const { layers, whole, background } = await state(page, [[200, 80], [350, 250]]);
	expect(background.hidden).toBe(true);
	near(layers[0][0], [0xed, 0x1c, 0x24]);
	expect([layers[0][1], layers[1]]).toEqual(["", ["", ""]]);
	expect_colors(whole, [layers[0][0], ""]);
});

test("written byte for byte as Paint writes it", async ({ page }) => {
	await openJust(page);
	for (const file of [THREE, HIDDEN_BACKGROUND]) {
		expect(await page.evaluate(async (bytes) => {
			const { read_file, write_file } = await import("/src/paint-codec.js");
			const file = Uint8Array.from(bytes);
			const project = read_file(file.buffer, () => { });
			const again = new Uint8Array(await write_file(project, project.layers.map((layer) => layer.bytes)).arrayBuffer());
			return again.length === file.length && again.every((v, i) => v === file[i]);
		}, [...file])).toBe(true);
	}
});

test("Save as project and open again: every layer, which are hidden, the active one, the background", async ({ page }) => {
	await draw_three(page);
	const before = await state(page, PLACES);
	expect_colors(before.layers, [[WHITE, WHITE, WHITE, WHITE], ["", "0,128,0,255", "0,128,0,255", ""], ["", "", "0,0,255,128", "0,0,255,128"]]);
	const { name, bytes } = await save_project(page);
	expect(name).toBe("Untitled.paint");
	expect(await page.evaluate(() => [file_name, file_format, saved, undos.length > 0])).toEqual(["Untitled.paint", "application/x-paint", true, true]);

	await open(page, bytes, "back.paint");
	const after = await state(page, PLACES);
	expect({ ...after, layers: 0, whole: 0 }).toEqual({ ...before, name: "back.paint", format: "application/x-paint", saved: true, layers: 0, whole: 0 });
	expect_colors(after.layers, before.layers);
	expect_colors(after.whole, before.whole);
	expect([after.hidden, after.active]).toEqual([[true, false, false], 1]);

	// Ctrl+S and F12 go on with a project, and nobody asks about flattening.
	expect((await save_project(page, "Control+s")).name).toBe("back.paint");
	expect((await save_project(page, "F12")).name).toBe("back.paint");

	// Saved by Paint the note is gone: all layers show, the top one is active.
	const note = bytes.indexOf("uuid") - 4;
	expect(note).toBeGreaterThan(0);
	await open(page, bytes.subarray(0, note), "by-paint.paint");
	const plain = await state(page, PLACES);
	expect([plain.hidden, plain.active]).toEqual([[false, false, false], 2]);
	expect_colors(plain.layers, before.layers);
	// A damaged one says nothing, but the picture is there.
	const wrong = Buffer.from(bytes);
	wrong.write('{"active":99', bytes.indexOf('{"active"'), "latin1");
	await open(page, wrong, "wrong-note.paint");
	expect((await state(page, PLACES)).hidden).toEqual([false, false, false]);
});

test("a plain picture is a project of one layer; a drawing from a project comes back after a reload", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		(await import("/src/functions.js")).undoable({ name: "Rectangle" }, () => {
			main_ctx.fillStyle = "#0000ff";
			main_ctx.fillRect(0, 0, 50, 50);
		});
	});
	const { bytes } = await save_project(page);
	expect(bytes.includes("JuStPaint-layers")).toBe(false); // (Paint has nothing to forget)
	await open(page, bytes, "one.paint");
	const one = await state(page, [[20, 20], [200, 200]]);
	expect([one.layers, one.active]).toEqual([[["0,0,255,255", "255,255,255,255"]], 0]);
	// One layer loses nothing in a picture: no question, unless it is hidden.
	await page.evaluate(async () => { (await import("/src/functions.js")).file_save_as(undefined, undefined, "image/png"); });
	await expect(page.locator(".save-as .file-name")).toHaveValue("one.png");
	await page.locator(".save-as button", { hasText: "Cancel" }).click();
	await page.keyboard.press("Control+h");
	await page.waitForFunction(() => current_history_node.layers.list[0].hidden);
	await page.evaluate(async () => { (await import("/src/functions.js")).file_save_as(undefined, undefined, "image/png"); });
	await expect(page.locator(".message-box")).toContainText("Save as flattened image?");
	await page.locator(".message-box button", { hasText: "Cancel" }).click();
	await page.keyboard.press("Control+z");
	await page.evaluate(async () => { await (await import("/src/sessions.js")).keep_drawing(); });
	await page.reload();
	await page.waitForFunction(() => typeof file_name !== "undefined" && file_name === "one.paint" && current_history_node.layers);
	await page.evaluate(async () => { window.l = await import("/src/layers.js"); });
	expect((await state(page, [[20, 20], [200, 200]])).format).toBe("application/x-paint");
	expect((await save_project(page, "Control+s")).name).toBe("one.paint");
});

test("saved and opened without Workers, if they cannot start; more than opens again is not saved", async ({ page, guard }) => {
	guard?.allowErrors.push(/too many layers/);
	await draw_three(page);
	const before = await state(page, PLACES);
	await page.evaluate(() => {
		// (Before the first layer is ready.)
		window.Worker = class {
			constructor() { queueMicrotask(() => { this.onerror(new Event("error")); }); }
			postMessage() { }
			terminate() { }
		};
	});
	const { bytes } = await save_project(page);
	await open(page, bytes, "alone.paint");
	expect_colors((await state(page, PLACES)).layers, before.layers);
	expect(await page.evaluate(async () => {
		const { make_project } = await import("/src/paint-codec.js");
		const list = Array.from({ length: 5 }, () => ({ hidden: false, get_image: () => { throw new Error("it began"); } }));
		return make_project({ width: 16384, height: 16384, active: 0, background: { color: "#ffffff", hidden: false }, list }).then(() => "saved", (error) => error.message);
	})).toBe("too many layers of this size");
});

test("\"Save as flattened image?\" offers a project; the File menu has it, and other formats", async ({ page }) => {
	await draw_three(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).file_save_as(undefined, undefined, "image/png"); });
	const box = page.locator(".message-box");
	await expect(box.locator("button", { hasText: /^(Save as project file|Continue|Cancel)$/ })).toHaveCount(3);
	await box.locator("button", { hasText: "Save as project file" }).click();
	const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".save-as button", { hasText: "Save" }).click()]);
	expect(download.suggestedFilename()).toBe("Untitled.paint");
	const file_menu = async (item) => {
		await page.locator(".just-menu-row .menu-button").first().click();
		await page.locator(".menu-popup:visible .menu-item", { hasText: item }).first().click();
	};
	await file_menu("Save as project");
	await expect(page.locator(".save-as option")).toHaveText(["Paint project (*.paint)"]);
	await page.locator(".save-as button", { hasText: "Cancel" }).click();
	// Other format: a picture, so it asks.
	await file_menu(/^Save as(?! project)/);
	await page.locator(".menu-popup:visible .menu-item", { hasText: "Other format" }).click();
	await box.locator("button", { hasText: "Continue" }).click();
	await expect(page.locator(".save-as option").first()).toHaveText("PNG (*.png)");
	await expect(page.locator(".save-as .file-name")).toHaveValue("Untitled.png");
	await page.locator(".save-as button", { hasText: "Cancel" }).click();
	// Ctrl+S in a picture that came with "Open with" asks, too: it wrote a flat file without a word.
	await page.evaluate(async () => {
		const f = await import("/src/functions.js");
		f.open_from_file(new File([await new Promise((done) => { main_canvas.toBlob(done); })], "with-handle.png", { type: "image/png" }), /** @type {any} */ ({ name: "with-handle.png" }));
	});
	await page.waitForFunction(() => file_name === "with-handle.png");
	await page.evaluate(async () => {
		const { empty_picture } = await import("/src/picture-snapshots.js");
		const f = await import("/src/functions.js");
		f.change_layers("New layer", ({ list, active, background }) => ({ background, active: active + 1, list: [...list, { hidden: false, picture: empty_picture(120, 90) }] }));
	});
	await page.keyboard.press("Control+s");
	await expect(box).toContainText("The file will have all layers in one picture.");
	await box.locator("button", { hasText: "Cancel" }).click();
});

test("the Win98 UI opens a project as one picture, and saves no project", async ({ page }) => {
	await start_in(page, "classic.css");
	await page.goto("/");
	await page.waitForFunction(() => typeof selected_colors !== "undefined" && document.querySelector(".tool.selected"));
	await open(page, THREE);
	await expect(page.locator(".message-box")).toContainText("The classic interface has no layers");
	await page.locator(".message-box button").first().click();
	expect(await page.evaluate(() => [file_name, file_format, saved, current_history_node.layers, [...main_ctx.getImageData(300, 200, 1, 1).data].every((v) => v > 249)])).toEqual(["x", "image/png", true, null, true]);
	await page.keyboard.press("Control+Shift+s");
	await expect(page.locator(".save-as option").first()).toHaveText("PNG (*.png)");
	await expect(page.locator(".save-as option", { hasText: "paint" })).toHaveCount(0);
});

test("a project in Just and then a Classic theme: the copy is no project any more", async ({ page }) => {
	await openJust(page);
	await open(page, THREE);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await page.waitForFunction(() => document.documentElement.dataset.uiFamily === "win98" && !current_history_node.layers);
	expect(await page.evaluate(() => [file_name, file_format])).toEqual(["x", "image/png"]);
});

test("a damaged or hostile project ends in a message, soon", async ({ page }) => {
	await openJust(page);
	/** Another number (4 bytes) after some letters. */
	const changed = (after, skip, value, nth = 1) => {
		const bytes = Buffer.from(THREE);
		let at = -1;
		for (let i = 0; i < nth; i++) {
			at = bytes.indexOf(after, at + 1);
		}
		bytes.writeUInt32BE(value, at + after.length + skip);
		return bytes;
	};
	const cases = {
		"cut": THREE.subarray(0, THREE.length - 900),
		"only its head": THREE.subarray(0, 64),
		"as wide as nothing can be": changed("ispe", 4, 0x7fffffff),
		"bigger than what is packed": changed("ispe", 4, 4000),
		"smaller than what is packed": changed("ispe", 4, 40),
		"a box longer than the file": changed("ftyp", -8, 0x7fffffff),
	};
	const results = await page.evaluate(async (cases) => {
		const { read_image_file } = await import("/src/functions.js");
		const results = {};
		for (const [name, bytes] of Object.entries(cases)) {
			const start = performance.now();
			const outcome = await new Promise((resolve) => { read_image_file(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))]), (error) => { resolve(error ? "error" : "opened"); }); });
			results[name] = performance.now() - start < 5000 ? outcome : "slow";
		}
		return results;
	}, Object.fromEntries(Object.entries(cases).map(([name, bytes]) => [name, bytes.toString("base64")])));
	expect(new Set(Object.values(results))).toEqual(new Set(["error"]));
	// Any number of layers, or of properties of one, in a small file (the review: a file of 100 KB took half a minute).
	expect(await page.evaluate(async () => {
		const { read_file, write_file } = await import("/src/paint-codec.js");
		const outcome = (file) => {
			const start = performance.now();
			let result = "read";
			try {
				read_file(file, () => { });
			} catch (error) {
				result = error.message;
			}
			return [result.includes("damaged"), performance.now() - start < 1000];
		};
		const project = { width: 1, height: 1, background: { color: "#ffffff", hidden: false }, active: 0, hidden: [] };
		const many = (count) => write_file(project, Array.from({ length: count }, () => new Uint8Array(1))).arrayBuffer();
		const repeated = new Uint8Array(await many(900));
		// Every entry of `ipma` about the first layer: its list of properties grows and grows.
		const at = new TextDecoder("latin1").decode(repeated).indexOf("ipma") + 12;
		for (let i = 0; i < 900; i++) {
			repeated.set([0, 1], at + 9 * i);
		}
		// Lists of 1000 parts in boxes of 14 bytes: each goes on in the boxes after it (the audit before 3.1.0).
		const box = (type, ...parts) => {
			const size = 8 + parts.reduce((sum, part) => sum + part.length, 0);
			const bytes = new Uint8Array(size);
			new DataView(bytes.buffer).setUint32(0, size);
			bytes.set(new TextEncoder().encode(type), 4);
			parts.reduce((at, part) => { bytes.set(part, at); return at + part.length; }, 8);
			return bytes;
		};
		let id = 0;
		const list = () => { id++; return box("dimg", [id >> 24, id >> 16, id >> 8, id].map((v) => v & 255), [1000 >> 8, 1000 & 255]); };
		const lists = Array.from({ length: 20 }, () => box("iref", [1, 0, 0, 0], ...Array.from({ length: 1900 }, list)));
		const endless = box("meta", [0, 0, 0, 0], ...lists, box("free", new Uint8Array(5000)));
		return [outcome(await many(1000)), outcome(await many(1001)), outcome(repeated.buffer), outcome(endless.buffer)];
	})).toEqual([[false, true], [true, true], [true, true], [true, true]]);
	// The same bytes for every layer: a file of a few MB would take hours.
	expect(await page.evaluate(async (bytes) => {
		const { read_file } = await import("/src/paint-codec.js");
		const file = Uint8Array.from(bytes);
		const refs = new TextDecoder("latin1").decode(file).indexOf("dimg");
		const view = new DataView(file.buffer);
		const [first] = [view.getUint16(refs + 8)];
		view.setUint16(refs + 10, first);
		view.setUint16(refs + 12, first);
		// (And a long one, or three times a short one is still less than the file.)
		const places = new TextDecoder("latin1").decode(file).indexOf("iloc") + 12;
		view.setUint32(places + 12, file.length - view.getUint32(places + 8));
		try {
			read_file(file.buffer, () => { });
			return "read";
		} catch (error) {
			return error.message;
		}
	}, [...THREE])).toContain("damaged");
	await open_and_fail(page);
});
/** The message a user gets. */
const open_and_fail = async (page) => {
	await page.evaluate(async (bytes) => { (await import("/src/functions.js")).open_from_file(new File([Uint8Array.from(bytes)], "cut.paint")); }, [...THREE.subarray(0, 3000)]);
	await expect(page.locator(".message-box, .window", { hasText: "Paint cannot open this file." }).first()).toBeVisible();
	expect(await page.evaluate(() => [undos.length, redos.length])).toEqual([0, 0]);
};
