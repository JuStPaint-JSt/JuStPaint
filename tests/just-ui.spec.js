// The Just UI chrome (D-036 stage C): toolbar, sliders, status bar, menus
// and Settings wired to the engine; dummies only say "Coming soon!".
// App globals, read inside page.evaluate():
/* global $G, $canvas_area, main_ctx, text_tool_font, textbox, tool_transparent_mode, airbrush_size:writable, brush_shape:writable, default_canvas_height, default_canvas_width, transparency:writable, brush_size:writable, eraser_size:writable, get_tool_by_id, magnification, main_canvas, showMessageBox, pencil_size:writable, pointer:writable, pointer_previous:writable, selected_colors, selected_tool, selection, stroke_size:writable, undos */
import { test, expect } from "./fixtures.js";
import { canvasHash, canvasSample, clickOnCanvas, dragOnCanvas, maxDifference, openApp, openJust, waitForAutosave } from "./helpers.js";

const toolId = (page) => page.evaluate(() => selected_tool.id);
const toolbar = (page) => page.locator(".just-toolbar");
const toolButton = (page, name) => page.locator(`.just-group-tools .just-button[aria-label="${name}"]`);
const shapeOption = (page, name) => page.locator(`.just-group-shapes .just-dropdown[data-tooltip="${name}"]`);

test("tool buttons select engine tools and follow the selection", async ({ page }) => {
	await openJust(page);
	await expect(toolButton(page, "Pencil")).toHaveAttribute("aria-pressed", "true");
	for (const [name, id] of [["Fill", "TOOL_FILL"], ["Text", "TOOL_TEXT"], ["Eraser", "TOOL_ERASER"],
		["Color picker", "TOOL_PICK_COLOR"], ["Magnifier", "TOOL_MAGNIFIER"], ["Pencil", "TOOL_PENCIL"]]) {
		await toolButton(page, name).click();
		expect(await toolId(page)).toBe(id);
		await expect(toolButton(page, name)).toHaveAttribute("aria-pressed", "true");
	}
	// Selection: the split button's list, then its main part.
	await page.locator(".just-group-selection .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Free-form" }).click();
	expect(await toolId(page)).toBe("TOOL_FREE_FORM_SELECT");
	await toolButton(page, "Pencil").click();
	await page.locator(".just-group-selection .just-split-main").click();
	expect(await toolId(page)).toBe("TOOL_FREE_FORM_SELECT");
});

/** The Size slider position (0-1000) for a size (D-037: size = 1 + 247 t^2). */
const sizePosition = (size) => String(Math.round(1000 * Math.sqrt((size - 1) / 247)));

test("brushes and the size slider set the engine's tool and size", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Calligraphy pen" }).click();
	expect(await page.evaluate(() => [selected_tool.id, brush_shape])).toEqual(["TOOL_BRUSH", "diagonal"]);
	const slider = page.locator(".just-side .just-slider").first();
	await expect(slider).toBeVisible();
	await slider.fill(sizePosition(20));
	expect(await page.evaluate(() => brush_size)).toBe(20);
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Airbrush" }).click();
	expect(await toolId(page)).toBe("TOOL_AIRBRUSH");
	await slider.fill("326"); // (from 4 px: 4 + 244 t^2)
	expect(await page.evaluate(() => [airbrush_size, brush_size])).toEqual([30, 20]);
	// No size for the fill tool: its Tolerance card instead; none for the
	// color picker.
	await toolButton(page, "Fill").click();
	await expect(slider).toBeHidden();
	await expect(page.locator('.just-side .just-slider[aria-label="Tolerance"]')).toBeVisible();
	await toolButton(page, "Color picker").click();
	await expect(page.locator(".just-side")).toBeHidden();
});

test("shapes draw with the chosen fill, thickness and colors", async ({ page }) => {
	await openJust(page);
	await expect(shapeOption(page, "Fill")).toBeDisabled();
	await toolbar(page).locator('.just-shape[data-tooltip="Rectangle"]').click();
	expect(await toolId(page)).toBe("TOOL_RECTANGLE");
	await shapeOption(page, "Fill").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Solid fill" }).click();
	await shapeOption(page, "Size").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "8px" }).click();
	expect(await page.evaluate(() => [stroke_size, get_tool_by_id("TOOL_ELLIPSE").$options.fill])).toEqual([8, true]);

	await toolbar(page).locator('.just-color[data-tooltip="Red"]').click();
	await toolbar(page).locator('.just-color-slot[data-tooltip="Color 2"]').click();
	await toolbar(page).locator('.just-color[data-tooltip="Blue"]').click();
	expect(await page.evaluate(() => [selected_colors.foreground, selected_colors.background])).toEqual(["#ed1c24", "#00a2e8"]);

	const before = await canvasHash(page);
	await dragOnCanvas(page);
	expect(await canvasHash(page)).not.toBe(before);
});

test("undo, redo, zoom and image buttons work", async ({ page }) => {
	await openJust(page);
	const undo = page.locator('.just-menu-row [data-tooltip^="Undo"]');
	const redo = page.locator('.just-menu-row [data-tooltip^="Redo"]');
	await expect(undo).toBeDisabled();
	// WHY samples: Brave farbles canvas reads, so a restored image may not hash the same.
	const blank = await canvasSample(page);
	await dragOnCanvas(page);
	await expect(undo).toBeEnabled();
	expect(maxDifference(await canvasSample(page), blank)).toBeGreaterThan(200);
	await undo.click();
	expect(maxDifference(await canvasSample(page), blank)).toBeLessThanOrEqual(2);
	await expect(redo).toBeEnabled();

	// Zoom presets, the zoom field, the +/- buttons; the status bar follows.
	await page.locator(".just-zoom-more").click();
	await page.locator(".just-zoom-flyout .just-flyout-item", { hasText: /^200%$/ }).click();
	expect(await page.evaluate(() => magnification)).toBe(2);
	await page.locator(".just-zoom-input").fill("5000");
	await page.locator(".just-zoom-input").press("Enter");
	expect(await page.evaluate(() => magnification)).toBe(10);
	await expect(page.locator(".just-zoom-input")).toHaveValue("1000%");
	await page.locator(".just-zoom-input").fill("50");
	await page.locator(".just-zoom-input").press("Enter");
	expect(await page.evaluate(() => magnification)).toBe(0.5);
	await page.locator('.just-status-bar [data-tooltip="Zoom in"]').click();
	expect(await page.evaluate(() => magnification)).toBe(0.75);
	await expect(page.locator(".just-zoom-input")).toHaveValue("75%");

	// Rotate right swaps the canvas size.
	const [w, h] = await page.evaluate(() => [main_canvas.width, main_canvas.height]);
	await toolbar(page).locator('.just-button[data-tooltip="Rotate"]').click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Rotate right 90°" }).click();
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([h, w]);
	await expect(page.locator(".just-status-bar")).toContainText(`${h} × ${w}px`);
});

test("the canvas is centered in the canvas area", async ({ page }) => {
	await openJust(page);
	const area = await page.locator(".canvas-area").boundingBox();
	const canvas = await page.locator(".main-canvas").boundingBox();
	const left = canvas.x - area.x;
	const right = area.x + area.width - (canvas.x + canvas.width);
	expect(Math.abs(left - right)).toBeLessThan(4);
});

test("no dummies are left in the toolbar and the menus (D-036)", async ({ page }) => {
	await openJust(page);
	await expect(toolbar(page).locator(".just-dummy")).toHaveCount(0); // (since D-095: Layers was the last one)
	await page.keyboard.press("Alt+E");
	await page.locator(".menu-popup:visible .menu-item[aria-label='Copy visible layers']").hover();
	await page.waitForTimeout(200);
	await expect(page.locator(".just-tooltip:visible")).toHaveCount(0);
});

test("Settings switches the theme and the UI family", async ({ page }) => {
	await openJust(page);
	// The installed app's title bar follows the theme (D-037 2026-12-17).
	const title_bar = () => page.evaluate(() => document.querySelector("meta[name='theme-color']").getAttribute("content"));
	await expect.poll(title_bar).toBe("#f3f3f3");
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await expect(page.locator(".just-settings")).toBeVisible();
	await expect(page.locator(".just-settings input[value='just-light.css']")).toBeChecked();
	// What's new is in the menu row (D9), not here (D-083 Am. 1).
	await expect(page.locator(".just-settings", { hasText: /What's new|Check for updates/ })).toHaveCount(0);
	await page.locator(".just-settings label", { hasText: "Dark" }).first().click();
	await expect.poll(() => page.evaluate(() => localStorage["jspaint theme"])).toBe("just-dark.css");
	await expect.poll(title_bar).toBe("#202020");
	await page.locator(".just-settings label", { hasText: "Use system setting" }).click();
	await expect.poll(() => page.evaluate(() => localStorage["jspaint theme"])).toBe("just-system");
	await page.locator(".just-settings label", { hasText: "Classic Light" }).click();
	await expect.poll(() => page.evaluate(() => document.documentElement.dataset.uiFamily)).toBe("win98");
	await expect(page.locator(".just-settings")).toBeHidden();
	await expect(page.locator(".just-top")).toBeHidden();
	await expect(page.locator(".vertical > .menus")).toBeVisible();
	await expect.poll(title_bar).toBe("#000080");
	// The canvas goes back to the Win98 padding.
	expect(await page.locator(".canvas-area").evaluate((el) => el.style.padding)).toBe("");
});

test("Settings > About: credits, local documents, Donate, Send feedback (D-038)", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	const about = page.locator(".just-settings-about");
	await expect(about).toContainText(/JuStPaint \d+\.\d+\.\d+/);
	await expect(about).toContainText("\u{1F12F} 2026 WiN - Wszystko i Nic. All rights reversed.");
	await expect(about).toContainText("Based on JS Paint by Isaiah Odhner.");
	await expect(about).not.toContainText("on every system"); // (D-069 Am. 1)
	const documents = [
		["License Terms", "GNU GENERAL PUBLIC LICENSE"],
		["Privacy Policy", "JuStPaint - Privacy Policy"],
		["JS Paint License", "Isaiah Odhner"],
		["Third-Party Software Acknowledgements", "Photopea"],
	];
	await expect(about.locator("a")).toHaveCount(documents.length);
	for (const [label, text] of documents) {
		const link = about.locator("a", { hasText: label });
		await expect(link).toHaveAttribute("target", "_blank");
		const doc = await page.request.get(await link.evaluate((a) => a.href));
		expect(doc.ok()).toBe(true);
		expect(await doc.text()).toContain(text);
	}
	// WHY a stub: opening github.com would break the network guard.
	await page.evaluate(() => {
		window.__opened = [];
		window.open = (...args) => { window.__opened.push(args); return null; };
	});
	// Donate is a dummy left of Send feedback: no link, only "Coming soon!".
	const donate = about.locator("button", { hasText: "Donate" });
	const feedback = about.locator("button", { hasText: "Send feedback" });
	expect((await donate.boundingBox()).x).toBeLessThan((await feedback.boundingBox()).x);
	await donate.click();
	await expect(page.locator(".just-tooltip", { hasText: "Donate - Coming soon!" })).toBeVisible();
	expect(await page.evaluate(() => window.__opened)).toEqual([]);
	await feedback.click();
	expect(await page.evaluate(() => window.__opened)).toEqual([["https://github.com/JuStPaint-JSt/JuStPaint/issues", "_blank", "noopener,noreferrer"]]);
});

test("What's new: the megaphone left of the gear (D-037 D9)", async ({ page }) => {
	await openJust(page);
	const news = page.locator('.just-menu-row [data-tooltip="What\'s new"]');
	const settings = page.locator('.just-menu-row [data-tooltip="Settings"]');
	expect((await news.boundingBox()).x).toBeLessThan((await settings.boundingBox()).x);
	// A dot on the megaphone until News is opened (D-042).
	await expect(news).toHaveClass(/just-news-unseen/);
	// (Only there: the gear has one on a phone, where the megaphone is in Settings.)
	expect(await settings.evaluate((gear) => getComputedStyle(gear, "::after").display)).toBe("none");
	await news.click();
	await expect(page.locator(".window:visible .window-title", { hasText: "What's new" })).toHaveCount(1);
	await expect(news).not.toHaveClass(/just-news-unseen/);
	expect(await page.evaluate(() => localStorage["jspaint latest news seen"])).toBe("3.2.0");
	await page.reload();
	await page.waitForFunction(() => document.querySelector(".just-toolbar"));
	await expect(news).not.toHaveClass(/just-news-unseen/);
});

test("What's new in Just: the versions, and the chosen one with its picture; none of it in the Win98 UI (D-099)", async ({ page }) => {
	const pictures = [];
	page.on("request", (request) => { if (request.url().includes("/images/news/")) { pictures.push(request.url().split("/").pop()); } });
	await openJust(page);
	const show_news = () => page.evaluate(async () => { await (await import("/src/functions.js")).show_news(); });
	const close_news = () => page.locator(".news-window .window-close-button").click();
	expect(pictures).toEqual([]); // (a start loads none)
	await Promise.all([show_news(), show_news()]); // (a double click: still one)
	await expect(page.locator(".news-window")).toHaveCount(1);
	const choices = page.locator(".just-news-versions input");
	const shown = page.locator(".news-entry:visible");
	await expect(choices).toHaveCount(await page.locator(".news-entry").count());
	await expect(page.locator(".just-news-versions label").first()).toHaveText(/^3\.2\.0 - Point, Click, Save\s*28\.12\.2026$/);
	await expect(shown).toHaveCount(1);
	await expect(shown.locator("h1")).toHaveText("Version 3.2.0 - Point, Click, Save");
	expect(pictures).toEqual(["3.2.0.webp"]);
	// The list has the focus: the arrow keys go through the versions, and the picture gets none of them.
	await page.keyboard.press("ArrowDown");
	await expect(shown).toHaveCount(1);
	await expect(shown.locator("h1")).toHaveText(/^Version 3\.1\.0/);
	expect(pictures).toEqual(["3.2.0.webp", "3.1.0.webp"]);
	// Quickly over all of them, and back: one is left, and every version has its picture.
	for (let i = await choices.count(); i > 2; i--) {
		await page.keyboard.press("ArrowDown");
	}
	await expect(shown).toHaveCount(1);
	await expect(shown.locator("h1")).toHaveText("Version 1.0.0 - Just Paint!");
	const broken = () => page.locator(".just-news-picture").evaluateAll((images) => images.filter((image) => !image.complete || !image.naturalWidth).length);
	await expect.poll(broken).toBe(0);
	await expect(page.locator(".just-news-picture")).toHaveCount(await choices.count());
	// Clicked again it stands where it is; opened again it is the newest one.
	await show_news();
	await expect(shown.locator("h1")).toHaveText("Version 1.0.0 - Just Paint!");
	for (const size of [{ width: 1366, height: 600 }, { width: 420, height: 700 }]) {
		await close_news();
		await page.setViewportSize(size);
		await show_news();
		await expect.poll(async () => { // (it settles in)
			const { x, y, width, height } = await page.locator(".news-window").boundingBox();
			return x >= 0 && y >= 0 && x + width <= size.width && y + height <= size.height;
		}, `fits ${size.width} x ${size.height}`).toBe(true);
		await expect(page.getByRole("button", { name: "Check for updates" })).toBeInViewport({ ratio: 1 });
		await expect(page.locator(".just-news-versions label").first()).toBeInViewport({ ratio: 1 });
		await expect(shown.locator("h1")).toHaveText("Version 3.2.0 - Point, Click, Save");
	}
	// With the news open, over to the Win98 UI: its window is plain, also the next one.
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	for (let i = 0; i < 2; i++) {
		await expect(page.locator(".just-news-side, .just-news-picture")).toHaveCount(0);
		await expect(shown).toHaveCount(await page.locator(".news-entry").count());
		await expect(page.locator(".news-window .window-title")).toHaveText("Project News");
		if (!i) {
			await close_news();
			await show_news();
		}
	}
});

test("a narrow window collapses toolbar groups into flyouts", async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 600 });
	await openJust(page);
	const tools = page.locator(".just-group-tools");
	await expect(tools.locator(".just-group-collapsed")).toBeVisible();
	await expect(tools.locator(".just-group-body")).toBeHidden();
	// Its chevron is as small as those of the other lists.
	await expect(tools.locator(".just-group-collapsed .just-icon").last()).toHaveCSS("width", "12px");
	await tools.locator(".just-group-collapsed").click();
	await page.locator('.just-group-flyout [aria-label="Eraser"]').click();
	expect(await toolId(page)).toBe("TOOL_ERASER");
	await page.keyboard.press("Escape");
	// The controls go back into their group.
	await expect(tools.locator(".just-group-body")).toHaveCount(1);
});

test("the status bar fits into the window, whatever its width", async ({ page }) => {
	await openJust(page);
	const too_wide = [];
	for (let width = 1200; width >= 380; width -= 8) {
		await page.setViewportSize({ width, height: 700 });
		const over = await page.evaluate(() => new Promise((done) => {
			requestAnimationFrame(() => {
				const app = document.querySelector(".jspaint");
				done(app.scrollWidth - app.clientWidth);
			});
		}));
		if (over > 0) {
			too_wide.push(`${width}: ${over}`);
		}
	}
	expect(too_wide).toEqual([]);
	// (It went over the edge at 700, and the focus scrolled the whole app under the pointer.)
	await page.setViewportSize({ width: 700, height: 700 });
	await page.locator('.just-status-bar [aria-label="Zoom in"]').focus();
	expect(await page.evaluate(() => document.querySelector(".jspaint").scrollLeft)).toBe(0);
});

/** Drops a white PNG of the given size on the page, which opens it. */
async function dropImage(page, width, height) {
	await page.evaluate(async ([width, height]) => {
		const canvas = new OffscreenCanvas(width, height);
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, width, height);
		const blob = await canvas.convertToBlob({ type: "image/png" });
		const dt = new DataTransfer();
		dt.items.add(new File([blob], "dropped.png", { type: "image/png" }));
		document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
	}, [width, height]);
	await page.waitForFunction(([width, height]) => main_canvas.width === width && main_canvas.height === height, [width, height]);
}

test("zoom: range, keys, slider, fit on open (D-037, D-061)", async ({ page }) => {
	await openJust(page);
	const zoom = () => page.evaluate(() => magnification);
	// The default 683x384 picture fits at 100 %.
	expect(await zoom()).toBe(1);

	// Ctrl+wheel stops at 1000 % and at 10 % (the Win98 family: 50-8000 %).
	const area = await page.locator(".canvas-area").boundingBox();
	await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
	await page.keyboard.down("Control");
	for (let i = 0; i < 20; i++) {
		await page.mouse.wheel(0, -100);
	}
	expect(await zoom()).toBe(10);
	for (let i = 0; i < 30; i++) {
		await page.mouse.wheel(0, 100);
	}
	await page.keyboard.up("Control");
	expect(await zoom()).toBe(0.1);
	// The buttons go all the way down too.
	const button = (name) => page.locator(`.just-status-bar [data-tooltip="${name}"]`);
	for (const expected of [0.125, 0.25]) {
		await button("Zoom in").click();
		expect(await zoom()).toBe(expected);
	}
	for (const expected of [0.125, 0.1, 0.1]) {
		await button("Zoom out").click();
		expect(await zoom()).toBe(expected);
	}

	// Ctrl+0 = 100 %, Ctrl+PageUp / PageDown step through the presets, Ctrl+1 fits.
	await page.keyboard.press("Control+0");
	expect(await zoom()).toBe(1);
	await page.keyboard.press("Control+PageUp");
	expect(await zoom()).toBe(1.5);
	await page.keyboard.press("Control+PageDown");
	await page.keyboard.press("Control+PageDown");
	expect(await zoom()).toBe(0.75);
	await page.keyboard.press("Control+1");
	const fitted = await zoom();
	expect(fitted).toBeGreaterThan(1);
	const canvas = await page.locator(".main-canvas").boundingBox();
	expect(canvas.width).toBeLessThanOrEqual(area.width);
	expect(canvas.height).toBeLessThanOrEqual(area.height);

	// The linear slider follows the zoom and sets it; the canvas stays centered.
	const slider = page.locator(".just-zoom-slider");
	await page.keyboard.press("Control+0");
	await expect(slider).toHaveValue("100");
	await slider.fill("50");
	expect(await zoom()).toBe(0.5);
	await expect(page.locator(".just-zoom-input")).toHaveValue("50%");
	const small = await page.locator(".main-canvas").boundingBox();
	expect(Math.abs((small.x - area.x) - (area.x + area.width - small.x - small.width))).toBeLessThan(4);

	// Opening: a small picture shows at 100 %, a big one is fitted.
	await dropImage(page, 100, 100);
	expect(await zoom()).toBe(1);
	await dropImage(page, 4000, 3000);
	expect(await zoom()).toBeLessThan(1);
	const big = await page.locator(".main-canvas").boundingBox();
	expect(big.width).toBeLessThanOrEqual(area.width);
});

