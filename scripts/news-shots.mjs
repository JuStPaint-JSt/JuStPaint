// Dev-only: the picture of each version in What's new (D-099) and at the top of its GitHub release: an ordinary
// screenshot of that very version, with what was new in it: drawn, or with the pointer on it. (The owner:
// no backgrounds, no tilted windows.)
//   node scripts/news-shots.mjs <the owner's logo> <folder with the versions> [only=3.1.0,3.0.0] [release=<folder>]
// Each version in a folder of its own: git archive v2.1.0 app | tar x -C <folder>/2.1.0
// Without `release`: app/images/news/<version>.webp, light, for both themes (then `npm run sw`). With it:
// JuStPaint-<version>-light.webp and -dark.webp there, bigger, with a window's corners and shadow, as
// scripts/release-shot.mjs makes them.
// A new version: a new scene here, on top.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, open_app, serve } from "./bench/common.mjs";

const [logo_file, versions_folder, ...rest] = process.argv.slice(2);
const options = Object.fromEntries(rest.map((arg) => arg.split("=")));
const logo = `data:image/png;base64,${readFileSync(logo_file, "base64")}`;
/** Of the app's window: 16:9, as the picture in What's new. */
const SIZE = { width: 1200, height: 675 };
/** How wide it is there (CSS px); the file has twice as many pixels. */
const SHOWN = 548;
/** Room for the shadow around the window on GitHub. */
const MARGIN = 24;