test("zoom keeps the point under the cursor (D-037)", async ({ page }) => {
	await openJust(page);
	// WHY 300 %: a picture smaller than the view stays centered (as in
	// Windows 11 Paint), so only a bigger one can keep the point in place.
	await page.locator(".just-zoom-slider").fill("300");
	const area = await page.locator(".canvas-area").boundingBox();
	// A point left of and above the middle of the view.
	const at = { x: area.x + area.width * 0.35, y: area.y + area.height * 0.35 };
	const under = () => page.evaluate(({ x, y }) => {
		const rect = main_canvas.getBoundingClientRect();
		return [(x - rect.left) / rect.width * main_canvas.width, (y - rect.top) / rect.height * main_canvas.height];
	}, at);
	const before = await under();
	await page.mouse.move(at.x, at.y);
	await page.keyboard.down("Control");
	for (let i = 0; i < 4; i++) {
		await page.mouse.wheel(0, -100);
	}
	await page.keyboard.up("Control");
	expect(await page.evaluate(() => magnification)).toBeGreaterThan(5);
	const after = await under();
	// Within a screen pixel or two, in canvas pixels.
	expect(Math.abs(after[0] - before[0])).toBeLessThan(1);
	expect(Math.abs(after[1] - before[1])).toBeLessThan(1);
});

test.describe("on a display with a scale of 115 %", () => {
	test.use({ deviceScaleFactor: 1.15 });
	test("smooth zoom: a wheel notch is animated there too (its delta is no whole number)", async ({ page }) => {
		await openJust(page, "just-light.css", { animation: "on" });
		await page.evaluate(() => {
			window.zoom_frames = [];
			window.deltas = [];
			addEventListener("wheel", (event) => { window.deltas.push(event.deltaY); }, true);
			$(window).on("magnification-changed", () => { window.zoom_frames.push(magnification); });
		});
		const area = await page.locator(".canvas-area").boundingBox();
		await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
		const from = await page.evaluate(() => magnification);
		await page.keyboard.down("Control");
		await page.mouse.wheel(0, -120);
		await page.keyboard.up("Control");
		await page.waitForFunction((from) => magnification === from * 1.5, from);
		const [delta] = await page.evaluate(() => window.deltas);
		expect(Number.isInteger(delta)).toBe(false);
		expect(await page.evaluate(() => window.zoom_frames.length)).toBeGreaterThan(3);
	});
});

test("smooth zoom: one movement per wheel series, Animations setting (D-037)", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await openJust(page, "just-light.css", { animation: null });
	// No choice stored and no reduced motion: on.
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	const toggle = page.locator(".just-settings .just-switch").first();
	await expect(toggle).toBeChecked();
	await expect(page.locator(".just-toggle-card").first()).toContainText("On");
	await page.locator('.just-settings [data-tooltip="Back"]').click();

	// Two wheel notches over a point at 300 % (the slider is instant).
	await page.locator(".just-zoom-slider").fill("300");
	expect(await page.evaluate(() => magnification)).toBe(3);
	// A focused slider takes Ctrl+PageUp / PageDown itself (native range keys).
	await page.locator(".just-zoom-slider").blur();
	const area = await page.locator(".canvas-area").boundingBox();
	const at = { x: area.x + area.width * 0.35, y: area.y + area.height * 0.35 };
	const under = () => page.evaluate(({ x, y }) => {
		const rect = main_canvas.getBoundingClientRect();
		return [(x - rect.left) / rect.width * main_canvas.width, (y - rect.top) / rect.height * main_canvas.height];
	}, at);
	const before = await under();
	await page.evaluate(() => {
		window.zoom_frames = [];
		$(window).on("magnification-changed", () => { window.zoom_frames.push(magnification); });
	});
	await page.mouse.move(at.x, at.y);
	await page.keyboard.down("Control");
	await page.mouse.wheel(0, -100);
	await page.mouse.wheel(0, -100);
	await page.keyboard.up("Control");
	// 3 x 1.5 x 1.5, reached through several frames that only ever grow:
	// the second notch took over the running animation.
	await page.waitForFunction(() => magnification === 6.75);
	const frames = await page.evaluate(() => window.zoom_frames);
	expect(frames.length).toBeGreaterThan(3);
	for (let i = 1; i < frames.length; i++) {
		expect(frames[i]).toBeGreaterThan(frames[i - 1]);
	}
	expect(frames.at(-1)).toBe(6.75);
	const after = await under();
	expect(Math.abs(after[0] - before[0])).toBeLessThan(1);
	expect(Math.abs(after[1] - before[1])).toBeLessThan(1);
	// Keys step from where the animation is heading.
	await page.keyboard.press("Control+PageDown");
	await page.keyboard.press("Control+PageDown");
	await page.waitForFunction(() => magnification === 5);

	// Off: zoom changes at once; the choice is kept.
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await page.locator(".just-toggle-card").first().click();
	await expect(toggle).not.toBeChecked();
	await expect(page.locator(".just-toggle-card").first()).toContainText("Off");
	expect(await page.evaluate(() => localStorage["jspaint just animations"])).toBe("off");
	await page.locator('.just-settings [data-tooltip="Back"]').click();
	await page.keyboard.press("Control+0");
	expect(await page.evaluate(() => magnification)).toBe(1);

	// No choice stored and the system reduces motion: off.
	await page.evaluate(() => { localStorage.removeItem("jspaint just animations"); });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await expect(toggle).not.toBeChecked();
});

/** Gray levels (red channel) of one row of the Just preview. */
const previewRow = (page, at = 0.5) => page.evaluate((at) => {
	const preview = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-canvas-preview"));
	const y = Math.floor(preview.height * at);
	const data = preview.getContext("2d").getImageData(0, y, preview.width, 1).data;
	const row = [];
	for (let i = 0; i < data.length; i += 4) {
		row.push(data[i]);
	}
	return row;
}, at);
/** All pixels of the Just preview, [width, height, r, g, b, a, ...]. */
const previewPixels = (page) => page.evaluate(() => {
	const preview = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-canvas-preview"));
	return [preview.width, preview.height, ...preview.getContext("2d").getImageData(0, 0, preview.width, preview.height).data];
});
/**
 * What the preview should show at 25 % for a picture that fits the view: the
 * exact average of each 4 x 4 block of the (opaque) picture, its last column
 * and row repeated past the edge. WHY not a drawImage() of the browser: it
 * stretches the averaged levels of an odd size (683 px) a little, by up to 15
 * of 255; the preview does not since D-055.
 */
const freshPixels = (page) => page.evaluate(() => {
	const { width, height } = main_canvas;
	const { data } = main_ctx.getImageData(0, 0, width, height);
	const columns = Math.ceil(width / 4);
	const rows = Math.ceil(height / 4);
	const pixels = [columns, rows];
	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			for (let channel = 0; channel < 4; channel++) {
				let sum = 0;
				for (let i = 0; i < 16; i++) {
					const x = Math.min(width - 1, column * 4 + i % 4);
					const y = Math.min(height - 1, row * 4 + (i >> 2));
					sum += data[(y * width + x) * 4 + channel];
				}
				pixels.push(Math.round(sum / 16));
			}
		}
	}
	return pixels;
});
const view = (page) => page.evaluate(() => {
	const area = document.querySelector(".canvas-area");
	return {
		preview: document.querySelectorAll(".just-canvas-preview").length === 1 && area.classList.contains("just-view-preview"),
		opacity: getComputedStyle(main_canvas).opacity,
	};
});

test("below 100 % thin lines stay visible (D-037)", async ({ page }) => {
	await openJust(page);
	// One black column in every four, on white.
	await page.evaluate(() => {
		const ctx = main_canvas.getContext("2d");
		ctx.fillStyle = "white";
		ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
		ctx.fillStyle = "black";
		for (let x = 0; x < main_canvas.width; x += 4) {
			ctx.fillRect(x, 0, 1, main_canvas.height);
		}
	});
	const slider = page.locator(".just-zoom-slider");

	// 100 %: sharp pixels, no preview.
	expect(await view(page)).toEqual({ preview: false, opacity: "1" });
	// Below 100 %: the downscaled preview over the (invisible) canvas.
	await slider.fill("75");
	expect(await view(page)).toEqual({ preview: true, opacity: "0" });
	// At 25 % every column is gray, none lost to white (nearest neighbor
	// would give pure white and pure black columns).
	await slider.fill("25");
	expect(await view(page)).toEqual({ preview: true, opacity: "0" });
	const preview_box = await page.locator(".just-canvas-preview").boundingBox();
	const canvas_box = await page.locator(".main-canvas").boundingBox();
	expect(Math.abs(preview_box.width - canvas_box.width)).toBeLessThan(1);
	expect(Math.abs(preview_box.height - canvas_box.height)).toBeLessThan(1);
	expect(preview_box.x).toBe(canvas_box.x);
	const row = await previewRow(page);
	expect(row.length).toBe(Math.ceil(683 * 0.25));
	const inner = row.slice(1, -1);
	expect(Math.max(...inner)).toBeLessThan(230);
	expect(Math.min(...inner)).toBeGreaterThan(120);

	// The preview follows painting and undo (the exact average of the
	// canvas). WHY poll: it is redrawn in the next animation frame, which a
	// busy machine may not have drawn yet when the stroke ends.
	const preview_matches = async () => maxDifference(await previewPixels(page), await freshPixels(page));
	await expect.poll(preview_matches).toBeLessThanOrEqual(2);
	await dragOnCanvas(page, [0.1, 0.5], [0.9, 0.5]);
	await expect.poll(preview_matches).toBeLessThanOrEqual(2);
	await page.keyboard.press("Control+Z");
	await expect.poll(preview_matches).toBeLessThanOrEqual(2);

	// Back at 100 %: the canvas itself again, and no preview left behind
	// (Q42: an empty one showed as a checkered box).
	await slider.fill("100");
	expect(await view(page)).toEqual({ preview: false, opacity: "1" });
	await slider.fill("40");
	await slider.fill("60");
	await slider.fill("200");
	expect(await page.locator(".just-canvas-preview").count()).toBe(0);
	// Above 100 % too the preview shows the zooms that are not whole numbers
	// (D-037, 2026-12-22), over the visible canvas.
	await slider.fill("150");
	expect(await page.locator(".just-canvas-preview").count()).toBe(1);
	expect(await view(page)).toEqual({ preview: false, opacity: "1" });
});

test("below 100 % strokes look the same while drawn and after (D-037)", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-zoom-slider").fill("25");
	const box = await page.locator(".main-canvas").boundingBox();
	// (The layer exists only for what the preview does not show itself.)
	const helper_layer = page.locator(".helper-layer");
	for (const [tool, y] of [["Pencil", 0.3], ["Rectangle", 0.6]]) {
		if (tool === "Pencil") {
			await page.locator(`.just-group-tools .just-button[aria-label="${tool}"]`).click();
		} else {
			await page.locator(`.just-group-shapes [data-tooltip="${tool}"]`).first().click();
		}
		await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * y);
		await page.mouse.down();
		for (let i = 1; i <= 10; i++) {
			await page.mouse.move(box.x + box.width * (0.1 + 0.08 * i), box.y + box.height * (y + 0.01 * i));
		}
		await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
		// While drawing: the stroke is in the preview, smoothed (the 1 px
		// line keeps a gray trace in every preview column it crosses), and
		// not on the helper layer.
		const drawing = await previewPixels(page);
		await expect(helper_layer).toHaveCount(0);
		await page.mouse.up();
		await expect.poll(async () => maxDifference(await previewPixels(page), await freshPixels(page))).toBeLessThanOrEqual(2);
		// After: the committed picture looks exactly as it did while drawn
		// (up to 42 of 255 apart before D-055).
		expect(maxDifference(drawing, await previewPixels(page))).toBeLessThanOrEqual(3);
		const row = await previewRow(page, y + 0.05);
		expect(Math.min(...row)).toBeLessThan(250);
	}
});

for (const animation of ["off", "on"]) test(`printing shows the picture without the Just chrome, animations ${animation} (Q42)`, async ({ page }) => {
	await openJust(page, "just-light.css", { animation });
	await expect(page.locator("html.just-animations")).toHaveCount(animation === "on" ? 1 : 0);
	await page.locator(".just-zoom-slider").fill("25");
	await expect.poll(() => page.evaluate(() => magnification)).toBe(0.25);
	await page.emulateMedia({ media: "print" });
	expect(await page.evaluate(() => [...document.querySelectorAll(".jspaint-just")].filter((element) => element.getClientRects().length > 0).length)).toBe(0);
	await expect(page.locator(".main-canvas")).toBeVisible();
	expect(await page.evaluate(() => getComputedStyle(main_canvas).opacity)).toBe("1");
	await expect(page.locator(".just-canvas-preview")).toBeHidden();
});

// Q56-Q60 note: as in Windows 11 Paint, the sliders lie over the canvas area:
// showing or hiding them (with the tool) moves neither the picture nor its
// scroll, the picture shows behind them, and only the cards take clicks.
test("the sliders lie over the canvas area (Q56-Q60 note)", async ({ page }) => {
	await page.setViewportSize({ width: 1000, height: 700 });
	await openJust(page);
	await page.evaluate(async () => {
		const { resize_canvas_without_saving_dimensions, set_magnification } = await import("/src/functions.js");
		resize_canvas_without_saving_dimensions(3000, 2000);
		set_magnification(1);
	});
	const area = page.locator(".canvas-area");
	await area.evaluate((element) => { element.scrollLeft = 300; element.scrollTop = 300; });
	const where = () => page.evaluate(() => {
		const area = document.querySelector(".canvas-area");
		const box = document.querySelector(".main-canvas").getBoundingClientRect();
		return { x: box.x, y: box.y, left: area.scrollLeft, top: area.scrollTop, width: area.clientWidth };
	});
	const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	const side = page.locator(".just-side");
	await expect(side).toBeVisible();
	await frames();
	const shown = await where();
	await toolButton(page, "Color picker").click();
	await expect(side).toBeHidden();
	await frames();
	expect(await where()).toEqual(shown);
	await toolButton(page, "Pencil").click();
	await expect(side).toBeVisible();
	await frames();
	expect(await where()).toEqual(shown);
	// The picture reaches the left edge of the area, under the cards.
	const area_box = await area.boundingBox();
	const card = await side.locator(".just-slider-card").first().boundingBox();
	expect(shown.x).toBeLessThan(area_box.x);
	expect(card.x).toBeGreaterThan(area_box.x);
	// Between and around the cards, the pencil draws.
	const gap_x = card.x + card.width + 5;
	const above_y = card.y - 6;
	for (const [x, y] of [[gap_x, card.y + 100], [card.x + 10, above_y]]) {
		const before = await canvasHash(page);
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + 3, y + 3, { steps: 3 });
		await page.mouse.up();
		expect(await canvasHash(page)).not.toBe(before);
	}
	// On a card, the slider takes the click; nothing is drawn.
	const before = await canvasHash(page);
	await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
	expect(await canvasHash(page)).toBe(before);
});

test("Fill tolerance: a card of its own, Windows 11's cut-offs (D-037)", async ({ page }) => {
	await openJust(page);
	const side = page.locator(".just-side");
	const tolerance = page.locator('.just-slider[aria-label="Tolerance"]');
	await expect(tolerance).toBeHidden();
	await toolButton(page, "Fill").click();
	// Only the Tolerance card, at 0 %.
	await expect(side.locator(".just-slider-card:visible")).toHaveCount(1);
	await expect(tolerance).toBeVisible();
	await expect(tolerance).toHaveValue("0");
	await expect(tolerance).toHaveAttribute("data-tooltip", "Tolerance: 0%");
	// The VM's test picture (captures/reference/just/fill-tolerance-test.png):
	// on black, a gray ramp and a one-channel (green) ramp from white, 32
	// cells of 40 px, 8 levels apart. Red cells after a fill in the first
	// cell, measured in Windows 11 Paint (captures/reference/fill-*.png).
	// Mirrored (white at the right): the cards lie over the left edge.
	await page.evaluate(async () => {
		const { resize_canvas_without_saving_dimensions } = await import("/src/functions.js");
		resize_canvas_without_saving_dimensions(1280, 220);
		selected_colors.foreground = "#ff0000";
	});
	const draw_ramps = () => page.evaluate(() => {
		const ctx = main_canvas.getContext("2d");
		ctx.fillStyle = "#000";
		ctx.fillRect(0, 0, 1280, 220);
		for (let i = 0; i < 32; i++) {
			const v = 255 - 8 * i;
			ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
			ctx.fillRect(1240 - 40 * i, 20, 40, 80);
			ctx.fillStyle = `rgb(255, ${v}, 255)`;
			ctx.fillRect(1240 - 40 * i, 120, 40, 80);
		}
	});
	const red_cells = (y) => page.evaluate((y) => {
		const data = main_canvas.getContext("2d").getImageData(0, y, 1280, 1).data;
		let count = 0;
		for (let i = 0; i < 32; i++) {
			const at = (1260 - 40 * i) * 4;
			// (Brave farbles canvas reads by a step.)
			count += data[at] >= 253 && data[at + 1] <= 2 && data[at + 2] <= 2 ? 1 : 0;
		}
		return count;
	}, y);
	const click_pixel = async (x, y) => {
		const box = await page.locator(".main-canvas").boundingBox();
		await page.mouse.click(box.x + (x + 0.5) * box.width / 1280, box.y + (y + 0.5) * box.height / 220);
	};
	const measured = [[0, 1, 1], [10, 4, 7], [25, 10, 16], [40, 15, 26], [50, 19, 32], [75, 28, 32], [100, 32, 32]];
	for (const [percent, gray, green] of measured) {
		await tolerance.evaluate((input, value) => {
			input.value = String(value);
			input.dispatchEvent(new Event("input", { bubbles: true }));
			input.dispatchEvent(new Event("change", { bubbles: true }));
		}, percent);
		await draw_ramps();
		await click_pixel(1260, 60);
		if (percent < 100) {
			await click_pixel(1260, 160);
		}
		expect([percent, await red_cells(60), await red_cells(160)]).toEqual([percent, gray, green]);
	}
	// 100 %: the black frame too, as in Windows 11 Paint.
	const corner = await page.evaluate(() => [...main_canvas.getContext("2d").getImageData(5, 5, 1, 1).data]);
	expect(corner[0] >= 253 && corner[1] <= 2 && corner[2] <= 2).toBe(true);
	// The Win98 family fills as upstream, whatever the slider says.
	await page.evaluate(async () => {
		const { set_theme } = await import("/src/theme.js");
		set_theme("classic.css");
	});
	await expect(page.locator(".just-toolbar")).toBeHidden();
	await draw_ramps();
	await page.evaluate(() => {
		const tool = selected_tool;
		tool.pointerdown(main_canvas.getContext("2d"), 1260, 60);
	});
	expect(await red_cells(60)).toBe(1);
});

test("canvas cursors in the style of Windows 11 (D-037)", async ({ page }) => {
	await openJust(page);
	const cursor = () => page.locator(".main-canvas").evaluate((canvas) => getComputedStyle(canvas).cursor);
	for (const [name, expected] of [["Pencil", /cursors\/pencil\.png.*pencil@2x\.png.* 4 20, crosshair$/],
		["Fill", /fill\.png.* 6 19, crosshair$/], ["Color picker", /pick-color\.png.* 4 20, crosshair$/],
		["Magnifier", /magnifier\.png.* 11 11, zoom-in$/], ["Eraser", /dotted\.png.* 9 9, crosshair$/], ["Text", /^text$/]]) {
		await toolButton(page, name).click();
		expect([name, await cursor()]).toEqual([name, expect.stringMatching(expected)]);
		// (The image loads: a missing file would fall back silently.)
	}
	await page.locator(".just-group-shapes .just-shape").first().click();
	expect(await cursor()).toMatch(/precise\.png.* 11 11, crosshair$/);
	for (const file of ["pencil", "fill", "pick-color", "magnifier", "precise", "dotted"]) {
		for (const suffix of ["", "@2x"]) {
			expect((await page.request.get(`/images/just/cursors/${file}${suffix}.png`)).ok()).toBe(true);
		}
	}
	// The Win98 family keeps upstream's cursors.
	await page.evaluate(() => import("/src/theme.js").then((m) => m.set_theme("classic.css")));
	await expect(page.locator(".just-toolbar")).toBeHidden();
	expect(await cursor()).toMatch(/images\/cursors\/precise\.png/);
});