// #region What the scenes do in the app
/** Opens a picture. @param {import("@playwright/test").Page} page */
const open_picture = async (page, url = logo) => {
	await page.evaluate(async (url) => {
		const app = await import("./src/functions.js");
		app.open_from_file(new File([await (await fetch(url)).blob()], "WiN.png", { type: "image/png" }));
	}, url);
	await page.waitForTimeout(900);
};
const zoom = (page, magnification) => page.evaluate(async (magnification) => { (await import("./src/functions.js")).set_magnification(magnification); }, magnification);
const call = (page, name) => page.evaluate(async (name) => { await (await import("./src/functions.js"))[name](); }, name);
/** Puts a window of the app at the right, beside the picture. */
const place = (page, selector) => page.locator(selector).evaluate((element) => {
	Object.assign(element.style, { left: `${innerWidth - element.offsetWidth - 40}px`, top: `${Math.max(30, Math.round((innerHeight - element.offsetHeight) / 2) - 20)}px` });
});
/** A new, empty picture. */
const resize = (page, width, height) => page.evaluate(async ([width, height]) => { (await import("./src/functions.js")).resize_canvas_and_save_dimensions(width, height); }, [width, height]);
const tip = (page, name) => page.locator(`.just-toolbar [data-tooltip="${name}"], .just-toolbar [aria-label="${name}"]`).first();
/** Drags in the picture's pixels. */
const drag = async (page, points, steps = 6) => {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	const at = ([px, py]) => [x + px, y + py];
	await page.mouse.move(...at(points[0]));
	await page.mouse.down();
	for (const point of points.slice(1)) {
		await page.mouse.move(...at(point), { steps });
	}
	await page.mouse.up();
	await page.waitForTimeout(80);
};
/** A color for Color 1 and Color 2. */
const colors = (page, foreground, background) => page.evaluate(([foreground, background]) => {
	/* global selected_colors */
	Object.assign(selected_colors, { foreground, background });
	$(window).trigger("option-changed");
}, [foreground, background]);
/** Outline or Fill of a shape. */
const choose = async (page, list, entry) => {
	await page.locator(`.just-shape-styles [data-tooltip="${list}"]`).click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: entry }).first().click();
};
/** Its circles: two colors, middle, radius. */
const CIRCLES = [["#ff5e57", "#ff4c8b", 172, 181, 141], ["#7ddb86", "#1f8a70", 415, 170, 129], ["#8e44ff", "#56dfe6", 170, 394, 118], ["#ffe34d", "#ffb52e", 400, 344, 80]];
/** The same, each drawn over the last one: steps for the History. */
const logo_in_steps = (page) => page.evaluate(async ([circles, url]) => {
	const { undoable } = await import("./src/functions.js");
	const { get_icon_for_tool } = await import("./src/helpers.js");
	const { TOOL_BRUSH, TOOL_ELLIPSE, tools } = await import("./src/tools.js");
	const image = await createImageBitmap(await (await fetch(url)).blob());
	const step = (name, id, clip) => undoable({ name, icon: get_icon_for_tool(tools.find((tool) => tool.id === id)) }, () => {
		main_ctx.save();
		main_ctx.beginPath();
		clip(main_ctx);
		main_ctx.clip();
		main_ctx.drawImage(image, 0, 0);
		main_ctx.restore();
	});
	for (const [, , x, y, r] of circles) {
		step("Ellipse", TOOL_ELLIPSE, (ctx) => { ctx.arc(x, y, r + 3, 0, 7); });
	}
	for (const x of [90, 190, 280, 340, 440]) {
		step("Brush", TOOL_BRUSH, (ctx) => { ctx.rect(0, 0, x + 60, 560); });
	}
}, [CIRCLES, logo]);
/** The logo, a layer for each of its parts. */
const logo_in_layers = async (page) => {
	await page.evaluate(async ([circles, url]) => {
		/* global main_canvas, main_ctx */
		const f = await import("./src/functions.js");
		const { empty_picture } = await import("./src/picture-snapshots.js");
		const image = await createImageBitmap(await (await fetch(url)).blob());
		const [width, height] = [image.width, image.height];
		f.resize_canvas_and_save_dimensions(width, height);
		const paint = (draw) => f.undoable({ name: "Layer" }, () => { main_ctx.clearRect(0, 0, width, height); draw(main_ctx); });
		const add = () => f.change_layers("New layer", ({ list, active, background }) => ({ background, active: active + 1, list: [...list, { hidden: false, picture: empty_picture(width, height) }] }));
		for (const [from, to, x, y, r] of circles) {
			add();
			paint((ctx) => {
				const gradient = ctx.createLinearGradient(x - r, y - r / 2, x + r, y + r / 2);
				gradient.addColorStop(0, from);
				gradient.addColorStop(1, to);
				ctx.fillStyle = gradient;
				ctx.beginPath();
				ctx.arc(x, y, r, 0, 7);
				ctx.fill();
			});
		}
		add();
		paint((ctx) => {
			// The letters: all that is dark.
			ctx.drawImage(image, 0, 0);
			const pixels = ctx.getImageData(0, 0, width, height);
			for (let i = 0; i < pixels.data.length; i += 4) {
				pixels.data[i + 3] = pixels.data[i] < 60 && pixels.data[i + 1] < 80 ? 255 : 0;
			}
			ctx.putImageData(pixels, 0, 0);
		});
	}, [CIRCLES, logo]);
	await tip(page, "Layers").click();
	await page.waitForTimeout(400);
};
/** The logo, as big as a photo. */
const big_logo = (page) => page.evaluate(async (url) => {
	const canvas = new OffscreenCanvas(5800, 5600);
	canvas.getContext("2d").drawImage(await createImageBitmap(await (await fetch(url)).blob()), 0, 0, 5800, 5600);
	const blob = await canvas.convertToBlob();
	return new Promise((done) => {
		const reader = new FileReader();
		reader.onload = () => { done(reader.result); };
		reader.readAsDataURL(blob);
	});
}, logo);
/** The pointer over a place: a screenshot has none of its own. */
const point = async (page, x, y) => {
	await page.mouse.move(x, y);
	await page.evaluate(([x, y]) => {
		document.querySelector("#pointer")?.remove();
		document.documentElement.insertAdjacentHTML("beforeend", `<svg id="pointer" style="position: fixed; left: ${x}px; top: ${y}px; z-index: 999999; pointer-events: none" width="19" height="28" viewBox="0 0 19 28"><path d="M1 1v21.5l5-4.8 3.2 7.7 4-1.7-3.2-7.5h7z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>`);
	}, [x, y]);
	await page.waitForTimeout(250);
};
/** @param {import("@playwright/test").Locator} target */
const point_at = async (page, target, along = 0.5) => {
	const { x, y, width, height } = await target.boundingBox();
	await point(page, x + width * along, y + height * 0.55);
};
// #endregion

/**
 * What a version shows. Each gets a page with its app, and prepares it.
 * @type {Record<string, (page: import("@playwright/test").Page, open: (theme?: string, phone?: boolean) => Promise<import("@playwright/test").Page>, dark: boolean) => Promise<void | import("@playwright/test").Page[]>>}
 */