test("Image Properties and Resize and Skew, Windows 11 style (D-037 D8)", async ({ page }) => {
	await openJust(page);
	const dialog = page.locator("dialog.just-dialog[open]");
	const size = () => page.evaluate(() => [main_canvas.width, main_canvas.height]);
	const [width, height] = await size();
	// Ctrl+E: Image Properties, not upstream's Attributes; a new picture.
	await page.keyboard.press("Control+e");
	await expect(dialog).toHaveCount(1);
	await expect(dialog.locator(".just-dialog-title")).toHaveText("Image Properties");
	await expect(page.locator(".window:visible", { hasText: "Attributes" })).toHaveCount(0);
	await expect(dialog.locator(".just-dialog-row")).toHaveText(["Last Saved:Not Available", "Size on disk:Not Available", "Resolution:96 DPI"]);
	await expect(dialog.getByText("Black and white")).toHaveCount(0);
	await expect(dialog.getByLabel("Width:")).toHaveValue(String(width));
	// The app's keys stay out of the window ("e" is the Eraser).
	await dialog.getByRole("button", { name: "Default" }).focus();
	await page.keyboard.press("e");
	expect(await toolId(page)).toBe("TOOL_PENCIL");
	// Inches at 96 DPI. OK with nothing typed keeps the size, though the
	// fields show it rounded (review).
	await dialog.getByLabel("Inches").check();
	await dialog.getByRole("button", { name: "OK" }).click();
	expect(await size()).toEqual([width, height]);
	// 2 x 1 inches = 192 x 96 px.
	await page.keyboard.press("Control+e");
	await expect(dialog.getByLabel("Inches")).toBeChecked();
	await expect(dialog.getByLabel("Width:")).toHaveValue(String(Math.round(width / 96 * 100) / 100));
	await dialog.getByLabel("Width:").fill("2");
	await dialog.getByLabel("Height:").fill("1");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toHaveCount(0);
	expect(await size()).toEqual([192, 96]);
	await page.keyboard.press("Control+z");
	expect(await size()).toEqual([width, height]);
	// A wrong size: the window stays; Escape closes it, nothing changes.
	await page.keyboard.press("Control+e");
	await dialog.getByLabel("Width:").fill("0");
	await page.keyboard.press("Enter");
	await expect(dialog).toHaveCount(1);
	// Default sets a good value: OK works again (review).
	await dialog.getByRole("button", { name: "Default" }).click();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toHaveCount(0);
	expect(await size()).toEqual(await page.evaluate(() => [default_canvas_width, default_canvas_height]));
	await page.keyboard.press("Control+e");
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	expect(await size()).toEqual([width, height]);
	// Transparent, upstream's addition kept (owner).
	await page.keyboard.press("Control+e");
	await dialog.getByLabel("Pixels").check();
	await dialog.getByLabel("Transparent").check();
	await dialog.getByRole("button", { name: "OK" }).click();
	expect(await page.evaluate(() => transparency)).toBe(true);
	// An opened file: its time and size.
	const bytes = await page.evaluate(async () => {
		const { open_from_file } = await import("/src/functions.js");
		const blob = await new Promise((resolve) => main_canvas.toBlob(resolve));
		const file = new File([blob], "test.png", { type: "image/png", lastModified: new Date(2026, 11, 12, 18, 21).getTime() });
		// eslint-disable-next-line no-undef
		saved = true; // (no "Save changes?" first)
		open_from_file(file);
		return file.size;
	});
	await expect(page).toHaveTitle(/test\.png/);
	await page.keyboard.press("Control+e");
	await expect(dialog.locator(".just-dialog-row").first()).toContainText("2026");
	await expect(dialog.locator(".just-dialog-row").nth(1)).toHaveText(`Size on disk:${bytes < 1024 ? `${bytes} bytes` : `${Math.round(bytes / 102.4) / 10}KB`}`);
	await dialog.getByRole("button", { name: "Cancel" }).click();

	// Resize and Skew from the toolbar: 50 %, the lock keeps the ratio.
	const [w, h] = await size();
	await page.locator('.just-button[aria-label="Resize and skew"]').click();
	await expect(dialog.locator(".just-dialog-title")).toHaveText("Resize and Skew");
	await expect(dialog.getByRole("button", { name: "Maintain aspect ratio" })).toHaveAttribute("aria-pressed", "true");
	// A wrong value, then the lock sets it from the other field: OK works
	// again (review).
	await dialog.getByLabel("Horizontal").first().fill("x");
	await expect(dialog.getByRole("button", { name: "OK" })).toBeDisabled();
	await dialog.getByLabel("Vertical").first().fill("50");
	await expect(dialog.getByLabel("Horizontal").first()).toHaveValue("50");
	// Pixels: the same size in pixels.
	await dialog.getByLabel("Pixels").check();
	await expect(dialog.getByLabel("Horizontal").first()).toHaveValue(String(Math.round(w / 2 * 100) / 100));
	await dialog.getByRole("button", { name: "OK" }).click();
	// (Upstream's engine rounds 341.5 either way.)
	const [half_w, half_h] = await size();
	expect(Math.abs(half_w - w / 2)).toBeLessThanOrEqual(0.5);
	expect(Math.abs(half_h - h / 2)).toBeLessThanOrEqual(0.5);
	await page.keyboard.press("Control+z");
	// Unlocked, a horizontal skew widens the picture.
	await page.locator('.just-button[aria-label="Resize and skew"]').click();
	await dialog.getByRole("button", { name: "Maintain aspect ratio" }).click();
	await dialog.getByLabel("Horizontal").first().fill("200");
	await expect(dialog.getByLabel("Vertical").first()).toHaveValue("100");
	await dialog.getByLabel("Horizontal").nth(1).fill("10");
	await dialog.getByRole("button", { name: "OK" }).click();
	const [skewed_w, skewed_h] = await size();
	expect(skewed_w).toBeGreaterThan(2 * w);
	expect(skewed_h).toBe(h);
	await page.keyboard.press("Control+z");

	// The Win98 family keeps upstream's windows.
	await page.evaluate(() => import("/src/theme.js").then((m) => m.set_theme("classic.css")));
	await expect(page.locator(".just-toolbar")).toBeHidden();
	await page.keyboard.press("Control+e");
	await expect(page.locator(".window:visible .window-title")).toHaveText("Attributes");
	await expect(dialog).toHaveCount(0);
});

test("a value that cannot be used: a red frame, and OK waits (D-060)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	const dialog = page.locator("dialog.just-dialog[open]");
	const ok = dialog.getByRole("button", { name: "OK" });
	/** The labels of the fields with a red frame that is seen. */
	const wrong = () => dialog.evaluate((element) => [...element.querySelectorAll(".just-input-frame")]
		.filter((frame) => getComputedStyle(frame, "::after").opacity === "1").map((frame) => frame.parentElement.textContent));
	/** @param {string[]} labels */
	const expectWrong = async (...labels) => {
		await expect.poll(wrong).toEqual(labels);
		await expect(ok).toBeEnabled({ enabled: labels.length === 0 });
		// The blue is a layer that fades.
		await expect.poll(() => ok.evaluate((button) => getComputedStyle(button, "::before").opacity)).toBe(labels.length ? "0" : "1");
	};
	const size = () => page.evaluate(() => [main_canvas.width, main_canvas.height]);
	const before = await size();

	await page.keyboard.press("Control+e");
	const width = dialog.getByLabel("Width:");
	const height = dialog.getByLabel("Height:");
	await page.mouse.move(5, 5); // (hover makes OK a little lighter)
	await expectWrong();
	// While typing, not after OK; Enter does nothing.
	for (const value of ["0", "", "-5", "12a", "0.2"]) {
		await height.fill(value);
		await expectWrong("Height:");
		await page.keyboard.press("Enter");
		await expect(dialog).toHaveCount(1);
	}
	await width.fill("0");
	await expectWrong("Width:", "Height:");
	await dialog.getByRole("button", { name: "Default" }).click();
	await page.mouse.move(5, 5);
	await expectWrong();
	// More than a canvas can hold: it would stay empty, the picture lost.
	await width.fill("70000");
	await expectWrong("Width:");
	await width.fill("20000");
	await expectWrong();
	await height.fill("20000");
	await expectWrong("Width:", "Height:");
	// The units count.
	await width.fill("0.01");
	await height.fill("5");
	await expectWrong("Width:");
	await dialog.getByLabel("Inches").check();
	await width.fill("0.01"); // 0.96 px
	await page.mouse.move(5, 5);
	await expectWrong();
	await dialog.getByLabel("Pixels").check();
	// The button that empties a field: only in the one with the focus, not when empty.
	const clear = dialog.locator(".just-clear:visible");
	await expect(clear).toHaveCount(0);
	await width.click();
	await expect(clear).toHaveCount(1);
	await clear.click();
	await expect(width).toHaveValue("");
	await expect(width).toBeFocused();
	await expect(clear).toHaveCount(0);
	await expectWrong("Width:");
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	expect(await size()).toEqual(before);

	await page.keyboard.press("Control+w");
	const horizontal = dialog.getByLabel("Horizontal");
	const vertical = dialog.getByLabel("Vertical");
	await horizontal.first().fill("0"); // (the lock: both)
	await expectWrong("Horizontal", "Vertical");
	await horizontal.first().fill("100");
	await expectWrong();
	await vertical.nth(1).fill("");
	await expectWrong("Vertical");
	await vertical.nth(1).fill("89.95°"); // over 700 000 px high
	await expectWrong("Vertical");
	await vertical.nth(1).fill("10°");
	await expectWrong();
	await horizontal.first().fill("100000");
	await expectWrong("Horizontal", "Vertical");
	await horizontal.first().fill("50");
	await ok.click();
	await expect(dialog).toHaveCount(0);
	expect((await size())[0]).toBeLessThan(before[0]);
});

test("size slider: 1-248 px, non-linear, keys, size shown on the canvas (D-037)", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-group-brushes .just-button").first().click();
	expect(await toolId(page)).toBe("TOOL_BRUSH");
	const slider = page.locator(".just-side .just-slider").first();
	const preview = page.locator(".just-size-preview");
	const size = () => page.evaluate(() => brush_size);
	await slider.fill("0");
	expect(await size()).toBe(1);
	await slider.fill("1000");
	expect(await size()).toBe(248);
	// Windows 11 Paint: 80 px a little above the middle.
	await slider.fill("566");
	expect(await size()).toBe(80);
	expect(await slider.getAttribute("aria-valuetext")).toBe("80px");
	// The size shows on the canvas, at the zoom, then goes away.
	await expect(preview).toBeVisible();
	const box = await preview.boundingBox();
	expect(box.width).toBeCloseTo(82, 0);
	const area = await page.locator(".canvas-area").boundingBox();
	expect(box.x + box.width / 2).toBeCloseTo(area.x + area.width / 2, 0);
	await expect(preview).toBeHidden({ timeout: 2000 });
	// Keys: a pixel per arrow, ten per page, the ends.
	await slider.focus();
	await page.keyboard.press("ArrowUp");
	expect(await size()).toBe(81);
	await page.keyboard.press("PageDown");
	expect(await size()).toBe(71);
	await page.keyboard.press("Home");
	expect(await size()).toBe(1);
	await page.keyboard.press("ArrowUp");
	expect(await size()).toBe(2);
	await page.keyboard.press("End");
	expect(await size()).toBe(248);
	expect(await slider.inputValue()).toBe("1000");
	// Over the slider's end ("+" goes to 500 px): keys never go the wrong way.
	await page.evaluate(() => {
		brush_size = 300;
	});
	await page.keyboard.press("ArrowUp");
	expect(await size()).toBe(300);
	await page.keyboard.press("PageDown");
	expect(await size()).toBe(290);
	await page.keyboard.press("End");
	expect(await size()).toBe(290);
	// The pencil over upstream's 50 px cap for "+": in Just, "+" goes on to
	// upstream's 500 px for every tool (owner after Q56-Q60).
	await toolButton(page, "Pencil").click();
	await slider.fill("800");
	const pencil = await page.evaluate(() => pencil_size);
	expect(pencil).toBeGreaterThan(50);
	await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
	await page.keyboard.press("+");
	expect(await page.evaluate(() => pencil_size)).toBe(pencil + 1);
	await page.keyboard.press("-");
	await page.keyboard.press("-");
	expect(await page.evaluate(() => pencil_size)).toBe(pencil - 1);
	await page.evaluate(() => { pencil_size = 248; });
	await page.keyboard.press("+");
	expect(await page.evaluate(() => pencil_size)).toBe(249);
	await page.evaluate(() => { pencil_size = 500; });
	await page.keyboard.press("+");
	expect(await page.evaluate(() => pencil_size)).toBe(500);
	// Dragging: shown while the pointer is down.
	const track = await slider.boundingBox();
	await page.mouse.move(track.x + track.width / 2, track.y + track.height * 0.9);
	await page.mouse.down();
	await page.mouse.move(track.x + track.width / 2, track.y + track.height * 0.5, { steps: 4 });
	await page.waitForTimeout(1000);
	await expect(preview).toBeVisible();
	await page.mouse.up();
	await expect(preview).toBeHidden();
	// The eraser shows a square in white, the color of the canvas (D-065).
	await toolButton(page, "Eraser").click();
	await slider.fill(sizePosition(40));
	expect(await page.evaluate(() => eraser_size)).toBe(40);
	await expect(preview).toBeVisible();
	const [width, pixel] = await page.evaluate(() => {
		const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-size-preview"));
		return [canvas.width, [...canvas.getContext("2d").getImageData(20, 20, 1, 1).data]];
	});
	expect(width).toBe(40);
	// (Brave's fingerprinting protection changes read pixels by a little.)
	for (const channel of pixel) expect(channel).toBeGreaterThan(250);
});

test("big brushes paint the same as upstream, by rows (D-037, Q49)", async ({ page }) => {
	await openApp(page); // (Just's have soft edges: just-brush.spec.js)
	// The tool's mask after one segment, against upstream's way of painting
	// it (the brush's outline at every point of the line, its stamp at the
	// ends): every shape, odd and even sizes, every direction and slope.
	const differences = await page.evaluate(async () => {
		const im = await import("/src/image-manipulation.js");
		const brush_tool = get_tool_by_id("TOOL_BRUSH");
		const saved = [pointer, pointer_previous];
		const results = [];
		const segments = [[150, 120, 410, 260], [410, 260, 150, 120], [200, 100, 215, 300], [215, 300, 200, 100], [400, 200, 100, 210], [250, 60, 250, 280], [120, 300, 380, 40], [300, 150, 303, 151], [200, 200, 200, 200]];
		for (const [shape, size] of [["circle", 248], ["circle", 151], ["circle", 7], ["circle", 2], ["circle", 3], ["circle", 4], ["square", 30], ["square", 5], ["diagonal", 60], ["diagonal", 5], ["reverse_diagonal", 13], ["reverse_diagonal", 2], ["circle", 1], ["square", 1], ["diagonal", 1], ["reverse_diagonal", 1]]) {
			for (const [x1, y1, x2, y2] of segments) {
				brush_shape = shape;
				brush_size = size;
				pointer_previous = { x: x1, y: y1 };
				pointer = { x: x2, y: y2 };
				brush_tool.pointerdown();
				brush_tool.paint();
				const expected = document.createElement("canvas");
				expected.width = main_canvas.width;
				expected.height = main_canvas.height;
				const ctx = expected.getContext("2d");
			// Upstream's outline points of the brush.
				const brush = document.createElement("canvas");
				brush.width = brush.height = im.get_brush_canvas_size(size, shape);
				im.render_brush(brush.getContext("2d"), shape, size);
				const pixels = brush.getContext("2d").getImageData(0, 0, brush.width, brush.height);
				const at = (x, y) => x >= 0 && y >= 0 && x < brush.width && y < brush.height && pixels.data[(y * brush.width + x) * 4 + 3] > 127;
				const offset = -Math.ceil(brush.width / 2);
				const points = [];
				for (let x = 0; x < brush.width; x++) {
					for (let y = 0; y < brush.height; y++) {
						if (at(x, y) && (!at(x, y - 1) || !at(x, y + 1) || !at(x - 1, y) || !at(x + 1, y))) {
							points.push({ x: x + offset, y: y + offset });
						}
					}
				}
				const iterate = size > 1 ? im.bresenham_dense_line : im.bresenham_line;
				iterate(x1, y1, x2, y2, (x, y) => {
					for (const point of points) ctx.fillRect(x + point.x, y + point.y, 1, 1);
				});
				im.stamp_brush_canvas(ctx, x1, y1, shape, size);
				im.stamp_brush_canvas(ctx, x2, y2, shape, size);
				const a = brush_tool.mask_canvas.ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data;
				const b = ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data;
				brush_tool.cancel();
				let different = 0;
			// (Brave "farbles" reads by a step or two.)
				for (let i = 3; i < a.length; i += 4) {
					if ((a[i] > 127) !== (b[i] > 127)) different++;
				}
				if (different) results.push(`${shape} ${size} ${[x1, y1, x2, y2]}: ${different}`);
			}
		}
		[pointer, pointer_previous] = saved;
		return results;
	});
	expect(differences).toEqual([]);
});


test("Windows 11 keys: tool letters, Ctrl+numpad plus/minus, F11, F12, menu labels (D-037 D5)", async ({ page }) => {
	await openJust(page);
	// Whether the app kept the key from the browser (e.g. its page zoom).
	await page.evaluate(() => {
		window.addEventListener("keydown", (event) => { window.last_key_prevented = event.defaultPrevented; });
	});
	const prevented = () => page.evaluate(() => window.last_key_prevented);
	await expect(toolButton(page, "Pencil")).toHaveAttribute("data-tooltip", "Pencil (P)");
	await expect(toolButton(page, "Fill")).toHaveAttribute("data-tooltip", "Fill (B)");
	await expect(toolButton(page, "Text")).toHaveAttribute("aria-keyshortcuts", "T");
	for (const [key, id] of [["b", "TOOL_FILL"], ["e", "TOOL_ERASER"], ["t", "TOOL_TEXT"], ["p", "TOOL_PENCIL"]]) {
		await page.keyboard.press(key);
		expect(await toolId(page)).toBe(id);
	}

	// Ctrl with "+" / "-" of the numpad (D-097): brushes +-1 px, shapes through 1, 3, 5, 8 px.
	await page.locator(".just-group-brushes .just-split-main").click();
	await page.evaluate(() => { brush_size = 20; });
	await page.keyboard.press("Control+NumpadAdd");
	expect(await prevented()).toBe(true);
	expect(await page.evaluate(() => brush_size)).toBe(21);
	await expect(page.locator(".just-size-preview")).toBeVisible();
	await page.keyboard.press("Control+NumpadSubtract");
	await page.keyboard.press("Control+NumpadSubtract");
	expect(await page.evaluate(() => brush_size)).toBe(19);
	await page.keyboard.press("Control+NumpadSubtract");
	expect(await page.evaluate(() => brush_size)).toBe(18);
	await page.locator('.just-group-shapes [data-tooltip="Rectangle"]').first().click();
	await page.evaluate(() => { stroke_size = 1; });
	const strokes = [];
	for (let i = 0; i < 4; i++) {
		await page.keyboard.press("Control+NumpadAdd");
		strokes.push(await page.evaluate(() => stroke_size));
	}
	await page.keyboard.press("Control+NumpadSubtract");
	strokes.push(await page.evaluate(() => stroke_size));
	// (D-037 g) past 8 px, 1 px at a time up to 248, the Size slider's end.
	expect(strokes).toEqual([3, 5, 8, 9, 8]);
	await page.evaluate(() => { stroke_size = 246; });
	for (let i = 0; i < 3; i++) {
		await page.keyboard.press("Control+NumpadAdd");
	}
	expect(await page.evaluate(() => stroke_size)).toBe(248);
	await expect(page.locator(".just-side .just-slider").first()).toHaveValue("1000");
	await page.keyboard.press("+"); // upstream's key: on to upstream's 500 px
	expect(await page.evaluate(() => stroke_size)).toBe(249);
	await page.keyboard.press("Control+NumpadAdd"); // never the wrong way
	expect(await page.evaluate(() => stroke_size)).toBe(249);
	await page.keyboard.press("Control+NumpadSubtract");
	await page.keyboard.press("Control+NumpadSubtract");
	expect(await page.evaluate(() => stroke_size)).toBe(247);
	// The Size list stays as it is: a size off it checks nothing.
	await page.locator('.just-group-shapes [data-tooltip="Size"]').click();
	await expect(page.locator(".just-flyout:visible [role=menuitemradio]")).toHaveText(["1px", "3px", "5px", "8px"]);
	await expect(page.locator(".just-flyout:visible [role=menuitemradio][aria-checked=true]")).toHaveCount(0);
	await page.keyboard.press("Escape");
	await page.evaluate(() => { stroke_size = 12; });
	for (let i = 0; i < 4; i++) {
		await page.keyboard.press("Control+NumpadSubtract");
	}
	expect(await page.evaluate(() => stroke_size)).toBe(8);
	await page.keyboard.press("Control+NumpadSubtract");
	expect(await page.evaluate(() => stroke_size)).toBe(5);
	// The Size slider sets a shape's thickness (D-037 amendment after Q52).
	await page.locator(".just-side .just-slider").first().fill("500");
	expect(await page.evaluate(() => stroke_size)).toBe(63);
	await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
	// Other tools: nothing changes, but the browser does not zoom the page.
	await page.keyboard.press("b");
	await page.keyboard.press("Control+NumpadSubtract");
	expect(await prevented()).toBe(true);

	// With a selection, as upstream: it halves (and doubles).
	await page.keyboard.press("Control+a");
	const width = () => page.evaluate(() => selection.width);
	const full = await width();
	await page.keyboard.press("Control+NumpadSubtract");
	expect(Math.abs(await width() - full / 2)).toBeLessThanOrEqual(1);
	await page.keyboard.press("Escape");

	// Ctrl+I (upstream: Invert colors) does nothing; Ctrl+R (upstream:
	// Flip/Rotate) shows the rulers (D7).
	const before = await canvasHash(page);
	await page.keyboard.press("Control+i");
	await page.keyboard.press("Control+r");
	expect(await canvasHash(page)).toBe(before);
	await expect(page.locator(".window:visible")).toHaveCount(0);
	await expect(page.locator(".just-ruler-top")).toBeVisible();
	await page.keyboard.press("Control+r");
	await expect(page.locator(".just-ruler-top")).toBeHidden();

	// F11: the picture only; any key (F11 too) leaves it.
	await page.keyboard.press("F11");
	await expect(page.locator(".bitmap-view")).toBeVisible();
	// It shows a copy of the picture at once (no PNG round trip, Q47).
	expect(await page.evaluate(() => {
		const copy = document.querySelector(".bitmap-view canvas");
		const pixels = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.join();
		return copy.width === main_canvas.width && copy.height === main_canvas.height && pixels(copy) === pixels(main_canvas);
	})).toBe(true);
	// (A key during the browser's change to full screen can get lost.)
	await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null), "full screen is on").toBe(true);
	await page.keyboard.press("F11");
	await expect(page.locator(".bitmap-view")).toHaveCount(0);

	// F12: Save as.
	await page.keyboard.press("F12");
	await expect(page.locator(".window:visible .window-title")).toHaveText("Save As");
	await page.keyboard.press("Escape");

	// Menu labels (a browser tab: Ctrl+N and Ctrl+PageUp are the browser's).
	const label = (name) => page.locator(`.menu-item[aria-label="${name}"] .menu-item-shortcut`).first();
	await expect(label("New")).toHaveText("Ctrl+Alt+N");
	await expect(label("Full screen")).toHaveText("F11");
	// View > Zoom as Windows 11 Paint (owner, 2026-12-17): first, with the
	// magnifier icon; 100%, Zoom in, Zoom out, Fit to window.
	await expect(label("Zoom in")).toHaveText("");
	await expect(label("100%")).toHaveText("Ctrl+0");
	const zoom_item = page.locator('.menu-item[aria-label="Zoom"]');
	await expect(zoom_item).toHaveCount(1);
	await expect(zoom_item.locator(".just-icon use")).toHaveAttribute("href", /#magnifier$/);
	const items_of = async (owner) => page.locator(`#${await owner.getAttribute("aria-controls")} .menu-item`).evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
	expect(await items_of(zoom_item)).toEqual(["100%", "Zoom in", "Zoom out", "Fit to window"]);
	expect((await items_of(page.locator(".just-menu-row .menu-button", { hasText: "View" }).first()))[0]).toBe("Zoom");
});