const SCENES = {
	"3.3.0": async (page) => {
		await open_picture(page);
		await zoom(page, 0.75);
		await tip(page, "Remove background").click();
		await page.waitForTimeout(1500);
		await point_at(page, tip(page, "Remove background"));
	},
	"3.2.0": async (page) => {
		await resize(page, 760, 400);
		await page.evaluate(() => { globalThis.stroke_size = 5; });
		const shape = async (name, box, color, fill) => {
			await tip(page, name).click();
			await colors(page, "#04203f", color);
			await choose(page, "Fill", fill);
			await drag(page, box);
		};
		await shape("Five-point star", [[615, 30], [740, 155]], "#ffc62e", "Crayon");
		await shape("Lightning", [[620, 225], [735, 365]], "#56b6f7", "Marker");
		await shape("Heart", [[45, 45], [355, 355]], "#ff4c6b", "Solid fill");
		await page.locator('.just-shape-styles [data-tooltip="Fill"]').click();
		await point_at(page, page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Watercolor brush" }).first(), 0.6);
		await page.waitForTimeout(600);
	},
	"3.1.0": async (page) => {
		await logo_in_layers(page);
		await zoom(page, 0.75);
		await page.locator(".just-menu-row .menu-button").first().click();
		await point_at(page, page.locator(".menu-popup:visible .menu-item", { hasText: "Save as project" }), 0.6);
	},
	"3.0.0": async (page) => {
		await logo_in_layers(page);
		await zoom(page, 0.75);
		await point_at(page, page.locator(".just-layers-panel, .just-layers").first(), 0.5);
	},
	"2.5.0": async (_page, open, dark) => {
		const theme = dark ? "just-dark.css" : "just-light.css";
		const phones = await Promise.all([open(theme, true), open(theme, true), open(theme, true)]);
		await Promise.all(phones.map((page) => open_picture(page)));
		await phones[1].locator(".just-group-shapes .just-group-collapsed").tap();
		await phones[2].locator(".just-group-colors .just-group-collapsed").tap();
		await phones[2].waitForTimeout(400);
		return phones;
	},
	"2.2.0": async (page) => {
		await resize(page, 760, 400);
		await write_text(page, [[130, 150], [640, 270]], [["Turned ", "Red"], ["Text", "Indigo"]], 72);
		const handle = await page.locator(".turning-handle").boundingBox();
		const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2];
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x - 30, y + 4, { steps: 8 });
		await page.mouse.up();
		await page.waitForTimeout(300);
		await point_at(page, page.locator(".turning-handle"));
	},
	"2.1.0": async (page) => {
		await resize(page, 760, 380);
		const shape = async (name, box, color, fill, outline = "Solid outline") => {
			await tip(page, name).click();
			await colors(page, "#04203f", color);
			await choose(page, "Outline", outline);
			await choose(page, "Fill", fill);
			await drag(page, box);
		};
		await page.evaluate(() => { globalThis.stroke_size = 5; });
		await shape("Heart", [[30, 30], [180, 170]], "#ff4c6b", "Watercolor brush");
		await shape("Five-point star", [[210, 20], [370, 180]], "#ffc62e", "Crayon");
		await shape("Lightning", [[400, 20], [520, 180]], "#ff8b3d", "Oil brush");
		await shape("Cloud callout", [[560, 25], [730, 165]], "#56b6f7", "Marker");
		await shape("Hexagon", [[40, 220], [180, 350]], "#8e44ff", "Natural pencil");
		await shape("Right arrow", [[210, 225], [370, 345]], "#2fae78", "Crayon", "Crayon");
		await shape("Six-point star", [[430, 225], [570, 355]], "#ff4c8b", "Watercolor brush");
	},
	"2.0.0": async (page) => {
		await resize(page, 760, 400);
		await write_text(page, [[80, 110], [680, 280]], [["P", "Red"], ["a", "Orange"], ["i", "Gold"], ["n", "Green"], ["t", "Blue"], ["+", "Indigo"], ["+", "Purple"]], 120);
	},
	"1.8.0": async (page) => {
		await resize(page, 580, 560);
		await logo_in_steps(page);
		await call(page, "show_document_history");
		await page.waitForTimeout(400);
		await page.locator(".history-window .history-view").evaluate((element) => { element.style.height = "300px"; });
		await place(page, ".history-window");
	},
	"1.7.0": async (page) => {
		await resize(page, 900, 500);
		await strokes(page, 7);
	},
	"1.6.0": async (page) => {
		await open_picture(page, await big_logo(page));
		await page.waitForTimeout(1500);
		await zoom(page, 0.125);
		await call(page, "image_attributes");
		await page.waitForTimeout(400);
		await place(page, ".attributes-window");
	},
	"1.5.0": async (page) => {
		await open_picture(page);
		await page.locator(".menu-button", { hasText: "Extras" }).click();
		await page.locator(".menu-popup:visible .menu-item", { hasText: "Themes" }).click();
		await point_at(page, page.locator(".menu-popup:visible .menu-item", { hasText: "System" }), 0.6);
	},
	"1.0.0": async (page) => {
		await open_picture(page);
		await call(page, "show_about_paint");
		await page.waitForTimeout(300);
		await place(page, ".about-paint");
	},
};
/** The Windows 98 interface was the only one. */
const WIN98 = ["1.0.0", "1.5.0", "1.6.0", "1.7.0", "1.8.0"];