// D-037 plan c (Q46): a stroke's preview looks like its result, in both UI
// families and below 100 % (the Just preview): a translucent color and the
// eraser on a transparent picture replace pixels, which upstream previewed
// as a moving rainbow. The screen during the stroke (pointer held) against
// the screen after it, around the middle of the stroke.
for (const [family, zoom, tool] of [
	["win98", "100 %", "brush"], ["just", "100 %", "brush"], ["just", "below 100 %", "brush"],
	["just", "100 %", "eraser"], ["win98", "100 %", "airbrush"], ["just", "below 100 %", "eraser"],
]) {
	test(`a stroke's preview is its result: ${tool}, ${family}, ${zoom} (D-037 c)`, async ({ page }) => {
		if (zoom !== "100 %") {
			await page.addInitScript(() => {
				localStorage.setItem("width", "3000");
				localStorage.setItem("height", "2000");
			});
		}
		if (family === "just") {
			await openJust(page);
		} else {
			await page.goto("/");
			await page.waitForFunction(() => document.readyState === "complete" && typeof selected_tool !== "undefined");
		}
		expect(await page.evaluate(() => magnification) < 1).toBe(zoom !== "100 %");
		await page.evaluate(async ([tool]) => {
			const { select_tool } = await import("/src/functions.js");

			// Black on the left half, transparent on the right (with the eraser:
			// a transparent picture, which it erases to transparency).
			if (tool === "eraser") {
				transparency = true;
			}
			main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
			main_ctx.fillStyle = "black";
			main_ctx.fillRect(0, 0, main_canvas.width / 2, main_canvas.height);
			selected_colors.foreground = "rgba(255, 0, 0, 0.5)";
			brush_size = eraser_size = airbrush_size = 40;
			select_tool(get_tool_by_id({ brush: "TOOL_BRUSH", eraser: "TOOL_ERASER", airbrush: "TOOL_AIRBRUSH" }[tool]));
			$(window).triggerHandler("session-update");

		}, [tool]);
		const box = await page.locator(".main-canvas").boundingBox();
		// Across the black and the transparent half, vertically.
		const from = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.2 };
		const to = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.8 };
		const clip = { x: from.x - 40, y: box.y + box.height * 0.5 - 30, width: 80, height: 40 };
		const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		// (The airbrush sprays while held: hold it still at the end.)
		await page.mouse.move(to.x, to.y, { steps: tool === "airbrush" ? 40 : 10 });
		await frames();
		const during = await page.screenshot({ clip });
		await page.mouse.up();
		await frames();
		const after = await page.screenshot({ clip });
		// Compared in the page (no PNG decoder here).
		const differences = await page.evaluate(async ([a, b]) => {
			const read = async (base64) => {
				const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
				const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
				const ctx = canvas.getContext("2d");
				ctx.drawImage(bitmap, 0, 0);
				return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
			};
			const [da, db] = [await read(a), await read(b)];
			const result = [];
			for (let i = 0; i < da.length; i += 4) {
				result.push(Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])));
			}
			return result.sort((x, y) => x - y);
		}, [during.toString("base64"), after.toString("base64")]);
		const at = (q) => differences[Math.floor((differences.length - 1) * q)];
		// (Below 100 % the checkerboard's cell edges are smoothed a little
		// differently: some pixels differ slightly. Measured: p95 4-8, the
		// rainbow 63-238.)
		expect(at(0.5)).toBeLessThanOrEqual(1);
		expect(at(0.95)).toBeLessThanOrEqual(zoom === "100 %" ? 2 : 16);
	});
}

// Brave adds noise to what a page reads from a canvas: read and written back, it is in the
// picture (D-035).
test("a new size in Image Properties reads no pixels (D-066)", async ({ page }) => {
	await openJust(page);
	const result = await page.evaluate(async () => {
		const { resize_canvas_and_save_dimensions } = await import("/src/functions.js");
		main_ctx.fillStyle = "rgb(255, 0, 0)";
		main_ctx.fillRect(10, 20, 30, 40);
		const { getImageData } = CanvasRenderingContext2D.prototype;
		let reads = 0;
		CanvasRenderingContext2D.prototype.getImageData = function (...args) {
			reads += 1;
			return getImageData.apply(this, args);
		};
		resize_canvas_and_save_dimensions(900, 700);
		resize_canvas_and_save_dimensions(100, 90);
		CanvasRenderingContext2D.prototype.getImageData = getImageData;
		const red = ([x, y]) => main_ctx.getImageData(x, y, 1, 1).data[1] < 5;
		return { reads, size: [main_canvas.width, main_canvas.height], square: [[10, 20], [39, 59], [9, 20], [40, 59]].map(red) };
	});
	expect(result).toEqual({ reads: 0, size: [100, 90], square: [true, true, false, false] });
});

// D-037 f: all 8 canvas handles resize in Just; the left and top ones add
// room or crop on their side, the picture stays at the opposite edge, one
// undo step. Win98 keeps upstream's (right, bottom, corner).
test("canvas handles on all sides (D-037 f)", async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem("width", "400");
		localStorage.setItem("height", "300");
	});
	await openJust(page);
	await page.evaluate(() => {

		main_ctx.fillStyle = "rgb(255, 0, 0)";
		main_ctx.fillRect(0, 40, 10, 10);

	});
	// Order of upstream's handles: NE, N, NW, W, SW, S, SE, E.
	await expect(page.locator(".canvas-area .handle").nth(3)).not.toHaveClass(/useless-handle/);
	// From just outside the canvas's west edge (middle) or north-west corner
	// (the canvas itself is over the handles' grab regions) to dx, dy from it.
	const drag = async (corner, dx, dy) => {
		const box = await page.locator(".main-canvas").boundingBox();
		const x = box.x;
		const y = corner === "nw" ? box.y : box.y + box.height / 2;
		await page.mouse.move(x - 2, corner === "nw" ? y - 2 : y);
		await page.mouse.down();
		await page.mouse.move(x + dx, y + dy, { steps: 4 });
		return async () => { await page.mouse.up(); };
	};
	const state = () => page.evaluate(() => ({

		width: main_canvas.width,
		height: main_canvas.height,
		// The red square's top-left corner.
		red: (() => {
			const data = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data;
			for (let i = 0; i < data.length; i += 4) {
				if (data[i] > 200 && data[i + 1] < 50) return [(i / 4) % main_canvas.width, Math.floor(i / 4 / main_canvas.width)];
			}
			return null;
		})(),
		undos: undos.length,

	}));
	const zoom = await page.evaluate(() => magnification);
	expect(zoom).toBe(1);
	const before = await state();
	// West handle, 50 px out: 50 px more on the left, the picture moves right.
	const release = await drag("w", -50, 0);
	await expect(page.locator(".just-status-bar")).toContainText("450x300");
	await release();
	let now = await state();
	expect(now).toMatchObject({ width: 450, height: 300, red: [50, 40], undos: before.undos + 1 });
	// North-west handle, 20 px in: cropped on the left and the top.
	await (await drag("nw", 20, 20))();
	now = await state();
	expect(now).toMatchObject({ width: 430, height: 280, red: [30, 20], undos: before.undos + 2 });
	await page.keyboard.press("Control+z");
	expect(await state()).toMatchObject({ width: 450, height: 300, red: [50, 40] });

	// A picture bigger than the view: the right edge stays where it was.
	// (Color picker: no sliders, which lie over the left of the area, west
	// handle included, when the picture is scrolled to its left edge.)
	await toolButton(page, "Color picker").click();
	await page.evaluate(async () => {
		const { resize_canvas_and_save_dimensions, set_magnification } = await import("/src/functions.js");
		resize_canvas_and_save_dimensions(3000, 300);
		set_magnification(1);
		document.querySelector(".canvas-area").scrollLeft = 0;
	});
	const right = () => page.evaluate(() => document.querySelector(".main-canvas").getBoundingClientRect().right);
	const right_before = await right();
	await (await drag("w", -60, 0))();
	expect(await state()).toMatchObject({ width: 3060 });
	expect(Math.abs(await right() - right_before)).toBeLessThanOrEqual(1);

	// Win98: the left/top handles do nothing.
	await page.evaluate(() => { localStorage["jspaint theme"] = "classic.css"; });
	await page.evaluate(async () => {
		const { set_theme } = await import("/src/theme.js");
		set_theme("classic.css");
	});
	await expect(page.locator(".canvas-area .handle").nth(3)).toHaveClass(/useless-handle/);
	await (await drag("w", -50, 0))();
	expect(await state()).toMatchObject({ width: 3060, height: 300 });
});

// D-037 D6: Crop to the selection (button, Ctrl+Shift+X), one undo step;
// outside a free-form selection's shape: white, whatever color 2 is (VM).
test("Crop crops to the selection (D-037 D6)", async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem("width", "300");
		localStorage.setItem("height", "200");
	});
	await openJust(page);
	const crop = page.locator('.just-group-image [data-tooltip="Crop"]');
	await expect(crop).toBeDisabled();
	await page.evaluate(() => {

		main_ctx.fillStyle = "rgb(0, 0, 255)";
		main_ctx.fillRect(100, 50, 40, 30);

	});
	// A rectangle selection from (100, 50), 60x40.
	await page.locator(".just-group-selection .just-split-main").click();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	const box = await page.locator(".main-canvas").boundingBox();
	const zoom = await page.evaluate(() => magnification);
	await page.mouse.move(box.x + 100.5 * zoom, box.y + 50.5 * zoom);
	await page.mouse.down();
	await page.mouse.move(box.x + 159.5 * zoom, box.y + 89.5 * zoom, { steps: 5 });
	await page.mouse.up();
	await expect(crop).toBeEnabled();
	const undos = await page.evaluate(() => undos.length);
	await crop.click();
	const picture = () => page.evaluate(() => {

		const at = (x, y) => [...main_ctx.getImageData(x, y, 1, 1).data];
		return { width: main_canvas.width, height: main_canvas.height, inside: at(5, 5), outside: at(50, 35), selection: !!selection };

	});
	const near = (got, want) => got.every((v, i) => Math.abs(v - want[i]) <= 2);
	let now = await picture();
	expect([now.width, now.height, now.selection]).toEqual([60, 40, false]);
	expect([near(now.inside, [0, 0, 255, 255]), near(now.outside, [255, 255, 255, 255])], `${now.inside} ${now.outside}`).toEqual([true, true]);
	expect(await page.evaluate(() => undos.length)).toBe(undos + 1);
	await expect(crop).toBeDisabled();
	await page.keyboard.press("Control+z");
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([300, 200]);

	// Ctrl+Shift+X, with Select all: the same picture.
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Control+Shift+X");
	now = await picture();
	expect([now.width, now.height, now.selection]).toEqual([300, 200, false]);
	expect(await page.evaluate(() => undos.length)).toBeGreaterThan(undos);

	// Free-form, a triangle over a blue picture: its box, white outside it
	// (color 2 red).
	await page.evaluate(() => {

		selected_colors.background = "rgb(255, 0, 0)";
		main_ctx.fillStyle = "rgb(0, 0, 255)";
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);

	});
	await page.locator(".just-group-selection .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Free-form" }).click();
	const free = await page.locator(".main-canvas").boundingBox();
	const at = (x, y) => [free.x + (x + 0.5) * zoom, free.y + (y + 0.5) * zoom];
	await page.mouse.move(...at(20, 20));
	await page.mouse.down();
	for (const [x, y] of [[120, 20], [20, 120], [20, 20]]) {
		await page.mouse.move(...at(x, y), { steps: 10 });
	}
	await page.mouse.up();
	await page.keyboard.press("Control+Shift+X");
	now = await page.evaluate(() => ({

		size: [main_canvas.width, main_canvas.height],
		inside: [...main_ctx.getImageData(10, 10, 1, 1).data],
		outside: [...main_ctx.getImageData(main_canvas.width - 5, main_canvas.height - 5, 1, 1).data],

	}));
	expect(Math.abs(now.size[0] - 101) <= 2 && Math.abs(now.size[1] - 101) <= 2, `${now.size}`).toBe(true);
	expect([near(now.inside, [0, 0, 255, 255]), near(now.outside, [255, 255, 255, 255])], `${now.inside} ${now.outside}`).toEqual([true, true]);
});

// D-037 amendment after Q53: a free-form selection shows its path inside its
// box (the box alone left it barely visible), through undo, flips and
// quarter turns; free rotation leaves the box alone; Win98 shows the box.
test("a free-form selection shows its outline (Q53 note)", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-group-selection .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Free-form" }).click();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	const box = await page.locator(".main-canvas").boundingBox();
	const zoom = await page.evaluate(() => magnification);
	const at = (x, y) => [box.x + (x + 0.5) * zoom, box.y + (y + 0.5) * zoom];
	await page.mouse.move(...at(20, 20));
	await page.mouse.down();
	for (const [x, y] of [[120, 20], [20, 120], [20, 20]]) {
		await page.mouse.move(...at(x, y), { steps: 10 });
	}
	await page.mouse.up();
	const outline = page.locator(".selection .selection-outline");
	const points = () => page.evaluate(() => {
		const polygon = document.querySelector(".selection .selection-outline-dark");
		return polygon && { viewBox: polygon.parentElement.getAttribute("viewBox"), first: polygon.getAttribute("points").split(" ")[0] };
	});
	await expect(outline).toBeVisible();
	expect(await page.evaluate(() => getComputedStyle(document.querySelector(".selection-outline-dark")).strokeDasharray)).not.toBe("none");
	const drawn = await points();
	expect(drawn.viewBox).toBe("0 0 100 100");
	expect(drawn.first).toBe("0,0");
	// Flip horizontal: mirrored; a quarter turn: turned; both undone.
	await page.evaluate(async () => {
		const im = await import("/src/image-manipulation.js");
		im.flip_horizontal();
	});
	expect((await points()).first).toBe("100,0");
	await page.evaluate(async () => {
		const im = await import("/src/image-manipulation.js");
		im.rotate(Math.PI / 2);
	});
	expect(await points()).toEqual({ viewBox: "0 0 100 100", first: "100,100" });
	// Invert color keeps the shape, and so the outline (review).
	await page.keyboard.press("Control+Shift+I");
	expect(await points()).toEqual({ viewBox: "0 0 100 100", first: "100,100" });
	// (Undo skips these soft steps: the History window goes to them.)
	const back_to_selecting = () => page.evaluate(async () => {
		const { go_to_history_node } = await import("/src/functions.js");
		go_to_history_node(undos.findLast((node) => node.name === "Free-Form Select"));
	});
	await back_to_selecting();
	expect(await points()).toEqual(drawn);
	// Free rotation: only the box.
	await page.evaluate(async () => {
		const im = await import("/src/image-manipulation.js");
		im.rotate(Math.PI / 6);
	});
	await expect(outline).toHaveCount(0);
	await back_to_selecting();
	expect(await points()).toEqual(drawn);
	// The Win98 family: the box alone.
	await page.evaluate(() => import("/src/theme.js").then((m) => m.set_theme("classic.css")));
	await expect(page.locator(".just-toolbar")).toBeHidden();
	await expect(outline).toHaveCount(1);
	await expect(outline).toBeHidden();
});

// D-037 D6: Invert selection selects the whole picture but the old
// selection: Delete then clears everything except it.
test("Invert selection (D-037 D6)", async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem("width", "300");
		localStorage.setItem("height", "200");
	});
	await openJust(page);
	await page.evaluate(() => {

		main_ctx.fillStyle = "rgb(0, 0, 255)";
		main_ctx.fillRect(100, 50, 60, 40);
		main_ctx.fillStyle = "rgb(255, 0, 0)";
		main_ctx.fillRect(200, 150, 20, 20);

	});
	await page.locator(".just-group-selection .just-split-main").click();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	const box = await page.locator(".main-canvas").boundingBox();
	const zoom = await page.evaluate(() => magnification);
	const invert = async () => {
		await page.locator(".just-group-selection .just-split-more").click();
		await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Invert selection" }).click();
	};
	await page.locator(".just-group-selection .just-split-more").click();
	await expect(page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Invert selection" })).toBeDisabled();
	await page.keyboard.press("Escape");
	await page.mouse.move(box.x + 100.5 * zoom, box.y + 50.5 * zoom);
	await page.mouse.down();
	await page.mouse.move(box.x + 159.5 * zoom, box.y + 89.5 * zoom, { steps: 5 });
	await page.mouse.up();
	await invert();
	expect(await page.evaluate(() => [selection.x, selection.y, selection.width, selection.height])).toEqual([0, 0, 300, 200]);
	await page.keyboard.press("Delete");

	const pixels = await page.evaluate(() => [[130, 70], [10, 10], [205, 155]].map(([x, y]) => [...main_ctx.getImageData(x, y, 1, 1).data]));
	const near = (got, want) => got.every((v, i) => Math.abs(v - want[i]) <= 2);
	expect([near(pixels[0], [0, 0, 255, 255]), near(pixels[1], [255, 255, 255, 255]), near(pixels[2], [255, 255, 255, 255])], `${pixels.join(" | ")}`).toEqual([true, true, true]);
});

// D-037 D6: the canvas's context menu - a right click with a selection tool
// (with other tools it draws with color 2), Shift+F10, the Menu key - and
// Ctrl+Shift+I (Invert color).
test("canvas context menu and Ctrl+Shift+I (D-037 D6)", async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem("width", "300");
		localStorage.setItem("height", "200");
	});
	await openJust(page);
	const popup = page.locator(".menu-popup:visible");
	const labels = ["Cut", "Copy", "Paste", "Copy visible layers", "Crop", "Select all", "Invert selection", "Delete", "Rotate", "Flip", "Resize", "Invert color"];
	// The pencil draws with color 2 on a right click.
	let box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(box.x + 20, box.y + 20);
	await page.mouse.down({ button: "right" });
	await page.mouse.move(box.x + 60, box.y + 20, { steps: 4 });
	await page.mouse.up({ button: "right" });
	await expect(popup).toHaveCount(0);
	expect(await page.evaluate(() => undos.length)).toBe(1);

	await page.locator(".just-group-selection .just-split-main").click();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.click(box.x + 100, box.y + 100, { button: "right" });
	await expect(popup.locator(".menu-item .menu-item-label")).toHaveText(labels);
	// Each item has its icon, as in Windows 11 Paint (Q55 note), vertically
	// centered in its row.
	await expect(popup.locator(".menu-item .menu-item-checkbox-area .just-icon")).toHaveCount(labels.length);
	const centered = await popup.locator(".menu-item").first().evaluate((item) => {
		const row = item.getBoundingClientRect();
		const icon = item.querySelector(".just-icon").getBoundingClientRect();
		return Math.abs((icon.top + icon.bottom) / 2 - (row.top + row.bottom) / 2);
	});
	expect(centered).toBeLessThanOrEqual(1);
	// No selection: Cut and Copy take the whole picture (D-097), the others are disabled.
	await expect(popup.locator(".menu-item[aria-disabled=true] .menu-item-label")).toHaveText(["Crop", "Invert selection", "Delete"]);
	await page.keyboard.press("Escape");
	await expect(popup).toHaveCount(0);

	// With a selection: the right click keeps it; Crop from the menu.
	await page.mouse.move(box.x + 50.5, box.y + 40.5);
	await page.mouse.down();
	await page.mouse.move(box.x + 149.5, box.y + 99.5, { steps: 5 });
	await page.mouse.up();
	await page.mouse.click(box.x + 80, box.y + 60, { button: "right" });
	await expect(popup.locator(".menu-item[aria-disabled=true]")).toHaveCount(0);
	await popup.locator(".menu-item", { hasText: "Crop" }).click();
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([100, 60]);

	// Shift+F10 opens it with the first item highlighted; Escape closes it.
	// (The pointer away from where the menu opens: hovering moves the highlight.)
	await page.mouse.move(5, 5);
	await page.keyboard.press("Shift+F10");
	await expect(popup.locator(".menu-item.highlight .menu-item-label")).toHaveText("Cut");
	await page.keyboard.press("Escape");
	await expect(popup).toHaveCount(0);
	await page.keyboard.press("ContextMenu");
	await expect(popup.locator(".menu-item.highlight .menu-item-label")).toHaveText("Cut");
	await page.keyboard.press("Escape");
	await expect(popup).toHaveCount(0);
	// The browser's own menu stays shut on a right click.
	const prevented = page.evaluate(() => new Promise((resolve) => {
		addEventListener("contextmenu", (event) => { setTimeout(() => { resolve(event.defaultPrevented); }); }, { once: true });
	}));
	box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.click(box.x + 30, box.y + 30, { button: "right" });
	expect(await prevented).toBe(true);
	await page.keyboard.press("Escape");

	// Ctrl+Shift+I: Invert color (white -> black).
	const corner = () => page.evaluate(() => [...main_ctx.getImageData(99, 59, 1, 1).data]);
	expect((await corner())[0]).toBeGreaterThan(250);
	await page.keyboard.press("Control+Shift+I");
	expect((await corner())[0]).toBeLessThan(5);
});

// D-037 D7: the rulers' labels and the grid's cells follow the zoom as in
// Windows 11 Paint (measured in the VM screenshots).
test("rulers and gridlines: steps by zoom (D-037 D7)", async ({ page }) => {
	await openJust(page);
	const steps = await page.evaluate(async () => {
		const { grid_cell, label_step } = await import("/src/just/just-guides.js");
		return [0.1, 0.215, 0.5, 0.825, 1, 2, 3, 4, 8, 10].map((zoom) => [zoom, label_step(zoom), grid_cell(zoom)]);
	});
	expect(steps).toEqual([
		[0.1, 1000, 100], [0.215, 500, 100], [0.5, 200, 20], [0.825, 100, 20], [1, 100, 10],
		[2, 50, 5], [3, 50, 5], [4, 20, 1], [8, 10, 1], [10, 10, 1],
	]);
});

test("rulers and gridlines: View menu, keys, drawn over the picture, remembered (D-037 D7)", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { resize_canvas_without_saving_dimensions, set_magnification } = await import("/src/functions.js");
		resize_canvas_without_saving_dimensions(200, 100);
		set_magnification(1);
	});
	const area = page.locator(".canvas-area");
	const area_before = await area.boundingBox();
	// View > Rulers: a frame of 18 px at the top and left of the canvas area.
	await page.keyboard.press("Alt+V");
	await page.locator(".menu-popup:visible .menu-item[aria-label='Rulers']").click();
	await expect(page.locator(".just-ruler-top")).toBeVisible();
	await expect(page.locator(".just-ruler-left")).toBeVisible();
	const area_after = await area.boundingBox();
	expect(area_after.y - area_before.y).toBeCloseTo(18, 0);
	expect(area_after.x - area_before.x).toBeCloseTo(18, 0);
	// The rulers' 0 is at the picture's edge: a full-height line there.
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	const zero_line = await page.evaluate(() => {
		const ruler = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-ruler-top"));
		const x = Math.round((document.querySelector(".main-canvas").getBoundingClientRect().left - ruler.getBoundingClientRect().left) * devicePixelRatio);
		const data = ruler.getContext("2d").getImageData(x, 0, 1, 3).data;
		return data[3];
	});
	expect(zero_line).toBeGreaterThan(100);
	// Ctrl+G: gridlines, 10 px cells at 100 % over the 200x100 picture only.
	await page.keyboard.press("Control+g");
	await expect(page.locator(".just-gridlines")).toBeVisible();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	const lines = await page.evaluate(() => {
		const grid = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-gridlines"));
		const picture = document.querySelector(".main-canvas").getBoundingClientRect();
		const box = grid.getBoundingClientRect();
		const ratio = devicePixelRatio;
		const ctx = grid.getContext("2d");
		// A row through the picture's middle (between grid rows), and one
		// past its right edge.
		const row = (y, x1, x2) => {
			const data = ctx.getImageData(Math.round(x1 * ratio), Math.round(y * ratio), Math.round((x2 - x1) * ratio), 1).data;
			let count = 0;
			for (let i = 3; i < data.length; i += 4) {
				if (data[i] > 0 && (i === 3 || data[i - 4] === 0)) count++;
			}
			return count;
		};
		const y = picture.top - box.top + 45;
		return {
			inside: row(y, picture.left - box.left, picture.right - box.left),
			outside: row(y, picture.right - box.left + 2, Math.min(box.width, picture.right - box.left + 60)),
		};
	});
	expect(lines).toEqual({ inside: 20, outside: 0 });
	// Display only: the picture is unchanged; no upstream grid on the helper
	// layer at 400 % (Win98's grid).
	const hash = await canvasHash(page);
	await page.evaluate(async () => {
		const { set_magnification, toggle_grid } = await import("/src/functions.js");
		toggle_grid();
		set_magnification(4);
	});
	expect(await canvasHash(page)).toBe(hash);
	const helper = await page.evaluate(() => {
		const layer = /** @type {HTMLCanvasElement | null} */ (document.querySelector("canvas.helper-layer, .helper-layer canvas"));
		if (!layer) return -1;
		const data = layer.getContext("2d").getImageData(0, 0, layer.width, layer.height).data;
		let max = 0;
		for (let i = 3; i < data.length; i += 4) max = Math.max(max, data[i]);
		return max;
	});
	expect(helper).toBe(0);
	// Menu checks; remembered after a reload.
	await page.keyboard.press("Alt+V");
	await expect(page.locator(".menu-popup:visible .menu-item[aria-label='Rulers']")).toHaveAttribute("aria-checked", "true");
	await expect(page.locator(".menu-popup:visible .menu-item[aria-label='Gridlines']")).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await page.reload();
	await expect(page.locator(".just-ruler-top")).toBeVisible();
	await expect(page.locator(".just-gridlines")).toBeVisible();
	// Win98: none of it.
	await page.evaluate(async () => {
		const { set_theme } = await import("/src/theme.js");
		set_theme("classic.css");
	});
	await expect(page.locator(".just-ruler-top")).toBeHidden();
	await expect(page.locator(".just-gridlines")).toBeHidden();
	expect(await page.locator(".canvas-area").evaluate((element) => getComputedStyle(element).marginTop)).toBe("0px");
});

test("Automatically hide toolbar (D-037 D7)", async ({ page }) => {
	await openJust(page);
	const picture = () => page.locator(".main-canvas").boundingBox();
	const toolbar_box = toolbar(page);
	const show = page.locator(".just-show-toolbar");
	await expect(show).toBeHidden();
	const always = await picture();
	// View > Automatically hide toolbar: the toolbar goes, the canvas area
	// grows and the picture stays centered in it.
	await page.keyboard.press("Alt+V");
	await page.locator(".menu-popup:visible .menu-item[aria-label='Automatically hide toolbar']").click();
	await expect(toolbar_box).toBeHidden();
	await expect(show).toBeVisible();
	await expect(show).toHaveText("Show toolbar");
	await expect(show.locator("use")).toHaveAttribute("href", /#eye$/);
	await expect.poll(async () => (await picture()).y).toBeLessThan(always.y - 20);
	const auto = await picture();
	// Show toolbar: over the canvas, nothing moves; the button hides it.
	await show.click();
	await expect(toolbar_box).toBeVisible();
	await expect(show).toHaveText("Hide toolbar");
	await expect(show.locator("use")).toHaveAttribute("href", /#eye-off$/);
	await show.click();
	await expect(toolbar_box).toBeHidden();
	await expect(show).toHaveText("Show toolbar");
	await show.click();
	await expect(toolbar_box).toBeVisible();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	expect(await picture()).toEqual(auto);
	// Clicks inside it and its popups keep it.
	await toolButton(page, "Eraser").click();
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Airbrush" }).click();
	await expect(toolbar_box).toBeVisible();
	expect(await toolId(page)).toBe("TOOL_AIRBRUSH");
	// A click on the picture closes it and draws at once, as Windows 11
	// Paint (owner, 2026-12-17).
	await toolButton(page, "Pencil").click();
	const hash = await canvasHash(page);
	const box = await picture();
	await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20);
	await expect(toolbar_box).toBeHidden();
	expect(await canvasHash(page)).not.toBe(hash);
	// A handle works at once (review): the first drag closes the toolbar
	// and resizes the picture.
	await show.click();
	const width = await page.evaluate(() => main_canvas.width);
	const after = await picture();
	await page.mouse.move(after.x + after.width + 2, after.y + after.height / 2);
	await page.mouse.down();
	await page.mouse.move(after.x + after.width + 32, after.y + after.height / 2, { steps: 4 });
	await page.mouse.up();
	await expect(toolbar_box).toBeHidden();
	expect(await page.evaluate(() => main_canvas.width)).toBeGreaterThan(width + 25);
	// Remembered; the View menu (check marks, no chevron) goes back to
	// Always show.
	await page.reload();
	await expect(show).toBeVisible();
	await expect(toolbar_box).toBeHidden();
	await expect(page.locator(".just-toolbar-toggle")).toHaveCount(0);
	const mode = (name) => page.locator(`.menu-popup:visible .menu-item[aria-label='${name}']`);
	await page.keyboard.press("Alt+V");
	await expect(mode("Automatically hide toolbar")).toHaveAttribute("aria-checked", "true");
	await expect(mode("Automatically hide toolbar")).toHaveAttribute("role", "menuitemcheckbox");
	await expect(mode("Always show toolbar")).toHaveAttribute("aria-checked", "false");
	await mode("Always show toolbar").click();
	await expect(show).toBeHidden();
	await expect(toolbar_box).toBeVisible();
	await expect.poll(async () => (await picture()).y).toBeCloseTo(always.y, 0);
	await page.keyboard.press("Alt+V");
	await expect(mode("Always show toolbar")).toHaveAttribute("aria-checked", "true");
	// Picking the checked mode again keeps it.
	await mode("Always show toolbar").click();
	await expect(show).toBeHidden();
});

/**
 * How much two screenshots differ: the share of pixels off by more than 40 of
 * 255 (sharp scaling instead of smooth: 12-25 %; the preview's parts scaled
 * at different times: 0), in percent.
 * @param {import("@playwright/test").Page} page
 * @param {Buffer} a
 * @param {Buffer} b
 */
const screenshotDifference = (page, a, b) => page.evaluate(async (images) => {
	const [first, second] = await Promise.all(images.map(async (data) => {
		const image = new Image();
		image.src = `data:image/png;base64,${data}`;
		await image.decode();
		const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
		ctx.drawImage(image, 0, 0);
		return ctx.getImageData(0, 0, image.width, image.height).data;
	}));
	let different = 0;
	for (let i = 0; i < first.length; i++) {
		if (i % 4 !== 3 && Math.abs(first[i] - second[i]) > 40) {
			different++;
		}
	}
	return 100 * different / (first.length * 3 / 4);
}, [a.toString("base64"), b.toString("base64")]);

for (const zoom of [0.21, 0.77, 1.3, 2]) {
	test(`at ${zoom * 100} % selecting and typing never change how the picture looks (owner's bug 2026-12-21)`, async ({ page }) => {
		await openJust(page);
		await page.evaluate(async (zoom) => {
			const { resize_canvas_and_save_dimensions, set_magnification } = await import("/src/functions.js");
			const width = Math.round(500 / zoom);
			const height = Math.round(400 / zoom);
			resize_canvas_and_save_dimensions(width, height);
			const size = 26 / zoom ** 0.8;
			main_ctx.fillStyle = "#e33";
			main_ctx.font = `italic ${size}px sans-serif`;
			for (let y = size; y < height; y += size * 1.4) {
				main_ctx.fillText("The quick brown fox jumps over the lazy dog", 10, y);
			}
			set_magnification(zoom);
			$G.triggerHandler("session-update");
		}, zoom);
		const box = await page.locator(".main-canvas").boundingBox();
		const part = (x1, y1, x2, y2) => page.screenshot({
			clip: {
				x: Math.round(box.x + box.width * x1),
				y: Math.round(box.y + box.height * y1),
				width: Math.round(box.width * (x2 - x1)),
				height: Math.round(box.height * (y2 - y1)),
			},
		});
		const outside = () => part(0.05, 0.65, 0.95, 0.95);
		const inside = () => part(0.3, 0.2, 0.65, 0.5);
		const away = () => page.mouse.move(5, 5);
		const deselect = () => page.evaluate(() => import("/src/functions.js").then((m) => m.deselect()));
		for (const tool of ["TOOL_SELECT", "TOOL_FREE_FORM_SELECT", "TOOL_TEXT"]) {
			await page.evaluate(async (id) => {
				const { select_tool } = await import("/src/functions.js");
				select_tool(get_tool_by_id(id));
			}, tool);
			await away();
			await page.waitForTimeout(100);
			const before = { outside: await outside(), inside: await inside() };
			// While the box (or the path) is dragged...
			const at = (x, y) => page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 5 });
			await at(0.25, 0.15);
			await page.mouse.down();
			await at(0.7, 0.15);
			await at(0.7, 0.55);
			if (tool === "TOOL_FREE_FORM_SELECT") {
				await at(0.25, 0.55);
			}
			await page.waitForTimeout(100);
			expect(await screenshotDifference(page, before.outside, await outside()), `${tool}: outside, dragging`).toBeLessThan(0.1);
			expect(await screenshotDifference(page, before.inside, await inside()), `${tool}: inside, dragging`).toBeLessThan(0.1);
			await page.mouse.up();
			// ...and as a selection or a text box, until it is part of the picture.
			await away();
			await page.waitForTimeout(200);
			expect(await screenshotDifference(page, before.inside, await inside()), `${tool}: floating`).toBeLessThan(0.1);
			if (tool === "TOOL_TEXT") {
				await page.evaluate((zoom) => {
					text_tool_font.size = 30 / zoom;
					$G.trigger("option-changed");
					textbox.$editor[0].style.caretColor = "transparent";
				}, zoom);
				await page.keyboard.type("Hey dolor");
				await page.waitForTimeout(300);
			}
			const floating = await inside();
			await deselect();
			await page.waitForTimeout(200);
			expect(await screenshotDifference(page, floating, await inside()), `${tool}: committed`).toBeLessThan(0.2);
		}
	});
}

test.describe("a scaled screen (125 %)", () => {
	test.use({ deviceScaleFactor: 1.25 });

	test("zooming from 80 % to 100 % scales the picture smoothly at once", async ({ page }) => {
		await openJust(page);
		await page.evaluate(() => {
			main_ctx.fillStyle = "black";
			main_ctx.font = "italic 60px serif";
			main_ctx.fillText("The quick brown fox", 20, 100);
		});
		const slider = page.locator(".just-zoom-slider");
		await slider.fill("80"); // 1 device pixel per picture pixel: no preview
		await expect(page.locator(".just-canvas-preview")).toHaveCount(0);
		await slider.fill("100");
		await page.waitForTimeout(150);
		const before = await page.screenshot();
		await page.evaluate(() => { $G.triggerHandler("session-update"); }); // redraws all of it
		await page.waitForTimeout(150);
		expect(await screenshotDifference(page, before, await page.screenshot())).toBeLessThan(0.01);
	});

	test("a restored picture shows at once after a reload", async ({ page }) => {
		await openJust(page);
		await page.evaluate(() => import("/src/functions.js").then((m) => {
			m.undoable({ name: "Test" }, () => {
				main_ctx.fillStyle = "red";
				main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
			});
		}));
		await waitForAutosave(page);
		await page.reload();
		await expect(page.locator(".just-canvas-preview")).toBeVisible();
		await expect.poll(() => page.evaluate(() => {
			const preview = /** @type {HTMLCanvasElement} */ (document.querySelector(".just-canvas-preview"));
			const [r, g] = preview.getContext("2d").getImageData(preview.width / 2, preview.height / 2, 1, 1).data;
			return r > 250 && g < 5;
		})).toBe(true);
	});
});

test("the dragged selection box ends at the last selected pixel at a high zoom", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { select_tool, set_magnification } = await import("/src/functions.js");
		set_magnification(7.5);
		select_tool(get_tool_by_id("TOOL_SELECT"));
	});
	const box = await page.locator(".main-canvas").boundingBox();
	const start = { x: Math.max(box.x, 0) + 300, y: Math.max(box.y, 0) + 300 };
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(start.x + 75, start.y + 75, { steps: 4 });
	await page.waitForTimeout(100);
	const drawn = await page.evaluate(() => {
		const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector(".helper-layer canvas"));
		const { data, width } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
		let left = Infinity;
		let right = -Infinity;
		for (let i = 3; i < data.length; i += 4) {
			if (data[i] > 100) {
				left = Math.min(left, (i >> 2) % width);
				right = Math.max(right, (i >> 2) % width);
			}
		}
		return right - left + 1;
	});
	await page.mouse.up();
	const width = await page.evaluate(() => selection.width);
	expect(Math.abs(drawn - width * 7.5)).toBeLessThanOrEqual(1);
});