/** Text in several colors of the toolbar in one box, which stays open. */
async function write_text(page, box, parts, size) {
	/* global text_tool_font */
	await page.evaluate((size) => { text_tool_font.size = size; }, size);
	await tip(page, "Text").click();
	await drag(page, box);
	for (const [text, color] of parts) {
		await page.locator(`.just-swatches [data-tooltip="${color}"]`).click();
		await page.locator(".textbox-editor").focus();
		await page.keyboard.type(text);
	}
	await page.mouse.move(5, 5);
	await page.waitForTimeout(300);
}
/** Long waves with the version's own Brush, by hand: its edges are as they were then (soft ones came with 2.1.0). */
async function strokes(page, count) {
	const COLORS = ["#ff4c6b", "#ff8b3d", "#ffc62e", "#2fae78", "#22b8c9", "#0078d7", "#8e44ff"];
	await page.locator('.tool[title="Brush"]').click();
	const [width, height] = await page.evaluate(() => [main_canvas.width, main_canvas.height]);
	for (let i = 0; i < count; i++) {
		await page.evaluate((color) => {
			/* global brush_size:writable */
			brush_size = 18;

			selected_colors.foreground = color;
			$(window).trigger("option-changed");
		}, COLORS[i % COLORS.length]);
		await drag(page, Array.from({ length: 61 }, (_, k) => k / 60).map((t) => [width * (0.06 + 0.88 * t), height * (0.2 + 0.6 * i / Math.max(1, count - 1) + 0.13 * Math.sin(t * 7 + i * 0.35))]), 1);
	}
	await page.mouse.move(5, 5);
	await page.waitForTimeout(200);
}

const versions = Object.keys(SCENES).filter((version) => !options.only || options.only.split(",").includes(version)).map((name) => ({ name, dir: join(versions_folder, name, "app") }));
await serve(versions, 8890);
const browser = await launch({ gpu: false });
const out = options.release ?? "app/images/news";
mkdirSync(out, { recursive: true });

/** @param {{ name: string, url: string }} version @param {boolean} dark */
async function make({ name, url }, dark) {
	const contexts = [];
	const open = async (theme, phone = false) => {
		const { context, page } = await open_app(browser, url, { theme, viewport: phone ? { width: 400, height: 800 } : SIZE, scale: 2, phone });
		contexts.push(context);
		page.setDefaultTimeout(8000);
		await page.waitForTimeout(400);
		return page;
	};
	const page = await open(WIN98.includes(name) ? (dark ? "dark.css" : "classic.css") : dark ? "just-dark.css" : "just-light.css");
	// (Phones stand next to each other, on white: their screens are upright.)
	const pages = await SCENES[name](page, open, dark) ?? [page];
	const images = await Promise.all(pages.map(async (page) => `data:image/png;base64,${(await page.screenshot({ type: "png" })).toString("base64")}`));
	const [margin, width] = options.release ? [MARGIN, SIZE.width] : [0, SHOWN];
	const height = width * 9 / 16;
	const context = await browser.newContext({ viewport: { width: width + 2 * margin, height: Math.round(height) + 2 * margin }, deviceScaleFactor: 2 });
	contexts.push(context);
	const frame = await context.newPage();
	const edge = "0 0 0 1px rgb(128 128 128 / 0.35)";
	const window_style = options.release ? `border-radius: 10px; box-shadow: ${edge}, 0 6px 18px rgb(0 0 0 / 0.28);` : "";
	await frame.setContent(`<body style="margin: ${margin}px"><div style="display: flex; justify-content: space-evenly; align-items: center; width: ${width}px; height: ${height}px; background: #fff; overflow: hidden; ${window_style}">${
		images.map((src) => `<img src="${src}" style="${images.length > 1 ? `height: 92%; border-radius: ${width / 60}px; box-shadow: ${edge}` : "width: 100%; height: 100%"}">`).join("")}</div>`);
	await frame.waitForFunction(() => [...document.images].every((image) => image.complete));
	const cdp = await context.newCDPSession(frame);
	await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
	const { data } = await cdp.send("Page.captureScreenshot", { format: "webp", quality: options.release ? 90 : 75 });
	const file = join(out, options.release ? `JuStPaint-${name}-${dark ? "dark" : "light"}.webp` : `${name}.webp`);
	writeFileSync(file, Buffer.from(data, "base64"));
	console.log(file, statSync(file).size);
	await Promise.all(contexts.map((context) => context.close()));
}
// (A few at once: the machine has more to do.)
const jobs = versions.flatMap((version) => (options.release ? [false, true] : [false]).map((dark) => () => make(version, dark)));
await Promise.all(Array.from({ length: 3 }, async () => {
	for (let job = jobs.shift(); job; job = jobs.shift()) {
		await job().catch((error) => { console.error(String(error).slice(0, 600)); process.exitCode = 1; });
	}
}));
await browser.close();
process.exit();