test("text bar: font, size, styles, alignment, Background fill (D-044)", async ({ page }) => {
	await openJust(page);
	const bar = page.locator(".just-text-bar");
	await expect(bar).toBeHidden();
	// As Windows 11 Paint (owner's QA Q73): the bar shows with the tool, and
	// its options set the next text box.
	await page.keyboard.press("t");
	await expect(bar).toBeVisible();
	await bar.locator("[data-style='italic']").click();
	expect(await page.evaluate(() => text_tool_font.italic)).toBe(true);
	await bar.locator("[data-style='italic']").click();
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await expect(bar).toBeVisible();
	// The Win98 Fonts window never shows in Just.
	await expect(page.locator(".window:visible", { hasText: "Fonts" })).toHaveCount(0);
	await page.keyboard.type("Hello");
	const font = () => page.evaluate(() => ({ ...text_tool_font }));
	/** Pixels of the text box's rendering (drawn asynchronously). */
	const rendered = () => page.evaluate(() => {
		const ctx = textbox.canvas.getContext("2d");
		const data = ctx.getImageData(0, 0, textbox.canvas.width, textbox.canvas.height).data;
		let hash = 0;
		for (let i = 0; i < data.length; i += 4) {
			hash = (hash * 31 + data[i] + data[i + 3]) | 0;
		}
		return hash;
	});
	await expect.poll(rendered).not.toBe(0);
	const plain = await rendered();
	// Ctrl+B / Ctrl+I / Ctrl+U in the text box; the buttons follow.
	for (const [key, style] of [["b", "bold"], ["i", "italic"], ["u", "underline"]]) {
		await page.keyboard.press(`Control+${key}`);
		expect((await font())[style]).toBe(true);
		await expect(bar.locator(`[data-style='${style}']`)).toHaveAttribute("aria-pressed", "true");
		await page.keyboard.press(`Control+${key}`);
		expect((await font())[style]).toBe(false);
	}
	// A mouse press on the bar leaves the focus in the text box (owner's QA
	// Q73), checked between press and release.
	await page.keyboard.press("Control+a");
	const strike = await bar.locator("[data-style='strikethrough']").boundingBox();
	await page.mouse.move(strike.x + strike.width / 2, strike.y + strike.height / 2);
	await page.mouse.down();
	await expect(page.locator(".textbox-editor")).toBeFocused();
	await page.mouse.up();
	// Strikethrough is real (D-044): the text changes; the typing goes on.
	expect((await font()).strikethrough).toBe(true);
	await expect.poll(rendered).not.toBe(plain);
	expect(await page.evaluate(() => textbox.editor.runs.every((run) => run.strikethrough))).toBe(true);
	await expect(page.locator(".textbox-editor")).toBeFocused();
	await bar.locator("[data-style='strikethrough']").click();
	// Alignment: one pressed at a time.
	await bar.locator("[data-align='right']").click();
	expect((await font()).align).toBe("right");
	await expect(bar.locator("[data-align='right']")).toHaveAttribute("aria-pressed", "true");
	await expect(bar.locator("[data-align='left']")).toHaveAttribute("aria-pressed", "false");
	expect(await page.evaluate(() => textbox.$editor.css("text-align"))).toBe("right");
	await bar.locator("[data-align='left']").click();
	// Background fill: off at first, as in Windows 11; its own setting, not
	// Transparent selection.
	const fill = bar.getByLabel("Background fill");
	await expect(fill).not.toBeChecked();
	expect(await page.evaluate(() => text_tool_font.background)).toBe("transparent");
	await fill.check();
	expect(await page.evaluate(() => text_tool_font.background)).not.toBe("transparent");
	expect(await page.evaluate(() => tool_transparent_mode)).toBe(false);
	await fill.uncheck();
	// The focus stayed in the text box all along: the typing goes on.
	await page.keyboard.press("ArrowRight");
	await page.keyboard.type("!");
	expect(await page.evaluate(() => textbox.editor.text)).toBe("Hello!");
	await page.keyboard.press("Control+a");
	// Size: typed (kept within Windows 11 Paint's 5-1638) and from the list.
	const size_input = bar.getByLabel("Font size", { exact: true });
	await size_input.fill("2");
	await size_input.press("Enter");
	expect((await font()).size).toBe(5);
	await size_input.fill("9999");
	await size_input.press("Enter");
	expect((await font()).size).toBe(1638);
	await expect(size_input).toHaveValue("1638");
	await bar.locator(".just-size .just-combo-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: /^20$/ }).click();
	expect((await font()).size).toBe(20);
	// Font: the list holds the installed fonts; choosing one sets it.
	await bar.locator(".just-font .just-combo-more").click();
	const items = page.locator(".just-font-flyout:visible .just-flyout-item");
	await expect(items.first()).toBeVisible();
	const second = items.nth(1);
	const name = await second.textContent();
	await second.click();
	await expect(bar.getByLabel("Font", { exact: true })).toHaveValue(name ?? "");
	// Committing the text keeps the bar while the Text tool is on; another
	// tool hides it.
	// (Above and left of the box: the 256 pt text grew it over the rest.)
	await clickOnCanvas(page, [0.02, 0.02]);
	await expect.poll(() => page.evaluate(() => textbox === null)).toBe(true);
	await expect(bar).toBeVisible();
	await toolButton(page, "Pencil").click();
	await expect(bar).toBeHidden();
});

test("text bar options stay in Just; a text box follows a change to Just (D-044)", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("t");
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await page.keyboard.type("Hello");
	await page.locator(".just-text-bar [data-style='strikethrough']").click();
	await page.locator(".just-text-bar [data-align='center']").click();
	await page.evaluate(() => import("/src/theme.js").then((m) => m.set_theme("classic.css")));
	await expect(page.locator(".just-text-bar")).toBeHidden();
	// The Win98 family draws as upstream, with its Fonts window. (The open box went
	// on the picture: D-045, just-text.spec.js.)
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await page.keyboard.type("Hello");
	await expect(page.locator(".window:visible", { hasText: "Fonts" })).toHaveCount(1);
	expect(await page.evaluate(() => textbox.$editor.css("text-decoration-line"))).not.toContain("line-through");
	expect(await page.evaluate(() => textbox.$editor.css("text-align"))).not.toBe("center");
	await page.evaluate(() => import("/src/theme.js").then((m) => m.set_theme("just-light.css")));
	await expect(page.locator(".just-text-bar")).toBeVisible();
	await expect(page.locator(".window:visible", { hasText: "Fonts" })).toHaveCount(0);
	expect(await page.evaluate(() => textbox.editor.runs.map((run) => [run.text, run.strikethrough]))).toEqual([["Hello", true]]);
	expect(await page.evaluate(() => textbox.$editor.css("text-align"))).toBe("center");
});

test("Edit colors: spectrum, value, hex, RGB and HSV, basic colors (D-044 E2)", async ({ page }) => {
	await openJust(page);
	const color = (slot = "foreground") => page.evaluate((slot) => selected_colors[slot], slot);
	const dialog = page.locator(".just-edit-colors-window");
	const field = (name) => dialog.getByLabel(name, { exact: true });
	const open = () => page.locator(".just-edit-colors").click();
	const ok = () => dialog.getByRole("button", { name: "OK" }).click();
	const rgb = async () => [await field("Red").inputValue(), await field("Green").inputValue(), await field("Blue").inputValue()].join();
	await open();
	await expect(dialog).toBeVisible();
	// It opens with the active color, found among the basic ones.
	await expect(field("Hex color")).toHaveValue("#000000");
	await expect(field("#000000")).toBeChecked();
	// The spectrum: from black at full value (else it would stay black).
	const box = await page.locator(".just-spectrum").boundingBox();
	await page.mouse.click(box.x + box.width / 3, box.y);
	expect(await rgb()).toMatch(/^[0-3],255,[0-3]$/);
	await field("Value").fill("50");
	expect(await rgb()).toMatch(/^[0-2],128,[0-2]$/);
	// Dragging out of the spectrum stays at its edge: white, at 50 %.
	await page.mouse.move(box.x + 50, box.y + 50);
	await page.mouse.down();
	await page.mouse.move(box.x + 80, box.y + box.height + 60, { steps: 4 });
	await page.mouse.up();
	expect(await rgb()).toBe("128,128,128");
	// Typed: hex with or without "#", short or long; anything else changes nothing.
	for (const [typed, expected] of [["#336699", "51,102,153"], ["f80", "255,136,0"], ["12zz", "255,136,0"]]) {
		await field("Hex color").fill(typed);
		expect(await rgb()).toBe(expected);
	}
	await field("Hex color").blur();
	await expect(field("Hex color")).toHaveValue("#FF8800");
	await field("Green").fill("999");
	await field("Green").blur();
	expect(await rgb()).toBe("255,255,0");
	await field("Color model").selectOption("HSV");
	expect([await field("Hue").inputValue(), await field("Saturation").inputValue()]).toEqual(["60", "100"]);
	await field("Hue").fill("240");
	await expect(field("Hex color")).toHaveValue("#0000FF");
	await field("Saturation").fill("0");
	await field("Saturation").fill("100");
	await expect(field("Hex color")).toHaveValue("#0000FF"); // the hue is not lost in a gray
	await expect(field("#0000FF")).toBeChecked();
	// Cancel changes nothing; OK and Enter set the active color.
	await dialog.getByRole("button", { name: "Cancel" }).click();
	expect(await color()).toMatch(/^(#000000|rgb\(0, ?0, ?0\))$/);
	await page.getByRole("button", { name: "Color 2" }).click();
	await open();
	await field("#8000FF").click();
	await ok();
	expect(await color("background")).toBe("#8000ff");
	await page.getByRole("button", { name: "Color 1" }).click();
	await open();
	await field("Hex color").fill("#010203");
	await field("Hex color").press("Enter");
	await expect(dialog).toHaveCount(0);
	expect(await color()).toBe("#010203");
	// The model is kept for the session.
	await open();
	await expect(field("Color model")).toHaveValue("HSV");
	// Keys and tooltips belong to the window.
	await page.locator(".just-spectrum").focus();
	await page.keyboard.press("ArrowRight");
	await field("#FF8080").hover();
	await expect(dialog.locator(".just-tooltip")).toHaveText("#FF8080");
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
});

test("custom colors: the toolbar's third row and the window's, kept after a reload (D-044 E2)", async ({ page }) => {
	await openJust(page);
	const row = page.locator(".just-swatches .just-color").filter({ has: page.locator(".just-swatch") });
	const free = page.locator(".just-swatches .just-color-custom");
	const dialog = page.locator(".just-edit-colors-window");
	const hex = dialog.getByLabel("Hex color");
	const add = dialog.getByLabel("Add to custom colors");
	const choose = async (color) => {
		await page.locator(".just-edit-colors").click();
		await hex.fill(color);
		await dialog.getByRole("button", { name: "OK" }).click();
	};
	await expect(free).toHaveCount(10);
	await choose("#112233");
	await choose("#112233"); // there already
	await choose("#ED1C24"); // the toolbar's own red
	await expect(row).toHaveCount(21);
	await expect(page.locator(".just-swatches").getByLabel("#112233")).toBeVisible();
	// "+" fills the window's own places, kept even after Cancel.
	await page.locator(".just-edit-colors").click();
	for (const color of ["#445566", "#445566", "#778899"]) {
		await hex.fill(color);
		await add.click();
	}
	const custom = dialog.locator(".just-custom-colors input");
	await expect(custom).toHaveCount(2);
	await page.keyboard.press("Escape");
	await page.reload();
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await expect(row).toHaveCount(21);
	// The one in the toolbar works.
	await page.locator(".just-swatches").getByLabel("#112233").click();
	expect(await page.evaluate(() => selected_colors.foreground)).toBe("#112233");
	await page.locator(".just-edit-colors").click();
	await expect(custom).toHaveCount(2);
	await page.keyboard.press("Escape");
	// A full row starts over at its first place.
	for (let i = 0; i < 10; i++) {
		await choose(`#0000${10 + i}`);
	}
	await expect(free).toHaveCount(0);
	await expect(row).toHaveCount(30);
	await expect(row.nth(20)).toHaveAttribute("aria-label", "#000019");
	await expect(row.nth(21)).toHaveAttribute("aria-label", "#000010");
	// Full storage: the colors stay for the session, all of them.
	await page.evaluate(() => {
		Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
		Object.defineProperty(window, "localStorage", {
			value: new Proxy(localStorage, { set: () => { throw new DOMException("full", "QuotaExceededError"); } }),
		});
	});
	await choose("#abcde1");
	await choose("#abcde2");
	await expect(page.locator(".just-swatches").getByLabel("#ABCDE1")).toBeVisible();
	await expect(page.locator(".just-swatches").getByLabel("#ABCDE2")).toBeVisible();
	await page.reload();
	// A damaged entry does not break the app.
	await page.evaluate(() => { localStorage["jspaint just custom colors"] = "{\"toolbar\":{\"colors\":[\"red\",5]}}"; });
	await page.reload();
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await expect(free).toHaveCount(10);
});

test("the engine's windows look like Windows 11's (D-052)", async ({ page, guard }) => {
	guard.allowErrors.push(/Something failed\./);
	await openJust(page);
	const engine = (code) => page.evaluate(`import("./src/functions.js").then((m) => { ${code} })`);

	// Unsaved work: Windows 11 Paint's question; Escape cancels it.
	await engine("saved = false; window.answer = 'none'; m.are_you_sure(() => { window.answer = 'go on'; }, () => { window.answer = 'canceled'; });");
	const box = page.locator(".window.message-box");
	await expect(box.locator(".window-title")).toHaveText("Do you want to save your work?");
	await expect(box).toContainText('There are unsaved changes in "Untitled".');
	await expect(box.locator("button:visible")).toHaveText(["Save", "Don't save", "Cancel"]);
	await expect(box.locator("img")).toBeHidden();
	const widths = await box.locator(".window-content > button").evaluateAll((buttons) => buttons.map((b) => Math.round(b.offsetWidth)));
	expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
	await page.keyboard.press("Escape");
	await expect(box).toHaveCount(0);
	expect(await page.evaluate(() => window.answer)).toBe("canceled");
	await engine("m.are_you_sure(() => { window.answer = 'go on'; });");
	await box.getByRole("button", { name: "Don't save" }).click();
	expect(await page.evaluate(() => window.answer)).toBe("go on");

	// A long line in an error's details scrolls in its own box, not the window.
	await engine("m.show_error_message('Something failed.', 'x'.repeat(400));");
	await box.locator("summary").click();
	const content = box.locator(".window-content");
	expect(await content.evaluate((c) => c.scrollWidth - c.clientWidth)).toBeLessThanOrEqual(0);
	const [box_left, text_left] = await Promise.all([box, box.locator("summary")].map((l) => l.evaluate((e) => e.getBoundingClientRect().left)));
	expect(text_left).toBeGreaterThan(box_left);
	await box.getByRole("button", { name: "OK" }).click();

	// Other windows: a title bar with a close button, and nothing white in the dark theme.
	await page.evaluate(() => import("./src/theme.js").then((m) => { m.set_theme("just-dark.css"); }));
	await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").includes("just-dark"));
	for (const name of ["show_news", "show_document_history", "file_save_as", "image_flip_and_rotate"]) {
		await engine(`m.${name}();`);
		const win = page.locator(".window:visible").last();
		expect((await win.locator(".window-titlebar").boundingBox()).height, name).toBe(32);
		// (But the small pictures in History: those are the white picture.)
		const light = await win.evaluate((w) => [w, ...w.querySelectorAll(":not(canvas)")].filter((e) => {
			const [r, g, b, a = 1] = getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number);
			return a > 0.5 && r > 200 && g > 200 && b > 200;
		}).map((e) => e.className || e.tagName));
		expect(light, name).toEqual([]);
		await win.locator(".window-close-button").click();
		await expect(page.locator(".window:visible")).toHaveCount(0);
	}
});

test("a zoom frame lays out the page twice at most, and a text box is only scaled (D-053)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await page.evaluate(async () => {
		const f = await import("./src/functions.js");
		f.resize_canvas_and_save_dimensions(1920, 1080);
		f.set_magnification(1);
		window.rendered = 0;
		const serialize = XMLSerializer.prototype.serializeToString;
		XMLSerializer.prototype.serializeToString = function (...args) {
			window.rendered++;
			return serialize.apply(this, args);
		};
	});
	await page.waitForTimeout(500);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Performance.enable");
	const layouts = async () => (await cdp.send("Performance.getMetrics")).metrics.find((metric) => metric.name === "LayoutCount").value;
	/** One animated zoom: its steps, layouts, and what was rendered. */
	const zoom_once = async (scale) => {
		await page.evaluate(() => {
			window.steps = 0;
			window.rendered = 0;
			$(window).on("magnification-changed.test", () => { window.steps++; });
		});
		const before = await layouts();
		await page.evaluate(async (scale) => { (await import("./src/just/just-zoom.js")).zoom_to(scale); }, scale);
		await expect.poll(() => page.evaluate(() => magnification)).toBe(scale);
		const used = await layouts() - before;
		return page.evaluate((used) => {
			$(window).off("magnification-changed.test");
			return { layouts: used, steps: window.steps, rendered: window.rendered };
		}, used);
	};
	/** (On a busy machine an animation has too few frames to tell: then once more.) */
	const zoom = async (scale) => {
		const start = await page.evaluate(() => magnification);
		let result;
		await expect(async () => {
			await page.evaluate(async (start) => { (await import("./src/functions.js")).set_magnification(start); }, start);
			await page.waitForTimeout(300);
			result = await zoom_once(scale);
			expect(result.steps).toBeGreaterThan(2);
		}).toPass();
		return result;
	};
	const plain = await zoom(2);
	expect(plain.layouts).toBeLessThanOrEqual(2 * plain.steps + 4); // 2 a step, and a few around the animation (7 a step before)

	// A text box follows every step, and is rendered once, after the last one.
	await toolButton(page, "Text").click();
	await page.mouse.move(500, 380); // (the picture fills the view)
	await page.mouse.down();
	await page.mouse.move(800, 500, { steps: 3 });
	await page.mouse.up();
	await expect(page.locator(".textbox")).toHaveCount(1);
	await page.keyboard.type("Hello");
	await page.waitForTimeout(300);
	const with_text = await zoom(1.5);
	expect(with_text.rendered).toBeLessThanOrEqual(2);
	const [box, editor] = await Promise.all([".textbox", ".textbox-editor"].map((selector) => page.locator(selector).boundingBox()));
	expect(Math.abs(box.width - editor.width)).toBeLessThan(1.5);
	expect(Math.abs(box.x - editor.x)).toBeLessThan(1.5);
});

for (const animation of ["on", "off"]) test(`a zoom keeps its point at the picture's corner and with a text box open, animations ${animation} (D-053)`, async ({ page }) => {
	await openJust(page, "just-light.css", { animation });
	await page.evaluate(async () => {
		const f = await import("./src/functions.js");
		f.resize_canvas_and_save_dimensions(2400, 1500);
		f.set_magnification(1);
	});
	await page.waitForTimeout(300);
	/** Zooms in once with the wheel: how far the point under the cursor moved (px). */
	const drift = async (x, y) => {
		const point = () => page.evaluate(([x, y]) => {
			const rect = main_canvas.getBoundingClientRect();
			return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height, width: rect.width, height: rect.height };
		}, [x, y]);
		await page.mouse.move(x, y);
		const before = await point();
		const target = await page.evaluate(() => magnification * 1.5);
		await page.keyboard.down("Control");
		await page.mouse.wheel(0, -100);
		await page.keyboard.up("Control");
		await expect.poll(() => page.evaluate(() => magnification)).toBeCloseTo(target, 6);
		await page.waitForTimeout(200);
		const after = await point();
		return Math.max(Math.abs(after.x - before.x) * after.width, Math.abs(after.y - before.y) * after.height);
	};
	// Scrolled to the end: the handles there reach past the picture.
	const corner = await page.evaluate(() => {
		$canvas_area[0].scrollTo(1e5, 1e5);
		const rect = main_canvas.getBoundingClientRect();
		return [Math.floor(rect.right) - 2, Math.floor(rect.bottom) - 2];
	});
	await page.waitForTimeout(200);
	expect(await drift(...corner)).toBeLessThanOrEqual(1);

	// A text box that leaves the view does not pull the view back to itself.
	await page.evaluate(async () => {
		(await import("./src/functions.js")).set_magnification(1);
		$canvas_area[0].scrollTo(0, 0);
	});
	await toolButton(page, "Text").click();
	const area = await page.locator(".canvas-area").boundingBox();
	await page.mouse.move(area.x + 150, area.y + 120);
	await page.mouse.down();
	await page.mouse.move(area.x + 300, area.y + 200, { steps: 3 });
	await page.mouse.up();
	await expect(page.locator(".textbox")).toHaveCount(1);
	await page.waitForTimeout(300);
	expect(await drift(Math.round(area.x + area.width - 80), Math.round(area.y + area.height - 80))).toBeLessThanOrEqual(1);
	expect(await drift(Math.round(area.x + area.width - 80), Math.round(area.y + area.height - 80))).toBeLessThanOrEqual(1);
});

test("a disabled button in an engine's window looks disabled (D-052)", async ({ page }) => {
	await openJust(page);
	const [enabled, disabled, hovered] = await page.evaluate(async () => {
		const { showMessageBox } = await import("./src/msgbox.js");
		const { $window } = showMessageBox({ message: "?", buttons: [{ label: "Undo", value: "undo" }, { label: "Again", value: "again" }, { label: "Redo", value: "redo" }] });
		const buttons = $window[0].querySelectorAll(".window-content > button");
		buttons[2].disabled = true;
		buttons[2].id = "off";
		return [...[buttons[1], buttons[2]].map((b) => getComputedStyle(b).color), getComputedStyle(buttons[2]).backgroundColor];
	});
	expect(disabled).not.toBe(enabled);
	await page.locator("#off").hover({ force: true });
	expect(await page.locator("#off").evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(hovered);
});

for (const zoom of [0.42, 0.21]) {
	test(`at ${zoom * 100} % the view never keeps an old part of the picture (D-055)`, async ({ page }) => {
		await openJust(page);
		// Odd sizes: the last column and row have no neighbor to average with.
		await page.evaluate(async (zoom) => {
			const f = await import("./src/functions.js");
			f.resize_canvas_and_save_dimensions(2001, 1301);
			f.undoable({ name: "Lines" }, () => {
				for (let i = 0; i < 200; i++) {
					main_ctx.fillStyle = `hsl(${i * 37} 80% 50%)`;
					main_ctx.fillRect((i * 97) % 1990, (i * 57) % 1290, 3 + i % 20, 2 + i % 7);
				}
			});
			f.set_magnification(zoom);
		}, zoom);
		await page.waitForTimeout(200);
		/** How far the view is from one drawn anew, and whether its edge is opaque. */
		const check = (label) => page.evaluate(async (label) => {
			const frames = () => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))); });
			const read = () => {
				const canvas = document.querySelector(".just-canvas-preview");
				return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
			};
			await frames();
			const shown = read();
			$(window).triggerHandler("session-update"); // (draws all of it again)
			await frames();
			const anew = read();
			let worst = 0;
			for (let i = 0; i < shown.data.length; i++) {
				worst = Math.max(worst, Math.abs(shown.data[i] - anew.data[i]));
			}
			let edge = 255;
			for (let y = 0; y < anew.height - 1; y++) {
				edge = Math.min(edge, shown.data[(y * anew.width + anew.width - 2) * 4 + 3]);
			}
			return { label, worst: worst > 6 ? worst : 0, edge: edge > 250 ? 255 : edge };
		}, label);
		const good = (label) => ({ label, worst: 0, edge: 255 });
		const box = await page.locator(".main-canvas").boundingBox();
		const drag = async (from, to) => {
			await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
			await page.mouse.down();
			await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 6 });
			await page.mouse.up();
		};
		expect(await check("opened")).toEqual(good("opened"));
		for (const [name, from, to] of [["Pencil", [0.1, 0.1], [0.995, 0.6]], ["Eraser", [0.2, 0.3], [0.7, 0.35]]]) {
			await toolButton(page, name).click();
			await drag(from, to);
			expect(await check(name)).toEqual(good(name));
		}
		await toolButton(page, "Fill").click();
		await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.9);
		expect(await check("Fill")).toEqual(good("Fill"));
		// A selection moved, stamped (Ctrl) and smeared (Shift), at the right edge too.
		await page.evaluate(async () => {
			const { select_tool, get_tool_by_id } = await import("./src/functions.js");
			select_tool(get_tool_by_id("TOOL_SELECT"));
		});
		await drag([0.3, 0.3], [0.5, 0.5]);
		await drag([0.4, 0.4], [0.7, 0.45]);
		expect(await check("moved")).toEqual(good("moved"));
		for (const [key, to] of [["Control", [0.5, 0.7]], ["Shift", [0.9, 0.7]]]) {
			await page.keyboard.down(key);
			await drag(key === "Control" ? [0.7, 0.45] : [0.5, 0.7], to);
			await page.keyboard.up(key);
			expect(await check(key)).toEqual(good(key));
		}
		for (let i = 0; i < 4; i++) {
			await page.keyboard.press("Control+z");
			expect(await check(`undo ${i}`)).toEqual(good(`undo ${i}`));
		}
		// Zoomed with a change in between.
		await page.evaluate(async (zoom) => { (await import("./src/functions.js")).set_magnification(zoom * 0.9); }, zoom);
		expect(await check("zoomed")).toEqual(good("zoomed"));
	});
}

test("a zoom of a big picture averages it once, not in every frame (D-055)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await page.evaluate(async () => {
		const f = await import("./src/functions.js");
		f.resize_canvas_and_save_dimensions(3700, 3200);
		f.set_magnification(0.6);
	});
	await page.waitForTimeout(400);
	const draws = await page.evaluate(async () => {
		const count = { whole: 0, with_levels: 0, frames: 0 };
		const { drawImage } = CanvasRenderingContext2D.prototype;
		CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
			if (source === main_canvas) {
				if (rest[2] >= 3700 && rest[3] >= 3200) {
					count.whole++; // (into its half)
				} else if (this.imageSmoothingQuality === "high") {
					count.with_levels++; // the browser makes all levels for this
				}
			}
			return drawImage.call(this, source, ...rest);
		};
		$(window).on("magnification-changed", () => { count.frames++; });
		// (Several: on a busy machine one zoom has only two frames.)
		const { zoom_to } = await import("./src/just/just-zoom.js");
		for (const zoom of [0.15, 0.4, 0.2, 0.35]) {
			zoom_to(zoom);
			await new Promise((done) => { setTimeout(done, 400); });
		}
		return count;
	});
	expect(draws.frames).toBeGreaterThan(5); // (many more than the averages allowed below)
	expect(draws.whole).toBeLessThanOrEqual(2);
	expect(draws.with_levels).toBe(0);
});

test("animations: only opacity and transform, off with the setting (D-054)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	// The project's rule for slow computers, over every stylesheet in use.
	const { animated, slow_switches } = await page.evaluate(() => {
		const found = new Set();
		const slow_switches = [];
		const walk = (rules) => {
			for (const rule of rules) {
				if (rule instanceof CSSKeyframesRule) {
					for (const frame of rule.cssRules) {
						[...frame.style].forEach((name) => { found.add(name); });
					}
				} else if (rule instanceof CSSStyleRule) {
					// WHY from the text: with a var() in it the browser gives no names.
					const text = (rule.style.transition || rule.style.transitionProperty).replace(/\([^()]*\)/g, "");
					text.split(",").filter((part) => part && part !== "none").forEach((part) => {
						const [name, duration] = part.trim().split(" ");
						found.add(name);
						// (Chromium writes "0s 83ms" as "83ms" there: the longhand tells.)
						const durations = rule.style.transitionDuration.split(", ");
						const real = durations[rule.style.transitionProperty.split(", ").indexOf(name)] ?? duration;
						if (!/^(opacity|transform)$/.test(name) && real !== "0s") {
							slow_switches.push(`${rule.selectorText}: ${part.trim()}`);
						}
					});
				}
				walk(rule.styleSheet?.cssRules ?? rule.cssRules ?? []);
			}
		};
		walk(document.querySelector("#theme-link").sheet.cssRules);
		return { animated: [...found].sort(), slow_switches };
	});
	// All others only switch, after a delay: during a duration the page would work
	// out its styles in every frame for them (D-058).
	expect(slow_switches).toEqual([]);
	expect(animated).toEqual(["content-visibility", "display", "opacity", "overlay", "pointer-events", "transform", "visibility"]);

	const running = () => page.evaluate(() => document.getAnimations().map((animation) => animation.animationName).filter((name) => name?.startsWith("just-")));
	const open = async () => {
		await page.locator(".just-split-more").nth(1).click();
		const names = await running();
		await page.keyboard.press("Escape");
		return names;
	};
	expect(await open()).toContain("just-from-above");
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await page.getByRole("switch", { name: "Animations" }).click();
	await page.locator('.just-settings [data-tooltip="Back"]').click();
	expect(await open()).toEqual([]);
});

test("a list slides out from under its button, cut off there (D-054)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	/** Stops the list at a moment of its way: where it shows, and its box. */
	const at = (ms) => page.evaluate((ms) => {
		const flyout = document.querySelector(".just-flyout:not([hidden])");
		for (const animation of flyout.getAnimations()) {
			animation.pause();
			animation.currentTime = ms;
		}
		const box = flyout.getBoundingClientRect();
		const shows = (y) => flyout.contains(document.elementFromPoint(box.left + box.width / 2, y));
		return { top: box.top, bottom: box.bottom, height: box.height, up: flyout.classList.contains("just-flyout-up"), shows_at_top: shows(box.top + 6), shows_at_bottom: shows(box.bottom - 8), clip: flyout.parentElement.style.clipPath };
	}, ms);
	// Down, under the toolbar's button.
	await page.locator(".just-split-more").nth(1).click();
	const start = await at(0);
	expect(start.up).toBe(false);
	expect(start.shows_at_top).toBe(false); // (over the toolbar: cut off)
	const middle = await at(150);
	expect(middle.top).toBeGreaterThan(start.top + start.height * 0.4);
	expect(middle.shows_at_bottom).toBe(true);
	await page.evaluate(() => { document.getAnimations().forEach((animation) => { animation.finish(); }); });
	await expect.poll(async () => (await at(1000)).clip).toBe(""); // the shadow is whole again
	expect((await at(1000)).shows_at_top).toBe(true);
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Airbrush" }).click();
	expect(await toolId(page)).toBe("TOOL_AIRBRUSH");
	// Up, over the status bar.
	await page.locator(".just-zoom-more").click();
	const zoom = await at(0);
	expect(zoom.up).toBe(true);
	expect(zoom.shows_at_bottom).toBe(false);
});

test("the toolbar over the canvas slides away, also when asked back on its way (D-054)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await page.locator(".just-menu-row .menu-button", { hasText: "View" }).click();
	await page.locator(".menu-item:visible", { hasText: "Automatically hide toolbar" }).click();
	const button = page.locator(".just-show-toolbar");
	await expect(toolbar(page)).toBeHidden();
	await button.click();
	await expect(toolbar(page)).toBeVisible();
	await expect(button).toHaveText("Hide toolbar");
	// Hidden and shown again before it is gone: it stays.
	await page.evaluate(() => {
		const button = document.querySelector(".just-show-toolbar");
		button.click();
		button.click();
	});
	await page.waitForTimeout(400);
	await expect(toolbar(page)).toBeVisible();
	await button.click();
	await expect(button).toHaveText("Show toolbar");
	await expect(toolbar(page)).toBeHidden();
});

test("message boxes in Just have sounds of their own, errors another (D-056)", async ({ page }) => {
	await openJust(page);
	const files = [];
	page.on("request", (request) => { files.push(new URL(request.url()).pathname); });
	await page.evaluate(() => {
		window.sources = [];
		window.AudioContext = class extends AudioContext {
			createBufferSource() {
				const source = super.createBufferSource();
				window.sources.push(source);
				return source;
			}
		};
	});
	const played = (count) => expect.poll(() => page.evaluate(() => window.sources.map((source) => (source.buffer?.duration ?? 0) > 0.5))).toEqual(Array(count).fill(true));
	const sounds = () => files.filter((file) => file.startsWith("/audio/"));
	await page.evaluate(() => { showMessageBox({ message: "Test" }); });
	await played(1);
	expect(sounds()).toEqual(["/audio/ocean/dialog-question.opus"]);
	await page.evaluate(() => { showMessageBox({ message: "Test", iconID: "error" }); });
	await played(2);
	expect(sounds()).toEqual(["/audio/ocean/dialog-question.opus", "/audio/ocean/dialog-warning-auth.opus"]);
	// Back in the Win98 UI: its own sound.
	await page.evaluate(() => import("./src/theme.js").then((m) => { m.set_theme("classic.css"); }));
	await expect(page.locator(".tool.selected")).toBeVisible();
	await page.evaluate(() => { showMessageBox({ message: "Test" }); });
	await played(3);
	expect(sounds().at(-1)).toBe("/audio/chord.opus");
});

test("while things move: lists stay cut off, windows land in the middle (D-054)", async ({ page, guard }) => {
	guard.allowErrors.push(/Not a real error\./);
	await openJust(page, "just-light.css", { animation: "on" });
	// WHY in real time: the end of a shorter animation must not end the clipping.
	const early = await page.evaluate(() => new Promise((done) => {
		document.querySelectorAll(".just-split-more")[1].click();
		const flyout = document.querySelector(".just-flyout:not([hidden])");
		const clip = flyout.parentElement;
		const slide = flyout.getAnimations().find((animation) => animation.animationName === "just-from-above");
		const lost = [];
		const tick = () => {
			if (slide.playState === "running") {
				if (!clip.style.clipPath) {
					lost.push(Math.round(slide.currentTime));
				}
				requestAnimationFrame(tick);
			} else {
				done(lost);
			}
		};
		tick();
	}));
	expect(early).toEqual([]);
	await expect.poll(() => page.evaluate(() => document.querySelector(".just-flyout-clip").style.clipPath)).toBe("");
	await page.keyboard.press("Escape");

	for (const [name, file, code] of [["News", "functions", "m.show_news()"], ["message", "functions", "m.show_error_message('Not a real error.')"], ["storage", "manage-storage", "m.manage_storage()"]]) {
		await page.evaluate(`import("./src/${file}.js").then((m) => { ${code}; })`);
		const win = page.locator(".window:visible").last();
		await expect(win).toBeVisible();
		await page.waitForTimeout(600);
		const box = await win.boundingBox();
		const size = page.viewportSize();
		expect(Math.abs(box.x + box.width / 2 - size.width / 2), `${name}, across`).toBeLessThanOrEqual(2);
		expect(Math.abs(box.y + box.height / 2 - size.height / 2), `${name}, down`).toBeLessThanOrEqual(2);
		await page.evaluate(() => { [...document.querySelectorAll(".window")].at(-1).$window.close(); });
	}
});

test("what closes leaves with an animation, takes no clicks meanwhile, and is gone after it (D-056)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	/** Closes something: how it is right after, and that it goes. */
	const leaving = async (selector, close) => {
		const state = await page.evaluate(([selector, close]) => {
			const element = document.querySelector(selector);
			close = { menu: () => { document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }, dialog: () => { element.close(); }, window: () => { element.$window.close(); } }[close];
			close();
			const moving = element.getAnimations().map((animation) => animation.transitionProperty).filter(Boolean).sort();
			const { x, y, width } = element.getBoundingClientRect();
			return { shown: element.checkVisibility(), moving, clickable: element.contains(document.elementFromPoint(x + width / 2, y + 40)) };
		}, [selector, close]);
		await expect(page.locator(selector).filter({ visible: true })).toHaveCount(0);
		return state;
	};
	await page.locator(".just-menu-row .menu-button", { hasText: "File" }).click();
	await page.waitForTimeout(350);
	const popup = await page.evaluate(() => `#${[...document.querySelectorAll(".menu-popup")].find((popup) => popup.style.display !== "none").id}`);
	expect(await leaving(popup, "menu"))
		.toEqual({ shown: true, moving: ["display", "opacity"], clickable: false });
	await page.keyboard.press("Control+e");
	await expect(page.locator(".just-image-properties")).toBeVisible();
	await page.waitForTimeout(350);
	const dialog = await leaving(".just-image-properties", "dialog");
	await expect(page.locator(".just-image-properties")).toHaveCount(0);
	expect(dialog.shown).toBe(true);
	await page.evaluate(() => { showMessageBox({ message: "Test" }); });
	await page.waitForTimeout(350);
	expect(await leaving(".message-box", "window"))
		.toEqual({ shown: true, moving: ["opacity", "transform"], clickable: false });
	await expect(page.locator(".message-box")).toHaveCount(0);

	// A folded group's list keeps its controls until it is gone, then gives them back.
	await page.setViewportSize({ width: 800, height: 700 });
	await page.locator(".just-group-tools .just-group-collapsed").click();
	await page.waitForTimeout(350);
	const during = await page.evaluate(() => {
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		return document.querySelectorAll(".just-group-flyout .just-group-body").length;
	});
	expect(during).toBe(1);
	await expect(page.locator(".just-toolbar .just-group-tools > .just-group-body")).toHaveCount(1);
});

test("the text bar and the sliders come and go, but not at the start (D-056)", async ({ page }) => {
	await page.addInitScript(() => {
		window.moved = new Set();
		for (const type of ["transitionrun", "animationstart"]) {
			document.addEventListener(type, (event) => {
				if (event.target instanceof Element && !event.target.closest(".just-button")) {
					window.moved.add(event.target.className);
				}
			}, true);
		}
	});
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	await page.waitForTimeout(300);
	const moved = () => page.evaluate(() => { const names = [...window.moved].sort(); window.moved.clear(); return names; });
	expect(await moved()).toEqual([]);
	await toolButton(page, "Text").click();
	await expect(page.locator(".just-text-bar")).toBeVisible();
	await expect(page.locator(".just-side")).toBeHidden();
	expect(await moved()).toEqual(["jspaint-just just-side", "jspaint-just just-text-bar", "just-slider-card", "just-slider-card just-opacity-card"]);
	await toolButton(page, "Fill").click();
	await expect(page.locator(".just-text-bar")).toBeHidden();
	await expect(page.locator(".just-slider-card").filter({ visible: true })).toHaveCount(1);
	expect((await moved()).join()).toContain("just-slider-card");
	// Turned off and on again: what is there stays as it is.
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await page.waitForTimeout(400);
	await page.getByRole("switch", { name: "Animations" }).click();
	await page.waitForTimeout(100); // (the events come with the next frame)
	await moved();
	await page.getByRole("switch", { name: "Animations" }).click();
	await page.waitForTimeout(100);
	// (The toolbar and the sliders get ready to fade in again, behind the page.)
	expect((await moved()).filter((name) => !/just-switch|just-toolbar|just-side/.test(name))).toEqual([]);
});

test("the toolbar fits at every width, and its groups glide (D-056)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	const seen = [];
	for (let width = 1180; width >= 480; width -= 9) {
		await page.setViewportSize({ width, height: 700 });
		const state = await page.evaluate(() => {
			const toolbar = document.querySelector(".just-toolbar");
			const last = toolbar.lastElementChild;
			const folded = [...toolbar.children].filter((group) => group.querySelector(".just-group-collapsed").offsetWidth > 0).map((group) => group.getAttribute("aria-label")).join();
			return { room: toolbar.clientWidth - last.offsetLeft - last.offsetWidth, shape: folded || getComputedStyle(document.querySelector(".just-shape").parentElement).gridTemplateColumns.split(" ").length };
		});
		expect(state.room, `at ${width} px`).toBeGreaterThanOrEqual(0);
		if (seen.at(-1) !== state.shape) {
			seen.push(state.shape);
		}
	}
	expect(seen).toEqual([7, 6, 5, 4, 3, "Shapes", "Image,Shapes", "Image,Tools,Shapes", "Image,Tools,Shapes,Colors"]);
	await page.setViewportSize({ width: 1060, height: 700 });
	await page.waitForTimeout(400);
	await page.evaluate(() => {
		window.glided = [];
		const { animate } = Element.prototype;
		Element.prototype.animate = function (keyframes, options) {
			window.glided.push([this.className, keyframes.transform[0]]);
			return animate.call(this, keyframes, options);
		};
	});
	await page.setViewportSize({ width: 1030, height: 700 }); // the shapes fold
	await expect.poll(() => page.evaluate(() => window.glided.length)).toBeGreaterThan(0);
	const groups = (await page.evaluate(() => window.glided)).filter(([name]) => name.startsWith("just-group"));
	expect(groups.map(([name]) => name)).toEqual(["just-group just-group-colors", "just-group just-group-layers"]);
	expect(groups[0][1]).toBe(groups[1][1]); // together, from the right
	expect(parseFloat(groups[0][1].slice("translate(".length))).toBeGreaterThan(50);
	// Between two folds nothing moves.
	await page.evaluate(() => { window.glided.length = 0; });
	await page.setViewportSize({ width: 1000, height: 700 });
	await page.waitForTimeout(200);
	expect(await page.evaluate(() => window.glided)).toEqual([]);
});

test("the shapes fade into their new cells as one, and never stretch the gallery (D-058)", async ({ page }) => {
	await page.setViewportSize({ width: 1180, height: 700 });
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	const seen = [];
	for (const width of [1120, 1100, 1075, 1050, 1075, 1100, 1120, 1180]) {
		await page.setViewportSize({ width, height: 700 });
		seen.push(await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
			const gallery = document.querySelector(".just-shapes-gallery");
			resolve({
				moving: gallery.getAnimations({ subtree: true }).map((animation) => Object.keys(animation.effect.getKeyframes()[0]).filter((key) => /opacity|transform/.test(key)).join()),
				stretched: gallery.scrollWidth > gallery.clientWidth,
			});
		})))));
	}
	// (They flew through each other, 23 at once, and brought a horizontal scroll bar.)
	expect(seen).toEqual(seen.map(() => ({ moving: ["opacity"], stretched: false })));
});

test("shapes that fold or unfold melt with their group, without a fade of their own (D-058)", async ({ page }) => {
	await page.setViewportSize({ width: 1180, height: 700 });
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	await page.evaluate(() => {
		window.fades = 0;
		const { animate } = Element.prototype;
		Element.prototype.animate = function (...args) {
			window.fades += Number(this.classList.contains("just-shapes-grid"));
			return animate.apply(this, args);
		};
	});
	/** Fades after a resize in one step (maximize, restore, snap). */
	const fades = async (width) => {
		await page.setViewportSize({ width, height: 700 });
		await page.waitForTimeout(350);
		return page.evaluate(() => { const { fades } = window; window.fades = 0; return fades; });
	};
	expect(await fades(700)).toBe(0); // (the group stays for 83 ms while it folds)
	expect(await fades(1180)).toBe(0);
	expect(await fades(1120)).toBe(1); // another number of columns, right after unfolding
});

test("Magnifier: 25 points per click, out with the right button, around the pointer (D-056, D-061)", async ({ page }) => {
	await openJust(page);
	const zoom = () => page.evaluate(() => Math.round(magnification * 1000) / 1000);
	await toolButton(page, "Magnifier").click();
	const box = await page.locator(".main-canvas").boundingBox();
	const at = [box.x + 200, box.y + 100];
	for (const [button, expected] of [["left", 1.25], ["left", 1.5], ["left", 1.75], ["right", 1.5], ["right", 1.25], ["right", 1], ["right", 0.75]]) {
		await page.mouse.click(...at, { button });
		expect(await zoom()).toBe(expected);
	}
	expect(await toolId(page)).toBe("TOOL_MAGNIFIER"); // (upstream goes back to the last tool)
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
	expect(await page.evaluate(() => undos.length)).toBe(0);
	// Around the pointer, once the picture is bigger than the view.
	const point = () => page.evaluate(([x, y]) => {
		const rect = main_canvas.getBoundingClientRect();
		return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height, width: rect.width };
	}, at);
	await page.evaluate(async () => { (await import("./src/functions.js")).set_magnification(4); });
	const before = await point();
	await page.mouse.click(...at);
	const after = await point();
	expect(await zoom()).toBe(4.25);
	expect(Math.abs(after.x - before.x) * after.width).toBeLessThanOrEqual(1);
	// Never past the ends. A picture of 10 x 10 px on the screen can still be
	// clicked, also in its corner, and is never resized by that: it lies over its
	// handles.
	const middle = await page.evaluate(async () => {
		const { resize_canvas_and_save_dimensions, set_magnification } = await import("./src/functions.js");
		resize_canvas_and_save_dimensions(100, 100);
		set_magnification(0.2);
		const { left, top, width, height } = main_canvas.getBoundingClientRect();
		return [left + width / 2, top + height / 2];
	});
	for (let i = 0; i < 3; i++) {
		await page.mouse.click(...middle, { button: "right" });
	}
	expect(await zoom()).toBe(0.1);
	await page.mouse.move(middle[0] - 4, middle[1] - 4);
	await page.mouse.down();
	await page.mouse.move(middle[0] - 8, middle[1] - 7, { steps: 3 });
	await page.mouse.up();
	expect(await zoom()).toBe(0.2);
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([100, 100]);
	// The Win98 UI keeps upstream's.
	await page.evaluate(() => import("./src/theme.js").then((m) => { m.set_theme("classic.css"); }));
	await expect(page.locator(".tool.selected")).toBeVisible();
	await page.evaluate(async () => { (await import("./src/functions.js")).set_magnification(4); });
	await clickOnCanvas(page, [0.1, 0.1]);
	expect(await zoom()).toBe(1);
});

test("the Magnifier zooms smoothly, and quick clicks add up (D-056)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await toolButton(page, "Magnifier").click();
	await page.evaluate(() => {
		window.zooms = [];
		$(window).on("magnification-changed", () => { window.zooms.push(magnification); });
	});
	const box = await page.locator(".main-canvas").boundingBox();
	for (let i = 0; i < 3; i++) {
		await page.mouse.click(box.x + 200, box.y + 100);
	}
	await expect.poll(() => page.evaluate(() => Math.round(magnification * 1000) / 1000)).toBe(1.75);
	expect(await page.evaluate(() => window.zooms.length)).toBeGreaterThan(5);
});

test("icons: every one exists, color only in the toolbar, menus have theirs (D-057)", async ({ page }) => {
	const { readFileSync, readdirSync } = await import("node:fs");
	const sprite = readFileSync("app/images/just/icons.svg", "utf8");
	const ids = [...sprite.matchAll(/<symbol id="([^"]+)"/g)].map(([, id]) => id);
	expect(new Set(ids).size).toBe(ids.length);
	const code = readdirSync("app/src/just").map((file) => readFileSync(`app/src/just/${file}`, "utf8")).join("\n");
	// (An icon nobody uses is dead weight; a name without an icon shows nothing.)
	const used = (id) => code.includes(`"${id}"`) || code.includes(`#${id}`) || id.startsWith("align-"); // (`align-${align}`)
	expect(ids.filter((id) => !used(id))).toEqual([]);

	await openJust(page);
	const missing = () => page.evaluate((ids) => [...document.querySelectorAll(".just-icon use")]
		.map((use) => use.getAttribute("href").split("#")[1]).filter((id) => !ids.includes(id)), ids);
	expect(await missing()).toEqual([]);
	const ink = (locator) => locator.evaluate((element) => getComputedStyle(element).getPropertyValue("--just-ink-blue").trim());
	const crop = page.locator('.just-group-image [data-tooltip="Crop"]');
	await expect(crop).toBeDisabled();
	expect(await ink(crop)).toBe("");
	expect(await ink(page.locator('.just-group-image [data-tooltip="Rotate"]'))).not.toBe("");
	expect(await ink(page.locator('.just-menu-row [data-tooltip="Settings"]'))).toBe("");
	// File and Edit: every item; View: those without a check mark.
	const without_icon = async (menu) => {
		await page.locator(".just-menu-row .menu-button", { hasText: menu }).click();
		const names = await page.locator(".menu-popup:visible .menu-item").evaluateAll((items) => items.filter((item) => !item.querySelector(".just-icon")).map((item) => item.getAttribute("aria-label")));
		await page.keyboard.press("Escape");
		await page.keyboard.press("Escape");
		return names;
	};
	expect(await without_icon("File")).toEqual([]);
	expect(await without_icon("Edit")).toEqual([]);
	expect(await without_icon("View")).toEqual(["Rulers", "Gridlines", "Status bar", "Always show toolbar", "Automatically hide toolbar"]);
});

test("Magnifier: its levels from 10 % to 1000 %, and the same way back (D-061)", async ({ page }) => {
	await openJust(page);
	await toolButton(page, "Magnifier").click();
	const box = await page.locator(".canvas-area").boundingBox();
	const click = async (button) => {
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button });
		return page.evaluate(() => Math.round(magnification * 100));
	};
	for (const steps of [[10, 20, 30, 40, 50, 75, 100, 125, 150], [550, 575, 600, 650, 700], [950, 1000]]) {
		await page.evaluate(async (zoom) => { (await import("./src/functions.js")).set_magnification(zoom); }, steps[0] / 100);
		for (const expected of steps.slice(1)) {
			expect(await click("left")).toBe(expected);
		}
		for (const expected of steps.slice(0, -1).reverse()) {
			expect(await click("right")).toBe(expected);
		}
	}
});

test("Tools in Windows 11's order, what is picked is marked (D-059)", async ({ page }) => {
	await openJust(page);
	// By place, not by the order in the code.
	const rows = await page.locator(".just-tools-grid .just-button").evaluateAll((buttons) => {
		const rows = {};
		for (const button of buttons) {
			(rows[button.offsetTop] ??= []).push([button.offsetLeft, button.getAttribute("aria-label")]);
		}
		return Object.values(rows).map((row) => row.sort((a, b) => a[0] - b[0]).map(([, name]) => name));
	});
	expect(rows).toEqual([["Pencil", "Fill", "Text"], ["Eraser", "Color picker", "Magnifier"]]);
	const accent = await page.evaluate(() => {
		const probe = document.body.appendChild(document.createElement("i"));
		probe.style.color = getComputedStyle(document.querySelector(".just-toolbar")).getPropertyValue("--just-accent");
		const color = getComputedStyle(probe).color;
		probe.remove();
		return color;
	});
	for (const picked of [toolButton(page, "Fill"), page.locator('.just-shape[data-tooltip="Oval"]')]) {
		await picked.click();
		await expect(picked).toHaveCSS("border-top-color", accent);
	}
	// The Selection list tells which kind is on.
	const checked = async () => {
		await page.locator(".just-split-more").first().click();
		const names = await page.locator(".just-flyout:visible [role=menuitemradio][aria-checked=true] .just-flyout-label").allTextContents();
		await page.keyboard.press("Escape");
		return names;
	};
	expect(await checked()).toEqual(["Rectangle"]);
	await page.locator(".just-split-more").first().click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Free-form" }).click();
	expect(await checked()).toEqual(["Free-form"]);
	// Outline, Fill and Size: a picture of every choice, and no empty place for icons.
	await page.locator('.just-shape[data-tooltip="Rectangle"]').click();
	for (const [name, count] of [["Outline", 7], ["Fill", 7], ["Size", 4]]) {
		await page.locator(`.just-group-shapes [data-tooltip="${name}"]`).click();
		const list = page.locator(".just-flyout:visible");
		await expect(list.locator(".just-with-preview")).toHaveCount(count);
		await expect(list.locator(".just-icon-space")).toHaveCount(0);
		await page.keyboard.press("Escape");
	}
});

test("the Magnifier goes to the next level from between two (D-061)", async ({ page }) => {
	await openJust(page);
	await toolButton(page, "Magnifier").click();
	for (const [from, up, down] of [[0.825, 1, 0.75], [0.6, 0.75, 0.5], [0.373, 0.4, 0.3], [0.125, 0.2, 0.1], [5.9, 6, 5.75], [6.1, 6.5, 6]]) {
		for (const [button, expected] of [["left", up], ["right", down]]) {
			await page.evaluate(async (zoom) => { (await import("./src/functions.js")).set_magnification(zoom); }, from);
			const { x, y } = await page.evaluate(() => {
				const { left, top, width, height } = main_canvas.getBoundingClientRect();
				return { x: Math.max(left, 200) + Math.min(width, 100) / 2, y: Math.max(top, 300) + Math.min(height, 100) / 2 };
			});
			await page.mouse.click(x, y, { button });
			expect(await page.evaluate(() => magnification), `${from}, ${button} button`).toBe(expected);
		}
	}
});

for (const animation of ["on", "off"]) {
	test(`a list opened in a folded group appears at its button, animations ${animation} (D-056)`, async ({ page }) => {
		await page.setViewportSize({ width: 800, height: 700 });
		await openJust(page, "just-light.css", { animation });
		await page.locator(".just-group-shapes .just-group-collapsed").click();
		await page.locator(".just-shape").nth(3).click(); // (the three lists wait for a shape)
		await page.keyboard.press("Escape");
		for (const [group, name] of [["shapes", "Outline"], ["shapes", "Fill"], ["shapes", "Size"], ["image", "Rotate"], ["image", "Flip"]]) {
			await expect(page.locator(".just-flyout:visible")).toHaveCount(0);
			await page.locator(`.just-group-${group} .just-group-collapsed`).click();
			const button = page.locator(`.just-group-flyout [aria-haspopup="true"][aria-label="${name}"]`);
			await page.waitForTimeout(animation === "on" ? 350 : 0); // (the group's list slides in first)
			const { x, y, height } = await button.boundingBox();
			await button.click();
			const list = page.locator(".just-flyout:visible:not(.just-group-flyout)");
			await expect.poll(async () => {
				const box = await list.boundingBox();
				return box && [Math.round(box.x - x), Math.round(box.y - y - height)];
			}, name).toEqual([0, 4]);
			await page.keyboard.press("Escape");
		}
	});
}

test("Escape in a list: the focus goes back to its button only when it was in the list", async ({ page }) => {
	await openJust(page);
	// A text box is open and the list was opened with the mouse: the user goes on typing.
	await page.locator('.just-toolbar [aria-label="Text"]').click();
	const canvas = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(canvas.x + 60, canvas.y + 60);
	await page.mouse.down();
	await page.mouse.move(canvas.x + 260, canvas.y + 160, { steps: 3 });
	await page.mouse.up();
	await page.keyboard.type("a");
	const rotate = page.locator('.just-toolbar [aria-label="Rotate"]');
	await rotate.click();
	await expect(page.locator(".just-flyout:visible")).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(page.locator(".just-flyout:visible")).toHaveCount(0);
	await page.keyboard.type("b"); // (with the focus on the toolbar this key would pick Fill)
	await expect(page.locator(".textbox")).toContainText("ab");
	expect(await page.evaluate(() => selected_tool.id)).toBe("TOOL_TEXT");
	// Opened from the keyboard, the focus is in the list, and Escape brings it back.
	for (const more of [page.locator(".just-size .just-combo-more"), rotate]) {
		await more.focus();
		await page.keyboard.press("Enter");
		await expect(page.locator(".just-flyout:visible :focus")).toHaveCount(1);
		await page.keyboard.press("Escape");
		await expect(more).toBeFocused();
	}
});

test("a wider window takes a folded group's controls back at once (D-056)", async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 700 });
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	await page.locator(".just-group-tools .just-group-collapsed").click();
	await expect(page.locator(".just-group-flyout .just-group-body")).toHaveCount(1);
	await page.waitForTimeout(350);
	// Where the group after Tools glides from: its place in the narrow window, once.
	await page.evaluate(() => {
		window.glided = [];
		const { animate } = Element.prototype;
		Element.prototype.animate = function (keyframes, options) {
			if (this.classList.contains("just-group-brushes")) {
				window.glided.push(parseFloat(keyframes.transform[0].slice("translate(".length)));
			}
			return animate.call(this, keyframes, options);
		};
	});
	const left = () => page.evaluate(() => document.querySelector(".just-group-brushes").offsetLeft);
	const narrow = await left();
	await page.setViewportSize({ width: 1200, height: 700 });
	await page.waitForTimeout(500);
	expect(await page.evaluate(() => window.glided)).toEqual([narrow - await left()]);
	await expect(page.locator(".just-group-tools > .just-group-body")).toBeVisible();
	// Nothing folds between these two: nothing moves.
	await page.evaluate(() => { window.glided.length = 0; });
	await page.setViewportSize({ width: 1190, height: 700 });
	await page.waitForTimeout(200);
	expect(await page.evaluate(() => window.glided)).toEqual([]);
});

test("shapes start at 5 px; without outline and fill they are empty (D-059)", async ({ page }) => {
	await openJust(page);
	const steps = () => page.evaluate(() => undos.length);
	/** @param {string} list @param {string} choice */
	const choose = async (list, choice) => {
		await shapeOption(page, list).click();
		await page.locator(".just-flyout:visible .just-flyout-item", { hasText: choice }).click();
	};
	expect(await page.evaluate(() => stroke_size)).toBe(5);
	await toolbar(page).locator('.just-shape[data-tooltip="Rectangle"]').click();
	await choose("Fill", "No fill");
	await choose("Outline", "No outline");
	const style = () => page.evaluate(() => {
		const { stroke, fill } = get_tool_by_id("TOOL_ELLIPSE").$options;
		return { stroke, fill };
	});
	expect(await style()).toEqual({ stroke: false, fill: false });
	const before = await canvasSample(page);
	for (const shape of ["Rectangle", "Oval", "Rounded rectangle"]) {
		await toolbar(page).locator(`.just-shape[data-tooltip="${shape}"]`).click();
		await dragOnCanvas(page);
	}
	// A polygon shows its line while it is drawn, and leaves nothing either.
	await toolbar(page).locator('.just-shape[data-tooltip="Polygon"]').click();
	await dragOnCanvas(page);
	await clickOnCanvas(page, [0.2, 0.8]);
	expect(await page.evaluate(() => selected_tool.points.length)).toBeGreaterThan(2);
	await toolbar(page).locator('.just-shape[data-tooltip="Rectangle"]').click();
	expect(maxDifference(await canvasSample(page), before)).toBeLessThanOrEqual(2);
	expect(await steps()).toBe(0);
	// The Win98 UI has no such style: the outline is back there.
	await page.evaluate(() => import("./src/theme.js").then((m) => { m.set_theme("classic.css"); }));
	await expect(page.locator(".tool.selected")).toBeVisible();
	expect(await style()).toEqual({ stroke: true, fill: false });
});

test("the Color picker sets the selected color, and the tool before it comes back (D-059)", async ({ page }) => {
	await openJust(page);
	await page.evaluate(() => {
		main_ctx.fillStyle = "#ff0000";
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	});
	const colors = () => page.evaluate(() => [selected_colors.foreground, selected_colors.background].map((color) => {
		// (Brave's noise in what is read from a canvas: a channel may be off by one.)
		const [r, g, b] = color.startsWith("#") ? color.slice(1).match(/../g).map((hex) => parseInt(hex, 16)) : color.match(/\d+/g).map(Number);
		return r > 250 && g < 5 && b < 5 ? "red" : "other";
	}));
	const reset = () => page.evaluate(() => { selected_colors.foreground = "#0000ff"; selected_colors.background = "#00ff00"; });
	for (const [selected, mouse, expected] of [
		["Color 1", "left", ["red", "other"]], ["Color 1", "right", ["other", "red"]],
		["Color 2", "left", ["other", "red"]], ["Color 2", "right", ["red", "other"]],
	]) {
		await reset();
		await page.locator(".just-group-brushes .just-split-main").click();
		await toolbar(page).locator(`.just-color-slot[data-tooltip="${selected}"]`).click();
		await toolButton(page, "Color picker").click();
		await clickOnCanvas(page, [0.5, 0.5], { button: mouse });
		expect(await colors(), `${selected}, ${mouse} button`).toEqual(expected);
		expect(await toolId(page)).toBe("TOOL_BRUSH");
	}
});

test("the palette: the left button sets the selected color, the right one the other (D-059)", async ({ page }) => {
	await openJust(page);
	const red = page.locator('.just-color[data-tooltip="Red"]');
	const colors = () => page.evaluate(() => [selected_colors.foreground, selected_colors.background]);
	const pressed = page.locator('.just-color-slot[aria-pressed="true"]');
	const before = await colors();
	for (const [selected, mouse, slot] of [["Color 1", "left", 0], ["Color 1", "right", 1], ["Color 2", "left", 1], ["Color 2", "right", 0]]) {
		await page.evaluate(([foreground, background]) => { Object.assign(selected_colors, { foreground, background }); }, before);
		await page.locator(`.just-color-slot[data-tooltip="${selected}"]`).click();
		await red.click({ button: mouse });
		const expected = [...before];
		expected[slot] = "#ed1c24";
		expect(await colors(), `${selected}, ${mouse} button`).toEqual(expected);
		await expect(pressed).toHaveAttribute("data-tooltip", selected);
	}
	// Shift+F10 is the canvas menu, also with the focus on a color.
	await page.evaluate(([foreground, background]) => { Object.assign(selected_colors, { foreground, background }); }, before);
	await red.focus();
	await page.keyboard.press("Shift+F10");
	await expect(page.locator(".just-context-menu:visible")).toHaveCount(1);
	expect(await colors()).toEqual(before);
});

test("the canvas menu slides in every time (D-056)", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await expect(page.locator("html.just-animations")).toHaveCount(1);
	await page.locator(".just-group-selection .just-split-main").click();
	await page.evaluate(() => {
		window.slid = 0;
		document.addEventListener("animationstart", (event) => {
			if (event.animationName === "just-from-above" && event.target.closest(".just-context-menu")) {
				window.slid += 1;
			}
		});
	});
	for (let i = 1; i <= 3; i++) {
		// (Beside the menu that is open.)
		await clickOnCanvas(page, [0.8 - 0.2 * i, 0.4 - 0.1 * i], { button: "right" });
		await expect.poll(() => page.evaluate(() => window.slid)).toBe(i);
		await expect(page.locator(".just-context-menu:visible")).toHaveCount(1);
		await page.waitForTimeout(400);
	}
});

// Code review before 2.0.0.
test("Escape that closes Settings leaves a selection alone; one in a message leaves Settings open", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("Control+a");
	expect(await page.evaluate(() => selection !== null)).toBe(true);
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await page.keyboard.press("Escape");
	await expect(page.locator(".just-settings")).toBeHidden();
	expect(await page.evaluate(() => selection !== null)).toBe(true);
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	const language = page.locator(".just-settings .just-expander", { hasText: "Language" });
	await language.locator("summary").click();
	await language.getByText("Polski").click();
	await expect(page.locator(".window.message-box")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.locator(".window.message-box")).toHaveCount(0);
	await expect(page.locator(".just-settings")).toBeVisible();
});

test("sizes: exactly what was typed, also with a decimal comma", async ({ page }) => {
	await openJust(page);
	const size = () => page.evaluate(() => [main_canvas.width, main_canvas.height]);
	const field = (label) => page.locator("dialog[open]").getByLabel(label, { exact: true }).first();
	await page.evaluate(async () => { (await import("/src/functions.js")).resize_canvas_and_save_dimensions(800, 600); });
	await page.keyboard.press("Control+w");
	await page.evaluate(async () => { if (!document.querySelector("dialog[open]")) (await import("/src/functions.js")).image_stretch_and_skew(); });
	await page.locator("dialog[open]").getByText("Pixels").click();
	await field("Horizontal").fill("57");
	await page.locator("dialog[open]").getByText("OK").click();
	expect((await size())[0]).toBe(57);
	await page.evaluate(async () => { (await import("/src/functions.js")).resize_canvas_and_save_dimensions(800, 600); });
	await page.evaluate(async () => { (await import("/src/functions.js")).image_stretch_and_skew(); });
	await field("Horizontal").fill("12,5");
	await expect(field("Vertical")).toHaveValue("12.5");
	await page.locator("dialog[open]").getByText("OK").click();
	expect(await size()).toEqual([100, 75]);
	await page.evaluate(async () => { (await import("/src/functions.js")).image_attributes(); });
	await page.locator("dialog[open]").getByText("Centimeters").click();
	await page.locator("dialog[open] input[type=text]").first().fill("10,5");
	await page.locator("dialog[open]").getByText("OK").click();
	expect((await size())[0]).toBe(Math.round(10.5 * 96 / 2.54));
	const zoom = page.locator(".just-zoom-input");
	await zoom.fill("82,5");
	await zoom.press("Enter");
	expect(await page.evaluate(() => magnification)).toBeCloseTo(0.825, 5);
});

test("a shape style of the Win98 interface for one shape becomes the one Just shows", async ({ page }) => {
	await openApp(page);
	await page.evaluate(async () => {
		const { get_tool_by_id } = await import("/src/functions.js");
		Object.assign(get_tool_by_id("TOOL_ELLIPSE").$options, { stroke: false, fill: true });
		(await import("/src/theme.js")).set_theme("just-light.css");
	});
	await expect(page.locator(".just-toolbar")).toBeVisible();
	const styles = await page.evaluate(async () => {
		const { get_tool_by_id } = await import("/src/functions.js");
		return ["TOOL_RECTANGLE", "TOOL_ELLIPSE"].map((id) => [get_tool_by_id(id).$options.stroke, get_tool_by_id(id).$options.fill]);
	});
	expect(styles[1]).toEqual(styles[0]);
});

test.describe("a browser that knows only the region", () => {
	test.use({ locale: "pl-PL" });
	test("pl-PL without pl is Polish", async ({ page }) => {
		await page.addInitScript(() => { Object.defineProperty(navigator, "languages", { get: () => ["pl-PL"] }); });
		await openJust(page);
		await expect(page.locator(".just-menu-row")).toContainText("Plik");
	});
});
