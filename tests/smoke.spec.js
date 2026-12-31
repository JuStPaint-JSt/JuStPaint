// Smoke test (project rules, "Testing & quality"). Must pass before every commit.
// The network guard and console-error check run in every test (fixtures.js).
import zlib from "node:zlib";
import { test, expect } from "./fixtures.js";
import {
	canvasHash, canvasSample, clickOnCanvas, closeMenus, dragOnCanvas, maxDifference, menu, menuLabels, openApp, readAutosave,
	selectTool, waitForAutosave, windowTitles
} from "./helpers.js";

// Expected menu structure. Removing a feature = deleting its line here in the
// same commit, so this list documents what is left. State suffixes such as
// "(disabled)" are not compared (they depend on app state and the date).
const MENUS = {
	"File": ["New", "Open", "Save", "Save As", "Manage Storage", "Print Preview", "Page Setup", "Print", "Set As Wallpaper (Tiled)", "Set As Wallpaper (Centered)", "Recent File", "Exit"],
	"Edit": ["Undo", "Repeat", "History", "Cut", "Copy", "Paste", "Clear Selection", "Select All", "Copy To...", "Paste From..."],
	"View": ["Tool Box", "Color Box", "Status Bar", "Text Toolbar", "Zoom >", "View Bitmap", "Fullscreen"],
	"View > Zoom": ["Normal Size", "Large Size", "Zoom To Window", "Custom...", "Show Grid", "Show Thumbnail"],
	"Image": ["Flip/Rotate", "Stretch/Skew", "Invert Colors", "Attributes...", "Clear Image", "Draw Opaque"],
	"Colors": ["Edit Colors...", "Get Colors", "Save Colors"],
	"Help": ["About Paint"],
	"Extras": ["History", "Themes >", "Language >", "Manage Storage", "Project News", "Donate"],
	"Extras > Themes": ["System", "Classic Light", "Classic Dark", "Modern Light", "Modern Dark", "Just Light", "Just Dark"],
	"Extras > Language": ["English", "Polski"],
};

// Menu items of the v1 scope that open a dialog window -> expected title.
const DIALOGS = [
	[["File", "Save As"], "Save As"],
	[["File", "Manage Storage"], "Manage Storage"],
	[["Edit", "History"], "Document History"],
	[["View", "Zoom", "Custom..."], "Custom Zoom"],
	[["Image", "Flip/Rotate"], "Flip and Rotate"],
	[["Image", "Stretch/Skew"], "Stretch and Skew"],
	[["Image", "Attributes..."], "Attributes"],
	[["Colors", "Edit Colors..."], "Edit Colors"],
	[["Help", "About Paint"], "About JuStPaint"],
	[["Extras", "Project News"], "Project News"],
	[["Extras", "History"], "Document History"],
	[["Extras", "Manage Storage"], "Manage Storage"],
];

const THEMES = [
	["Classic Light", "classic.css"],
	["Classic Dark", "dark.css"],
	["Modern Light", "modern.css"],
	["Modern Dark", "modern-dark.css"],
];

const themeLoaded = (page) => page.evaluate(() =>
	getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").replace(/['"]+/g, "").trim());

const stripState = (labels) => labels.map((l) => l.replace(/ \(disabled\)$/, ""));

async function closeTopWindow(page) {
	await page.locator(".window:visible .window-close-button").last().click();
}

/** Puts a PNG of the given size on a synthetic clipboard and fires "paste". */
async function pasteImage(page, width, height) {
	await page.evaluate(async ([w, h]) => {
		const c = document.createElement("canvas");
		c.width = w;
		c.height = h;
		const ctx = c.getContext("2d");
		ctx.fillStyle = "#c00";
		ctx.fillRect(0, 0, w, h);
		ctx.fillStyle = "#00c";
		ctx.fillRect(0, 0, w / 2, h / 2);
		const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
		const dt = new DataTransfer();
		dt.items.add(new File([blob], "pasted.png", { type: "image/png" }));
		window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
	}, [width, height]);
}

/** Fires "paste" with the given text as text/plain (no image on the clipboard). */
async function pasteText(page, text) {
	await page.evaluate((t) => {
		const dt = new DataTransfer();
		dt.setData("text/plain", t);
		window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
	}, text);
}

const canvasSize = (page) => page.evaluate(() => [
	// eslint-disable-next-line no-undef
	main_canvas.width, main_canvas.height,
]);

test("app loads without console errors", async ({ page }) => {
	await openApp(page);
	await expect(page.locator(".menu-button")).toHaveCount(Object.keys(MENUS).filter((k) => !k.includes(" > ")).length);
	await expect(page.locator(".tool")).toHaveCount(16);
});

test("menu structure", async ({ page }) => {
	await openApp(page);
	for (const [path, expected] of Object.entries(MENUS)) {
		const popup = await menu(page, ...path.split(" > "));
		expect(stripState(await menuLabels(popup)), path).toEqual(expected);
		await closeMenus(page);
	}
});

test("dialogs open and close", async ({ page }) => {
	await openApp(page);
	for (const [path, title] of DIALOGS) {
		await menu(page, ...path);
		await expect(page.locator(".window:visible .window-title", { hasText: title }), path.join(" > ")).toBeVisible();
		await closeTopWindow(page);
		await expect(page.locator(".window:visible")).toHaveCount(0);
	}
});

test("View Bitmap chosen with the keyboard stays open (D-032)", async ({ page }) => {
	await openApp(page);
	await page.keyboard.press("Alt+v");
	await expect(page.locator(".menu-button[aria-expanded=true]")).toHaveText("View");
	await page.keyboard.press("v");
	// WHY wait: the bug closed the view within the same keydown, and
	// requestFullscreen() then rejected a moment later.
	await page.waitForTimeout(500);
	await expect(page.locator(".bitmap-view")).toHaveCount(1);
	await page.keyboard.press("x");
	await expect(page.locator(".bitmap-view")).toHaveCount(0);
});

test("View Bitmap closed before full screen is granted: no error", async ({ page }) => {
	await openApp(page);
	// The flake of the Just F11 test: a second key closed the view before
	// the browser granted full screen; requestFullscreen() then rejected
	// ("Element is not connected") and the app showed an internal error.
	// The fixture fails the test on any console error.
	await page.evaluate(async () => {
		const { view_bitmap } = await import("/src/functions.js");
		view_bitmap();
		// What closing does (cleanup removes the element), before the
		// browser has answered the full screen request.
		document.querySelector(".bitmap-view").remove();
	});
	await page.waitForTimeout(500);
	await expect(page.locator(".window:visible")).toHaveCount(0);
});

test("Image > Attributes refuses a size under 1 px (D-032)", async ({ page }) => {
	await openApp(page);
	const size0 = await canvasSize(page);
	await menu(page, "Image", "Attributes...");
	const attributes = page.locator(".window:visible").last();
	const [width, height] = [0, 1].map((i) => attributes.locator("input[type=number]").nth(i));
	const msgbox = page.locator(".window:visible", { hasText: "Please enter a positive integer." });
	for (const [w, h] of [["0", "200"], ["300", ""], ["-5", "200"]]) {
		await width.fill(w);
		await height.fill(h);
		await attributes.locator("button", { hasText: "OK" }).click();
		await expect(msgbox).toHaveCount(1);
		await msgbox.locator("button", { hasText: "OK" }).click();
		await expect(msgbox).toHaveCount(0);
		await expect(attributes).toBeVisible();
		expect(await canvasSize(page)).toEqual(size0);
	}
	await width.fill("300");
	await height.fill("200");
	await attributes.locator("button", { hasText: "OK" }).click();
	await expect.poll(() => canvasSize(page)).toEqual([300, 200]);
	await expect(attributes).toBeHidden();
});

test("Ctrl+wheel zooms at the cursor, not the page (D-032)", async ({ page }) => {
	await openApp(page);
	const box = await page.locator(".main-canvas").boundingBox();
	const [x, y] = [box.x + box.width * 0.75, box.y + box.height * 0.6];
	// Canvas pixel under the mouse; it must stay under the mouse after zooming.
	const state = () => page.evaluate(([cx, cy]) => {
		// eslint-disable-next-line no-undef
		const rect = main_canvas.getBoundingClientRect();
		// eslint-disable-next-line no-undef
		const m = magnification;
		return { m, px: (cx - rect.left) / m, py: (cy - rect.top) / m, dpr: devicePixelRatio };
	}, [x, y]);
	const ctrlWheel = async (deltaY) => {
		await page.keyboard.down("Control");
		await page.mouse.wheel(0, deltaY);
		await page.keyboard.up("Control");
	};
	const start = await state();
	expect(start.m).toBe(1);
	await page.mouse.move(x, y);
	await ctrlWheel(-100);
	await expect.poll(async () => (await state()).m).toBeGreaterThan(1);
	// WHY two steps: while the whole picture fits in the window there is
	// nothing to scroll, so the zoom grows from the top-left corner (upstream,
	// same as Alt+wheel); the anchor holds once the picture overflows.
	const first = await state();
	await ctrlWheel(-100);
	await expect.poll(async () => (await state()).m).toBeGreaterThan(first.m);
	const second = await state();
	expect(second.dpr).toBe(start.dpr); // the browser did not zoom the page
	expect(Math.abs(second.px - first.px)).toBeLessThan(1);
	expect(Math.abs(second.py - first.py)).toBeLessThan(1);
	await ctrlWheel(100);
	await expect.poll(async () => (await state()).m).toBeLessThan(second.m);
});

test("menus show the real Win98 shortcuts only in an app window (D-032)", async ({ page }) => {
	const LABELS = ["New", "Exit", "Tool Box", "Normal Size", "Large Size", "Flip/Rotate", "Stretch/Skew", "Clear Image"];
	const TAB = ["Ctrl+Alt+N", "", "", "", "", "Ctrl+Alt+R", "Ctrl+Alt+W", ""];
	const APP = ["Ctrl+N", "Alt+F4", "Ctrl+T", "Ctrl+PgUp", "Ctrl+PgDn", "Ctrl+R", "Ctrl+W", "Ctrl+Shift+N"];
	const shortcuts = () => Promise.all(LABELS.map(async (label) =>
		(await page.locator(`.menu-item[aria-label="${label}"]`).first().locator(".menu-item-shortcut").textContent()).trim()));
	await openApp(page);
	expect(await shortcuts()).toEqual(TAB);

	// An installed app window: display-mode is standalone (manifest). The fake
	// query can be flipped, as when Chromium moves the open page between a tab
	// and the app window ("Open in ...").
	await page.addInitScript(() => {
		const real = window.matchMedia.bind(window);
		const fake = Object.assign(new EventTarget(), { media: "(display-mode: standalone)", standalone: true });
		Object.defineProperty(fake, "matches", { get: () => fake.standalone });
		window.set_standalone = (value) => {
			fake.standalone = value;
			fake.dispatchEvent(new Event("change"));
		};
		window.matchMedia = (q) => q === fake.media ? /** @type {MediaQueryList} */ (/** @type {unknown} */ (fake)) : real(q);
	});
	await openApp(page);
	expect(await shortcuts()).toEqual(APP);
	// The real shortcuts work (the browser does not take them in an app window).
	await page.locator(".main-canvas").click({ position: { x: 5, y: 5 } });
	await page.keyboard.press("Control+w");
	await expect(page.locator(".window:visible .window-title")).toHaveText(["Stretch and Skew"]);
	// In a text field they must not reach the browser (close / reload / new window).
	const prevented = (key) => page.evaluate((k) => {
		const input = document.body.appendChild(document.createElement("input"));
		const event = new KeyboardEvent("keydown", { key: k, ctrlKey: true, bubbles: true, cancelable: true });
		input.dispatchEvent(event);
		input.remove();
		return event.defaultPrevented;
	}, key);
	expect(await Promise.all(["w", "r", "n", "t", "a"].map(prevented))).toEqual([true, true, true, true, false]);
	await closeTopWindow(page);

	// eslint-disable-next-line no-undef
	await page.evaluate(() => set_standalone(false));
	expect(await shortcuts()).toEqual(TAB);
	expect(await page.locator('.menu-item[aria-label="Stretch/Skew"]').first().getAttribute("aria-keyshortcuts")).toBe("Control+Alt+W");
	expect(await prevented("w")).toBe(false); // a tab: the browser's Ctrl+W, as before
	// eslint-disable-next-line no-undef
	await page.evaluate(() => set_standalone(true));
	expect(await shortcuts()).toEqual(APP);
});

test("print items call print()", async ({ page }) => {
	await openApp(page);
	// WHY: a real print dialog would block; only the wiring is tested here.
	await page.evaluate(() => {
		window.__prints = 0;
		window.print = () => { window.__prints += 1; };
	});
	for (const item of ["Print Preview", "Page Setup", "Print"]) {
		await menu(page, "File", item);
	}
	expect(await page.evaluate(() => window.__prints)).toBe(3);
});

test("File > Exit only calls window.close() (D-023 Q5)", async ({ page }) => {
	await openApp(page);
	const url = page.url();
	await page.evaluate(() => {
		window.__closes = 0;
		window.close = () => { window.__closes += 1; };
	});
	await menu(page, "File", "Exit");
	await expect.poll(() => page.evaluate(() => window.__closes)).toBe(1);
	expect(page.url()).toBe(url);
});

test("About: JuStPaint branding, external links without referrer, local documents (D-017, D-038)", async ({ page }) => {
	const icons = [];
	page.on("request", (request) => { if (request.url().endsWith("/128x128.png")) icons.push(request.url()); });
	await openApp(page);
	expect(icons).toEqual([]); // (a hidden picture loads, too, unless it is lazy)
	await menu(page, "Help", "About Paint");
	const about = page.locator("#about-paint");
	await expect(about).toBeVisible();
	await expect.poll(() => about.locator("img").evaluate((/** @type {HTMLImageElement} */ img) => img.naturalWidth)).toBe(128);
	await expect(about.locator("#jspaint-project-name")).toHaveText("JuStPaint");
	await expect(about.locator("#jspaint-version")).toHaveText("Version 3.3.0");
	await expect(about).toContainText("JSt - JS Paint without the Pain. Just Paint!");
	await expect(about).not.toContainText("on every system"); // (D-069 Am. 1)
	await expect(about).toContainText("Made by WiN");
	await expect(about).toContainText("HUGE and special thanks to Isaiah Odhner for his amazing work on JS Paint!");
	// External links open only on a click, in a new tab, and leak no referrer.
	const external = about.locator('a[href^="http"], a[href^="mailto:"], a[href^="//"]');
	expect((await external.evaluateAll((links) => links.map((a) => a.getAttribute("href")))).sort()).toEqual([
		"https://github.com/1j01/jspaint",
		"https://github.com/JuStPaint-JSt/JuStPaint",
		"https://github.com/JuStPaint-JSt/JuStPaint/issues",
		"https://github.com/WszystkoiNic",
		"https://github.com/sponsors/WszystkoiNic",
		"https://isaiahodhner.io/",
	]);
	for (const link of await external.all()) {
		await expect(link).toHaveAttribute("rel", "noopener noreferrer");
		await expect(link).toHaveAttribute("target", "_blank");
	}
	await expect(about.locator("a", { hasText: "Donate" })).toHaveAttribute("href", "https://github.com/sponsors/WszystkoiNic"); // (D-103)
	const documents = [["MIT License", "Isaiah Odhner"], ["GPL-3.0", "GNU GENERAL PUBLIC LICENSE"], ["Libraries", "Photopea"], ["Privacy Policy", "JuStPaint - Privacy Policy"]];
	for (const [label, text] of documents) {
		const href = await about.locator(`a:text("${label}")`).evaluate((a) => a.href);
		const doc = await page.request.get(href);
		expect(doc.ok()).toBe(true);
		expect(await doc.text()).toContain(text);
	}
	// D-030 (audit A4): every library in lib/ has its notice.
	const notices = await (await page.request.get("THIRD-PARTY-NOTICES.txt")).text();
	const { readdirSync, statSync } = await import("node:fs");
	for (const name of readdirSync("app/lib")) {
		const file = `lib/${name}${statSync(`app/lib/${name}`).isDirectory() ? "/" : ""}`;
		expect(notices, file).toContain(file);
	}
});

test("Project News: every release; NEW shows the latest until News is opened (D-042)", async ({ page }) => {
	await openApp(page);
	const indicator = page.locator(".status-area .news-indicator");
	await expect(indicator).toHaveText("Version 3.3.0");
	// The newest entry matches the About version; one entry per release.
	expect(await page.locator("#news .news-entry").evaluateAll((entries) => entries.map((e) => e.getAttribute("data-version"))))
		.toEqual(["3.3.0", "3.2.0", "3.1.0", "3.0.0", "2.5.0", "2.2.0", "2.1.0", "2.0.0", "1.8.0", "1.7.0", "1.6.0", "1.5.0", "1.0.0"]);
	await indicator.click();
	await expect(page.locator(".window:visible .window-title", { hasText: "Project News" })).toBeVisible();
	await expect(page.locator(".news-entry").last().locator("h1")).toHaveText("Version 1.0.0 - Just Paint!");
	await expect(indicator).toHaveCount(0);
	await page.reload();
	await expect(page.locator(".main-canvas")).toBeVisible();
	await expect(page.locator(".status-area")).toBeVisible();
	await expect(indicator).toHaveCount(0);
	// An update: "seen" holds an older version, so NEW shows again; opening
	// News from the menu clears it too.
	await page.evaluate(() => { localStorage["jspaint latest news seen"] = "1.7.0"; });
	await page.reload();
	await expect(indicator).toBeVisible();
	await menu(page, "Extras", "Project News");
	await expect(indicator).toHaveCount(0);
	expect(await page.evaluate(() => localStorage["jspaint latest news seen"])).toBe("3.3.0");
});

test("Extras > Donate opens GitHub Sponsors, only on a click (D-103)", async ({ page }) => {
	await openApp(page);
	await page.evaluate(() => {
		window.__opened = [];
		window.open = (...args) => { window.__opened.push(args); return null; };
	});
	await menu(page, "Extras", "Donate");
	expect(await page.evaluate(() => window.__opened)).toEqual([["https://github.com/sponsors/WszystkoiNic", "_blank", "noopener,noreferrer"]]);
});

test("manifest and page carry the JuStPaint name (D-017)", async ({ page }) => {
	await openApp(page);
	const manifest = await (await page.request.get("manifest.webmanifest")).json();
	expect(manifest.name).toBe("JuStPaint");
	expect(manifest.short_name).toBe("JSt");
	expect(await page.locator("noscript").textContent()).toContain("JuStPaint");
});

test("Help Topics is gone, History icons still load (D-025)", async ({ page }) => {
	await openApp(page);
	const windowsBefore = await page.locator(".window:visible").count();
	// F1 stays swallowed, so the browser does not open its own help page.
	await page.evaluate(() => window.addEventListener("keydown", (e) => {
		if (e.key === "F1") window.__f1Prevented = e.defaultPrevented;
	}));
	await page.keyboard.press("F1");
	expect(await page.evaluate(() => window.__f1Prevented)).toBe(true);
	await expect(page.locator(".window:visible")).toHaveCount(windowsBefore);
	await expect(page.locator(".status-text")).toHaveText("");

	// The History window shows the help/p_*.png|gif icons kept by D-025.
	await selectTool(page, "Pencil");
	await dragOnCanvas(page);
	await menu(page, "Edit", "History");
	const icons = page.locator(".history-entry img");
	await expect(icons.first()).toBeVisible();
	await expect.poll(() => icons.evaluateAll((imgs) => imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src)))
		.toEqual([]);
});

test.describe("every tool works on the canvas", () => {
	const DRAG_TOOLS = ["Pencil", "Brush", "Airbrush", "Line", "Rectangle", "Ellipse", "Rounded Rectangle"];
	for (const tool of DRAG_TOOLS) {
		test(tool, async ({ page }) => {
			await openApp(page);
			const before = await canvasHash(page);
			await selectTool(page, tool);
			await dragOnCanvas(page);
			expect(await canvasHash(page)).not.toBe(before);
		});
	}

	test("Curve", async ({ page }) => {
		await openApp(page);
		const before = await canvasHash(page);
		await selectTool(page, "Curve");
		await dragOnCanvas(page, [0.2, 0.5], [0.8, 0.5]);
		await dragOnCanvas(page, [0.4, 0.5], [0.4, 0.2]);
		await dragOnCanvas(page, [0.6, 0.5], [0.6, 0.8]);
		expect(await canvasHash(page)).not.toBe(before);
	});

	test("Polygon", async ({ page }) => {
		await openApp(page);
		const before = await canvasHash(page);
		await selectTool(page, "Polygon");
		await dragOnCanvas(page, [0.2, 0.2], [0.6, 0.2]);
		await clickOnCanvas(page, [0.5, 0.7]);
		await clickOnCanvas(page, [0.2, 0.6], { clickCount: 2 });
		expect(await canvasHash(page)).not.toBe(before);
	});

	test("Fill With Color and Eraser/Color Eraser", async ({ page }) => {
		await openApp(page);
		const blank = await canvasHash(page);
		await selectTool(page, "Fill With Color");
		await clickOnCanvas(page, [0.5, 0.5]);
		const filled = await canvasHash(page);
		expect(filled).not.toBe(blank);
		await selectTool(page, "Eraser/Color Eraser");
		await dragOnCanvas(page);
		expect(await canvasHash(page)).not.toBe(filled);
	});

	test("Text", async ({ page }) => {
		await openApp(page);
		const before = await canvasHash(page);
		await selectTool(page, "Text");
		await dragOnCanvas(page, [0.1, 0.1], [0.6, 0.5]);
		await page.keyboard.type("Hello");
		await selectTool(page, "Pencil"); // commits the textbox
		expect(await canvasHash(page)).not.toBe(before);
	});

	test("Pick Color", async ({ page }) => {
		await openApp(page);
		// eslint-disable-next-line no-undef
		const color = () => page.evaluate(() => selected_colors.foreground);
		const before = await color();
		await selectTool(page, "Pick Color");
		await clickOnCanvas(page, [0.5, 0.5]); // blank canvas is white, default foreground is black
		expect(await color()).not.toBe(before);
	});

	test("Magnifier", async ({ page }) => {
		await openApp(page);
		// eslint-disable-next-line no-undef
		const zoom = () => page.evaluate(() => magnification);
		expect(await zoom()).toBe(1);
		await selectTool(page, "Magnifier");
		await clickOnCanvas(page, [0.5, 0.5]);
		expect(await zoom()).toBeGreaterThan(1);
	});

	for (const tool of ["Select", "Free-Form Select"]) {
		test(tool, async ({ page }) => {
			await openApp(page);
			await selectTool(page, tool);
			await dragOnCanvas(page, [0.2, 0.2], [0.6, 0.6]);
			// eslint-disable-next-line no-undef
			expect(await page.evaluate(() => Boolean(selection))).toBe(true);
		});
	}
});

test("paste an image, select + crop, rotate, save", async ({ page }) => {
	await openApp(page);
	const [w0, h0] = await canvasSize(page);

	// Paste a picture larger than the canvas -> "enlarge?" prompt -> Yes.
	await pasteImage(page, w0 + 100, h0 + 50);
	await page.locator(".window:visible button", { hasText: "Yes" }).click();
	await expect.poll(() => canvasSize(page)).toEqual([w0 + 100, h0 + 50]);
	await selectTool(page, "Pencil"); // finalizes the pasted selection

	// Select a region, then crop the canvas (MS Paint way: Image > Attributes).
	await selectTool(page, "Select");
	await dragOnCanvas(page, [0.05, 0.05], [0.4, 0.4]);
	// eslint-disable-next-line no-undef
	expect(await page.evaluate(() => Boolean(selection))).toBe(true);
	await menu(page, "Image", "Attributes...");
	const attributes = page.locator(".window:visible").last();
	await attributes.locator("input[type=number]").nth(0).fill("300");
	await attributes.locator("input[type=number]").nth(1).fill("200");
	await attributes.locator("button", { hasText: "OK" }).click();
	await expect.poll(() => canvasSize(page)).toEqual([300, 200]);

	// Rotate 90 degrees.
	await selectTool(page, "Pencil"); // deselects, so the whole image rotates
	await menu(page, "Image", "Flip/Rotate");
	const flip = page.locator(".window:visible").last();
	// WHY: 98.css hides the native radio inputs; users click the labels.
	await flip.locator("label[for=rotate-by-angle]").click();
	await flip.locator("label[for=rotate-90]").click();
	await flip.locator("button", { hasText: "OK" }).click();
	await expect.poll(() => canvasSize(page)).toEqual([200, 300]);

	// Save (Brave has no File System Access API by default -> download).
	await menu(page, "File", "Save As");
	const saveAs = page.locator(".window:visible").last();
	await saveAs.locator("input[type=text]").fill("smoke-test");
	const downloadPromise = page.waitForEvent("download");
	await saveAs.locator("button", { hasText: "Save" }).click();
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toBe("smoke-test.png");
	const stream = await download.createReadStream();
	const chunks = [];
	for await (const chunk of stream) chunks.push(chunk);
	const bytes = Buffer.concat(chunks);
	expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
});

test("the four themes switch", async ({ page }) => {
	await openApp(page);
	for (const [label, file] of THEMES) {
		await menu(page, "Extras", "Themes", label);
		await expect.poll(() => themeLoaded(page), label).toBe(file);
	}
	// The choice persists across a reload (Classic Light: not the default).
	await menu(page, "Extras", "Themes", "Classic Light");
	await page.reload();
	await expect.poll(() => themeLoaded(page)).toBe("classic.css");
});

test("System follows the system setting live; a chosen theme does not (D-032)", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await openApp(page);
	await expect.poll(() => themeLoaded(page)).toBe("modern.css");
	await menu(page, "Extras", "Themes", "Classic Dark");
	await expect.poll(() => themeLoaded(page)).toBe("dark.css");
	await page.emulateMedia({ colorScheme: "dark" });
	await page.waitForTimeout(200);
	expect(await themeLoaded(page)).toBe("dark.css");
	// (From a Classic theme: with the Classic ones, D-092.)
	await menu(page, "Extras", "Themes", "System");
	await expect.poll(() => themeLoaded(page)).toBe("dark.css");
	await page.emulateMedia({ colorScheme: "light" });
	await expect.poll(() => themeLoaded(page)).toBe("classic.css");
	// The choice is "system", not the stylesheet it resolved to.
	await page.reload();
	await page.emulateMedia({ colorScheme: "dark" });
	await expect.poll(() => themeLoaded(page)).toBe("dark.css");
});

test("a system light/dark switch keeps an edited palette (D-032)", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await openApp(page);
	// eslint-disable-next-line no-undef
	await page.evaluate(() => { palette = ["rgb(1, 2, 3)", ...palette.slice(1)]; });
	await page.emulateMedia({ colorScheme: "dark" });
	await expect.poll(() => themeLoaded(page)).toBe("modern-dark.css");
	await page.waitForTimeout(200);
	// eslint-disable-next-line no-undef
	expect(await page.evaluate(() => palette[0])).toBe("rgb(1, 2, 3)");
	// Choosing a theme by hand still resets it, as upstream does.
	await menu(page, "Extras", "Themes", "Classic Light");
	// eslint-disable-next-line no-undef
	await expect.poll(() => page.evaluate(() => palette[0])).not.toBe("rgb(1, 2, 3)");
});

test("reload restores the autosave", async ({ page }) => {
	await openApp(page);
	const blank = await canvasSample(page);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await selectTool(page, "Fill With Color");
	await clickOnCanvas(page, [0.35, 0.35]); // a big black area, so the sample sees it
	const drawn = await canvasSample(page);
	expect(maxDifference(drawn, blank)).toBeGreaterThan(200);
	await expect(page).toHaveURL(/#local:/);
	// WHY: LocalSession stores the blank canvas at start and then saves on a
	// debounce; wait until the stored image equals the drawn canvas.
	await waitForAutosave(page);
	await page.reload();
	await openApp(page, new URL(page.url()).hash);
	await expect.poll(async () => maxDifference(await canvasSample(page), drawn)).toBeLessThanOrEqual(2);
	await expect(page.locator(".window:visible")).toHaveCount(0);
	expect(await windowTitles(page)).toEqual([]);
});

// Q53 note: a selection cuts its pixels out of the canvas when it is made,
// and the autosave stored the canvas with that hole: a reload lost the
// selected part, with no undo step. The picture is stored as it is shown.
test("a reload keeps what is selected", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await selectTool(page, "Fill With Color");
	await clickOnCanvas(page, [0.35, 0.35]);
	const drawn = await canvasSample(page);
	await waitForAutosave(page);
	for (const tool of ["Free-Form Select", "Select"]) {
		// WHY count the writes: the stored picture is the same before and
		// after the selection when all is well.
		await page.evaluate(() => {
			const put = IDBObjectStore.prototype.put;
			window.autosave_writes = 0;
			IDBObjectStore.prototype.put = function (...args) {
				const request = put.apply(this, args);
				request.addEventListener("success", () => { window.autosave_writes += 1; });
				return request;
			};
		});
		await selectTool(page, tool);
		const box = await page.locator(".main-canvas").boundingBox();
		await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.3, { steps: 5 });
		await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45, { steps: 5 });
		await page.mouse.up();
		// The selection's hole is in the canvas (color 2), not in the picture.
		expect(maxDifference(await canvasSample(page), drawn)).toBeGreaterThan(200);
		await expect.poll(() => page.evaluate(() => window.autosave_writes), { timeout: 5000 }).toBeGreaterThan(0);
		await page.reload();
		await openApp(page, new URL(page.url()).hash);
		await expect.poll(async () => maxDifference(await canvasSample(page), drawn)).toBeLessThanOrEqual(2);
	}
});

// D-035 amendment: the autosave reads the whole canvas back, which froze the
// next stroke on big pictures; it waits until no pointer is down and nothing
// changed for a second, and saves at once when the app is hidden.
test("the autosave waits while drawing and saves at once when hidden", async ({ page }) => {
	// WHY the log, not the stored image: `toBlob` encodes in idle time, so
	// the stored image can arrive later than the save starts.
	let saves = 0;
	page.on("console", (message) => {
		if (message.text().startsWith("Saving image to storage")) saves += 1;
	});
	await openApp(page);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await waitForAutosave(page);
	const before = saves;
	// A change, then at once a stroke held down for longer than the quiet
	// time: nothing is saved while the pointer is down.
	await selectTool(page, "Fill With Color");
	await clickOnCanvas(page, [0.35, 0.35]);
	await selectTool(page, "Pencil");
	const box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(box.x + 10, box.y + 10);
	await page.mouse.down();
	await page.mouse.move(box.x + 60, box.y + 40, { steps: 5 });
	await page.waitForTimeout(1500);
	expect(saves).toBe(before);
	await page.mouse.up();
	// Hidden right after the stroke, before the quiet time is over: saved now.
	await page.evaluate(() => {
		Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect.poll(() => saves, { timeout: 500, intervals: [25] }).toBe(before + 1);
	await waitForAutosave(page);
});

// D-035 amendment (Q46): the blank check and the PNG encoding read the whole
// picture back (~190 ms on 3000x2000); they run in a Worker, and without
// Worker/OffscreenCanvas the old way still saves.
for (const worker of ["yes", "none", "fails to load", "fails on a job"]) {
	test(`the autosave reads no pixels on the main thread (Worker: ${worker})`, async ({ page }) => {
		if (worker === "none") {
			await page.addInitScript(() => { delete window.Worker; });
		} else if (worker === "fails to load") {
			// (A missing script: a route would not see it behind the Service Worker.)
			await page.addInitScript(() => {
				const RealWorker = Worker;
				window.Worker = class extends RealWorker {
					constructor(url, options) { super(`${url}-missing`, options); }
				};
			});
		} else if (worker === "fails on a job") {
			// (As a Worker without OffscreenCanvas 2D: every job reports an error.)
			await page.addInitScript(() => {
				const RealWorker = Worker;
				window.Worker = class extends RealWorker {
					postMessage(message) {
						setTimeout(() => { this.onmessage({ data: { id: message.id, error: "test" } }); });
					}
				};
			});
		}
		// (Counts only the reads of sessions.js: waitForAutosave reads the canvas too.)
		await page.addInitScript(() => {
			window.__main_reads = 0;
			const from_sessions = () => /sessions\.js/.test(new Error().stack);
			const getImageData = CanvasRenderingContext2D.prototype.getImageData;
			CanvasRenderingContext2D.prototype.getImageData = function (...args) {
				if (args[2] === this.canvas.width && from_sessions()) window.__main_reads++;
				return getImageData.apply(this, args);
			};
			const toBlob = HTMLCanvasElement.prototype.toBlob;
			HTMLCanvasElement.prototype.toBlob = function (...args) {
				if (from_sessions()) window.__main_reads++;
				return toBlob.apply(this, args);
			};
		});
		await openApp(page);
		await selectTool(page, "Rectangle");
		await dragOnCanvas(page);
		await waitForAutosave(page);
		const reads = await page.evaluate(() => window.__main_reads);
		if (worker === "yes") {
			expect(reads).toBe(0);
		} else {
			expect(reads).toBeGreaterThan(0);
		}
	});
}

// Q46 (D-037 plan b): the mask tools keep their stroke mask between strokes
// (upstream resized a picture-sized mask twice per stroke) and commit only the
// part drawn on. Each later stroke sizes one picture-sized canvas: the history
// copy. The pixels: a stroke never repaints an earlier one.
test("mask tools reuse their mask and commit only the stroke", async ({ page }) => {
	await openApp(page);
	await page.evaluate(() => {
		window.__picture_sized = 0;
		const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
		Object.defineProperty(HTMLCanvasElement.prototype, "width", {
			...width,
			set(value) {
				// eslint-disable-next-line no-undef
				if (value === main_canvas.width && !this.classList.contains("main-canvas")) window.__picture_sized++;
				width.set.call(this, value);
			},
		});
	});
	const pixel = (at) => page.evaluate(([fx, fy]) => {
		/* eslint-disable no-undef */
		const x = Math.round(main_canvas.width * fx);
		const y = Math.round(main_canvas.height * fy);
		return [...main_ctx.getImageData(x, y, 1, 1).data];
		/* eslint-enable no-undef */
	}, at);
	for (const tool of ["Pencil", "Brush", "Eraser/Color Eraser", "Airbrush"]) {
		await selectTool(page, tool);
		await dragOnCanvas(page, [0.1, 0.1], [0.12, 0.9]);
		const sized = await page.evaluate(() => window.__picture_sized);
		await dragOnCanvas(page, [0.3, 0.1], [0.32, 0.9]);
		await dragOnCanvas(page, [0.5, 0.1], [0.52, 0.9]);
		expect(await page.evaluate(() => window.__picture_sized) - sized, tool).toBeLessThanOrEqual(2);
	}
	// Black stroke, then a red one elsewhere: the black one stays black.
	// (Within 2 per channel: Brave's farbling.)
	const near = async (at, rgba) => {
		const got = await pixel(at);
		expect(Math.max(...got.map((v, i) => Math.abs(v - rgba[i]))), `${got} vs ${rgba}`).toBeLessThanOrEqual(2);
	};
	await selectTool(page, "Brush");
	await dragOnCanvas(page, [0.7, 0.2], [0.7, 0.8]);
	await page.evaluate(() => {
		// eslint-disable-next-line no-undef
		selected_colors.foreground = "rgb(255, 0, 0)";
	});
	await dragOnCanvas(page, [0.9, 0.2], [0.9, 0.8]);
	await near([0.7, 0.5], [0, 0, 0, 255]);
	await near([0.9, 0.5], [255, 0, 0, 255]);
	// Undo takes back only the red stroke.
	await page.keyboard.press("Control+z");
	await near([0.9, 0.5], [255, 255, 255, 255]);
	await near([0.7, 0.5], [0, 0, 0, 255]);
});

// Review of the Q46 masks: a fast move from off the picture commits the
// whole line; a stroke cut short by a tool switch stays gone; a size key
// with a tool picked during a stroke throws nothing.
test("mask tools: lines from off the picture, strokes cut by a tool switch", async ({ page }) => {
	const errors = [];
	page.on("pageerror", (error) => { errors.push(String(error)); });
	await openApp(page);
	const pixel = (x, y) => page.evaluate(([px, py]) => [...main_ctx.getImageData(px, py, 1, 1).data], [x, y]); // eslint-disable-line no-undef
	const dark = async (x, y) => (await pixel(x, y))[0] < 128;
	await selectTool(page, "Brush");
	const box = await page.locator(".main-canvas").boundingBox();
	const scale = box.width / await page.evaluate(() => main_canvas.width); // eslint-disable-line no-undef
	const at = (x, y) => [box.x + x * scale, box.y + y * scale];
	// Off the top, round the corner, then one move back in, diagonally: the
	// line crosses the corner, far from where the stroke went before.
	await page.mouse.move(...at(100, 10));
	await page.mouse.down();
	await page.mouse.move(...at(100, -50), { steps: 3 });
	await page.mouse.move(...at(-50, -50), { steps: 3 });
	await page.mouse.move(...at(60, 60));
	await page.mouse.up();
	expect([await dark(10, 10), await dark(30, 30), await dark(60, 60)]).toEqual([true, true, true]);

	// Eraser across the first line; the Brush picked before the release: that ends the stroke, which stays (D-084).
	await selectTool(page, "Eraser/Color Eraser");
	await page.mouse.move(...at(90, 2));
	await page.mouse.down();
	await page.mouse.move(...at(110, 2), { steps: 4 });
	await page.evaluate(async () => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_BRUSH"));
	});
	await page.keyboard.press("+"); // repaints the selected tools during the stroke
	await page.mouse.up();
	expect(await dark(100, 2)).toBe(false);
	await page.keyboard.press("Control+z");
	expect(await dark(100, 2)).toBe(true);
	// The Eraser again, elsewhere: the first erase does not come back.
	await selectTool(page, "Eraser/Color Eraser");
	await page.mouse.move(...at(140, 80));
	await page.mouse.down();
	await page.mouse.move(...at(140, 100), { steps: 2 });
	await page.mouse.up();
	expect(await dark(100, 5)).toBe(true);
	expect(errors).toEqual([]);
});

// Extra autosave coverage before R01/R02 touch sessions.js (AUDIT 10.3).
test("Manage Storage lists the autosave and removes it", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await waitForAutosave(page);
	await menu(page, "File", "Manage Storage");
	const $manager = page.locator(".storage-manager");
	const rows = $manager.locator("tr");
	await expect(rows).toHaveCount(1);
	await expect(rows.locator("img.thumbnail-img")).toHaveJSProperty("complete", true);
	// (It is open here: opened in a second window it would overwrite itself, D-084.)
	await expect(rows.locator("a", { hasText: "Already open" })).toHaveCount(1);
	await expect(rows.locator("a[href]")).toHaveCount(0);
	await rows.locator(".remove-button").click();
	await expect(rows).toHaveCount(0);
	await expect($manager).toContainText("All clear!");
	await expect.poll(() => readAutosave(page)).toBeNull();
});

test("data loss opens Recover Document and pauses autosave", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await waitForAutosave(page);
	const saved = await readAutosave(page);
	// Simulate the browser dropping the canvas: fully transparent, then the
	// same event a real edit fires.
	await page.evaluate(() => {
		/* eslint-disable no-undef */
		main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
		$(window).triggerHandler("session-update");
		/* eslint-enable no-undef */
	});
	await expect(page.locator(".window:visible", { hasText: "The canvas became empty" })).toBeVisible();
	// WHY: the debounced save runs 100 ms after the event; give it time to
	// (wrongly) overwrite the backup.
	await page.waitForTimeout(500);
	expect(await readAutosave(page)).toEqual(saved);
	// Undo in the dialog brings back a non-empty canvas.
	await page.locator(".window:visible button", { hasText: "Undo" }).click();
	await expect.poll(() => page.evaluate(() =>
		// eslint-disable-next-line no-undef
		main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data.some((v) => v > 1)
	)).toBe(true);
});

// Load From URL removed (SPEC 4.2): web addresses are never fetched - the
// network guard fails the test if one is. data: URIs (in-app copy) still work.
test("pasting a URL or a #load: hash fetches nothing", async ({ page, guard }) => {
	// show_error_message() also logs the message it shows.
	guard.allowErrors.push(/can't be inserted into Paint/);
	await openApp(page);
	await pasteText(page, "https://example.com/picture.png");
	await expect(page.locator(".window:visible", { hasText: "can't be inserted into Paint" })).toBeVisible();
	await closeTopWindow(page);

	const dataUri = await page.evaluate(() => {
		const c = document.createElement("canvas");
		c.width = 20;
		c.height = 10;
		return c.toDataURL("image/png");
	});
	await pasteText(page, dataUri);
	// eslint-disable-next-line no-undef
	await expect.poll(() => page.evaluate(() => selection ? [selection.width, selection.height] : null)).toEqual([20, 10]);

	// A web URL as text next to the image itself: the image is pasted.
	await page.evaluate(async () => {
		const c = document.createElement("canvas");
		c.width = 30;
		c.height = 15;
		const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
		const dt = new DataTransfer();
		dt.setData("text/plain", "https://example.com/picture.png");
		dt.items.add(new File([blob], "pasted.png", { type: "image/png" }));
		window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
	});
	// eslint-disable-next-line no-undef
	await expect.poll(() => page.evaluate(() => selection ? [selection.width, selection.height] : null)).toEqual([30, 15]);
	await expect(page.locator(".window:visible", { hasText: "can't be inserted into Paint" })).toHaveCount(0);

	await openApp(page, "#load:https://example.com/picture.png");
	await expect(page).toHaveURL(/#local:/);
	expect(await windowTitles(page)).toEqual([]);
});

// Multi-User (R01) and Discord (R02) removed: an old #session: link starts a
// plain local session and loads nothing (no Firebase, no /api/rooms polling).
test("a #session: link starts a local session and fetches nothing", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await openApp(page, "#session:shared-room");
	await expect(page).toHaveURL(/#local:[0-9a-f]+$/);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await waitForAutosave(page);
	expect(await windowTitles(page)).toEqual([]);
	expect(requests.filter((p) => /firebase|discord|\/api\//i.test(p))).toEqual([]);
});

// Head Tracker, Dwell Clicker, Enlarge UI, Quick Undo Button and Vertical
// Color Box removed (R05): their old URL params do nothing and are dropped.
test("old accessibility-mode links change nothing (R05)", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await openApp(page, "#eye-gaze-mode,enlarge-ui,dwell-clicker,head-tracker,vertical-color-box-mode,easy-undo");
	await expect(page).toHaveURL(/#local:[0-9a-f]+$/);
	const bodyClasses = await page.evaluate(() => [...document.body.classList]);
	expect(bodyClasses.filter((c) => /enlarge|dwell|head-tracker|vertical-color|easy-undo/.test(c))).toEqual([]);
	await expect(page.locator(".floating-buttons")).toHaveCount(0);
	await expect(page.locator(".component-area.bottom .colors-component.wide")).toHaveCount(1);
	await expect(page.locator(".colors-component.tall")).toHaveCount(0);
	expect(requests.filter((p) => /tracky|eye-gaze|undo\.svg/i.test(p))).toEqual([]);
});

// Languages: only English and Polish are left (R08, D-024). The Polish file
// still loads through document.write; a removed language saved by an older
// version falls back to English, with no RTL layout.
test("Polish still loads (R08)", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await page.addInitScript(() => { localStorage["jspaint language"] = "pl"; });
	await openApp(page);
	await expect(page.locator(".menu-button", { hasText: "Plik" })).toHaveCount(1);
	expect(requests).toContain("/localization/pl/localizations.js");
});

// D-024 Amendment: JS Paint's own strings are translated, and access keys
// work in Polish (upstream dropped the "&", so Alt+letter did nothing).
test("Polish: JS Paint strings translated, Alt+letter works (D-024)", async ({ page }) => {
	await page.addInitScript(() => { localStorage["jspaint language"] = "pl"; });
	await openApp(page);
	await expect(page.locator(".menu-button .menu-hotkey")).toHaveCount(7);
	await page.keyboard.press("Alt+x");
	const extras = page.locator(".menu-button[aria-expanded=true]");
	await expect(extras).toHaveText("Dodatki (X)");
	const popup = page.locator(`[id="${await extras.getAttribute("aria-controls")}"]`);
	expect(stripState(await menuLabels(popup))).toEqual(["Historia", "Motywy >", "Język (L) >", "Zarządzaj pamięcią", "Nowości w projekcie", "Wesprzyj"]);
	await page.keyboard.press("t");
	const themes = page.locator(`[id="${await popup.locator('.menu-item[aria-label="Motywy"]').getAttribute("aria-controls")}"]`);
	await expect(themes).toBeVisible();
	expect(stripState(await menuLabels(themes))).toEqual(["Systemowy", "Klasyczny jasny", "Klasyczny ciemny (D)", "Nowoczesny jasny (M)", "Nowoczesny ciemny", "Just jasny", "Just ciemny"]);
	await closeMenus(page);
	await page.keyboard.press("Alt+f");
	await expect(page.locator(".menu-button[aria-expanded=true]")).toHaveText("Plik (F)");
	await closeMenus(page);
});

test("a removed language falls back to English (R08)", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await page.addInitScript(() => { localStorage["jspaint language"] = "he"; });
	await openApp(page);
	await expect(page.locator(".menu-button", { hasText: "File" })).toHaveCount(1);
	expect(await page.evaluate(() => getComputedStyle(document.body).direction)).toBe("ltr");
	expect(requests.filter((p) => /localization\/|\.rtl\.css/.test(p))).toEqual([]);
});

// The June icon/title swap is gone (D04, D-023 Q3).
test("no seasonal icon or title in June (D04)", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await page.clock.setFixedTime(new Date("2026-06-15T12:00:00"));
	await openApp(page);
	await expect(page).toHaveTitle(/ - Paint$/);
	await expect(page).not.toHaveTitle(/June/);
	await menu(page, "Help", "About Paint");
	await expect(page.locator(".window:visible", { hasText: "About JuStPaint" })).toHaveCount(1);
	expect(requests.filter((p) => /gay-es|pride/.test(p))).toEqual([]);
});

// PDF import is removed with pdf.js (D-018 amendment): a dropped PDF gets the
// upstream "cannot open" message and nothing pdf-related is requested.
test("a dropped PDF is refused, pdf.js is gone (D01-D03)", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await openApp(page);
	await page.evaluate(() => {
		const dt = new DataTransfer();
		dt.items.add(new File(["%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"], "doc.pdf", { type: "application/pdf" }));
		document.querySelector(".canvas-area").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
	});
	await expect(page.locator(".window:visible .window-content", { hasText: "Paint cannot open this file." })).toHaveCount(1);
	expect(requests.filter((p) => /pdf/i.test(p))).toEqual([]);
});

// The upstream #compare-reference dev overlay (Win98 screenshot) is removed:
// the old hash does nothing and the reference images are never requested.
test("old #compare-reference links change nothing", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await openApp(page, "#compare-reference-tool-windows");
	await expect(page).toHaveURL(/#local:[0-9a-f]+$/);
	const bodyClasses = await page.evaluate(() => [...document.body.classList]);
	expect(bodyClasses.filter((c) => /compare-reference/.test(c))).toEqual([]);
	await page.waitForTimeout(700); // upstream acted after a 500 ms delay
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
	await expect(page.locator(".component-area.left .tools-component")).toHaveCount(1);
	expect(requests.filter((p) => /reference/.test(p))).toEqual([]);
});

// CSP (D-013, D-027): the browser itself refuses anything outside the
// origin, independent of the network guard above.
test("the CSP blocks other origins", async ({ page, guard }) => {
	guard.allowErrors.push(/Content Security Policy/);
	await openApp(page);
	const violated = await page.evaluate(async () => {
		const seen = [];
		document.addEventListener("securitypolicyviolation", (e) => seen.push(e.effectiveDirective));
		const img = new Image();
		img.src = "https://example.invalid/x.png";
		await fetch("https://example.invalid/x.json").catch(() => { });
		const script = document.createElement("script");
		script.src = "https://example.invalid/x.js";
		document.head.append(script);
		// D-030 (audit A3): no frames, not even same-origin, and no form submits.
		const frame = document.createElement("iframe");
		frame.src = location.href;
		frame.hidden = true;
		document.body.append(frame);
		const form = document.createElement("form");
		form.action = "https://example.invalid/form";
		form.method = "post";
		form.hidden = true;
		document.body.append(form);
		form.submit();
		await new Promise((resolve) => setTimeout(resolve, 300));
		frame.remove();
		form.remove();
		return seen.sort();
	});
	expect(violated).toEqual(["connect-src", "form-action", "frame-src", "img-src", "script-src-elem"]);
	expect(guard.external).toEqual([]); // refused before any request was made
});

// Audit A1 (D-030): broken PNGs that froze the tab for good (UPNG.js's own
// inflater looped forever; huge declared sizes made it copy or unfilter
// billions of bytes). Each must now end at once. The seed is a 7x5 PNG.
const PNG_7X5 = "iVBORw0KGgoAAAANSUhEUgAAAAcAAAAFCAYAAACJmvbYAAAAR0lEQVR4ASSMARIAIQgCV1/efbw9NJqBULAFuVgYjJZePeezGdRQUps0CanMenl2MVB5BHuHVmNei3r/kdeclWlkUtG1Q8APAAD//+iiYTEAAAAGSURBVAMA7Bckfez+zDwAAAAASUVORK5CYII=";
// A PNG with the given IHDR fields and raw deflate data (zlib wrapper added).
function makePng(width, height, colorType, deflated, extraChunks = {}) {
	const chunk = (type, data) => {
		const head = Buffer.alloc(8);
		head.writeUInt32BE(data.length);
		head.write(type, 4, "latin1");
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])));
		return Buffer.concat([head, data, crc]);
	};
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width);
	ihdr.writeUInt32BE(height, 4);
	ihdr.set([8, colorType, 0, 0, 0], 8);
	const idat = Buffer.concat([Buffer.from([0x78, 0x9c]), deflated, Buffer.alloc(4)]); // Adler-32 is not checked
	return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", ihdr), ...Object.entries(extraChunks).map(([type, data]) => chunk(type, Buffer.from(data))), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}
// A deflate bomb: 4 GiB of zeros in ~4 MB. Blocks after a full flush stand
// alone, so one compressed MiB repeated is a valid stream; 0x03 0x00 ends it.
function deflateBomb(mebibytes) {
	const segment = zlib.deflateRawSync(Buffer.alloc(1 << 20), { finishFlush: zlib.constants.Z_FULL_FLUSH });
	return Buffer.concat([...Array(mebibytes).fill(segment), Buffer.from([0x03, 0x00])]);
}
test("broken PNGs do not freeze the tab (A1)", async ({ page }) => {
	await openApp(page);
	const built = {
		// Valid data with 4 GiB of excess: decoded, the excess ignored (as UPNG's
		// fixed buffer did), never inflated in full (out of memory: tab crash).
		"deflate bomb": makePng(7, 5, 6, deflateBomb(4096)),
		// Color type 5 does not exist (UPNG computes NaN bits per pixel).
		"bad color type, huge size": makePng(0x7FFFFFFF, 0x7FFFFFFF, 5, zlib.deflateRawSync(Buffer.alloc(100))),
	};
	const builtBase64 = Object.fromEntries(Object.entries(built).map(([name, bytes]) => [name, bytes.toString("base64")]));
	const outcomes = await page.evaluate(async ([seedBase64, builtBase64]) => {
		const { read_image_file } = await import("/src/functions.js");
		const seed = Uint8Array.from(atob(seedBase64), (c) => c.charCodeAt(0));
		const withU32 = (offset, value) => {
			const copy = seed.slice();
			new DataView(copy.buffer).setUint32(offset, value);
			return copy;
		};
		const cases = {
			"valid": seed,
			"truncated in IDAT": seed.slice(0, 73),
			"30000x30000 header": withU32(20, 30000).slice(), // height; width below
			"huge IDAT length": withU32(33, 0xF0000000),
		};
		for (const [name, base64] of Object.entries(builtBase64)) {
			cases[name] = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		}
		new DataView(cases["30000x30000 header"].buffer).setUint32(16, 30000);
		const result = {};
		for (const [name, bytes] of Object.entries(cases)) {
			const started = performance.now();
			result[name] = await new Promise((resolve) => {
				const settle = (outcome) => {
					window.removeEventListener("unhandledrejection", onRejection);
					resolve(`${outcome}${performance.now() - started > 2000 ? " (slow)" : ""}`);
				};
				const onRejection = (event) => { event.preventDefault(); settle("UNHANDLED"); };
				window.addEventListener("unhandledrejection", onRejection);
				// D-034: PNGs come back as an ImageBitmap (native) or ImageData (UPNG fallback).
				read_image_file(new Blob([bytes]), (error, info) => {
					const pixels = info && (info.image || info.image_data);
					settle(error ? "error" : `image ${pixels.width}x${pixels.height}`);
				});
			});
		}
		return result;
	}, [PNG_7X5, builtBase64]);
	expect(outcomes).toEqual({
		"valid": "image 7x5",
		"truncated in IDAT": "error",
		"30000x30000 header": "error",
		"huge IDAT length": "error",
		"deflate bomb": "image 7x5",
		"bad color type, huge size": "error",
	});
});

// D-034: the palette of a PNG is read by our chunk walker (UPNG used to).
test("palettized PNGs still give their palette and Black and white", async ({ page }) => {
	await openApp(page);
	const pixel = zlib.deflateRawSync(Buffer.from([0, 0])); // filter 0, index 0
	const files = {
		three: makePng(1, 1, 3, pixel, { PLTE: [255, 0, 0, 0, 255, 0, 0, 0, 255], tRNS: [128] }),
		two: makePng(1, 1, 3, pixel, { PLTE: [0, 0, 0, 255, 255, 255] }),
		truecolor: makePng(1, 1, 2, zlib.deflateRawSync(Buffer.from([0, 9, 8, 7])), { PLTE: [1, 2, 3, 4, 5, 6, 7, 8, 9] }),
	};
	const results = await page.evaluate(async (files) => {
		const { read_image_file } = await import("/src/functions.js");
		const out = {};
		for (const [name, base64] of Object.entries(files)) {
			const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
			out[name] = await new Promise((resolve) => read_image_file(new Blob([bytes]), (error, info) => {
				resolve(error ? "error" : {
					file_format: info.file_format,
					monochrome: info.monochrome,
					palette: info.palette && (info.monochrome ? info.palette.length : info.palette),
					kind: info.image ? info.image.constructor.name : "ImageData",
				});
			}));
		}
		return out;
	}, Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, bytes.toString("base64")])));
	expect(results).toEqual({
		three: { file_format: "image/png", monochrome: false, palette: ["rgba(255, 0, 0, 0.5019607843137255)", "rgb(0, 255, 0)", "rgb(0, 0, 255)"], kind: "ImageBitmap" },
		two: { file_format: "image/png", monochrome: true, palette: 28, kind: "ImageBitmap" },
		truecolor: { file_format: "image/png", monochrome: false, palette: undefined, kind: "ImageBitmap" },
	});
});

// D-034: a damaged PNG that the browser rejects still opens through UPNG.js,
// as before (here: a wrong IDAT CRC, which UPNG does not check).
test("a PNG with a bad CRC opens through the UPNG fallback", async ({ page }) => {
	await openApp(page);
	const outcome = await page.evaluate(async (base64) => {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		bytes[bytes.length - 12 - 4] ^= 0xFF; // last byte of the IDAT CRC (before the 12-byte IEND)
		const { read_image_file } = await import("/src/functions.js");
		return new Promise((resolve) => read_image_file(new Blob([bytes]), (error, info) => {
			resolve(error ? "error" : `${info.image_data ? "ImageData" : "ImageBitmap"} ${(info.image || info.image_data).width}x${(info.image || info.image_data).height}`);
		}));
	}, PNG_7X5);
	expect(outcome).toBe("ImageData 7x5");
});

// Each in a fresh page: a library one format needs must not come from the
// format before it (D-048: saving a 256 color bitmap had lost UPNG.js).
for (const mime of ["image/png", "image/webp", "image/jpeg", "image/tiff", "image/bmp", "image/x-bmp-1bpp", "image/x-bmp-4bpp", "image/x-bmp-8bpp"]) {
	test(`a picture saved as ${mime} opens again`, async ({ page }) => {
		await openApp(page);
		const result = await page.evaluate(async (mime) => {
			const { read_image_file, write_image_file } = await import("/src/functions.js");
			const { make_canvas } = await import("/src/helpers.js");
			const picture = make_canvas(40, 30);
			picture.ctx.fillStyle = "white";
			picture.ctx.fillRect(0, 0, 40, 30);
			picture.ctx.fillStyle = "black";
			picture.ctx.fillRect(0, 0, 20, 30);
			const blob = await new Promise((resolve) => { write_image_file(picture, mime, resolve); });
			const info = await new Promise((resolve, reject) => {
				read_image_file(blob, (error, info) => (error ? reject(error) : resolve(info)));
			});
			const copy = make_canvas(info.image ?? info.image_data);
			return [copy.width, copy.height, copy.ctx.getImageData(5, 5, 1, 1).data[0] < 10, copy.ctx.getImageData(35, 5, 1, 1).data[0] > 245];
		}, mime);
		expect(result).toEqual([40, 30, true, true]);
	});
}

// D-034: autosaves live in IndexedDB.
test("a big image is autosaved, with no Storage Error", async ({ page }) => {
	await openApp(page);
	// 3072x2048 of noise: its PNG data URL (~33 MB) never fit in localStorage.
	await page.evaluate(async () => {
		const canvas = new OffscreenCanvas(3072, 2048);
		const ctx = canvas.getContext("2d");
		const image_data = ctx.createImageData(3072, 2048);
		const words = new Uint32Array(image_data.data.buffer);
		let seed = 1;
		for (let i = 0; i < words.length; i++) {
			seed = Math.imul(seed, 1664525) + 1013904223;
			words[i] = seed | 0xFF000000; // opaque
		}
		ctx.putImageData(image_data, 0, 0);
		const blob = await canvas.convertToBlob({ type: "image/png" });
		const { open_from_image_info, read_image_file } = await import("/src/functions.js");
		await new Promise((resolve, reject) => read_image_file(blob, (error, info) => {
			if (error) reject(error); else open_from_image_info(info, resolve, reject, true);
		}));
	});
	await waitForAutosave(page, { timeout: 20000 });
	expect(await windowTitles(page)).toEqual([]);
});

// D-035: "size:hash" of bytes, as readAutosave reports a stored Blob.
function bytesId(bytes) {
	let hash = 2166136261; // FNV-1a
	for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
	return `${bytes.length}:${hash >>> 0}`;
}

// D-035: opening a PNG reads no pixels back (each read of a big image costs
// ~105 ms in Brave and adds noise); its autosave is the file itself while
// the "Open" state is current, also after an undo back to it.
test("opening a PNG reads no pixels back and autosaves the file as is", async ({ page }) => {
	await openApp(page);
	const row = (alpha) => [0, ...Array(40).fill(alpha === undefined ? [10, 200, 30] : [10, 200, 30, alpha]).flat()];
	const rgb = makePng(40, 30, 2, zlib.deflateRawSync(Buffer.from(Array(30).fill(row()).flat())));
	const rgba = makePng(40, 30, 6, zlib.deflateRawSync(Buffer.from(Array(30).fill(row(100)).flat())));
	const open = (png) => page.evaluate(async (base64) => {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const { open_from_image_info, read_image_file } = await import("/src/functions.js");
		const info = await new Promise((resolve, reject) => read_image_file(new Blob([bytes]), (error, info) => {
			if (error) reject(error); else resolve(info);
		}));
		let reads = 0;
		const getImageData = CanvasRenderingContext2D.prototype.getImageData;
		CanvasRenderingContext2D.prototype.getImageData = function (...args) {
			if (this.canvas.width === 40) reads++;
			return getImageData.apply(this, args);
		};
		try {
			await new Promise((resolve, reject) => open_from_image_info(info, resolve, reject, true));
		} finally {
			CanvasRenderingContext2D.prototype.getImageData = getImageData;
		}
		/* eslint-disable no-undef */
		return { reads, transparency, bitmap: current_history_node.picture.image instanceof ImageBitmap };
		/* eslint-enable no-undef */
	}, png.toString("base64"));

	// RGBA: the alpha must still be checked: a look through is_opaque(), then pixel by pixel
	// (an opaque one ends with the look, D-063 Am. 3).
	expect(await open(rgba)).toEqual({ reads: 2, transparency: true, bitmap: true });
	await expect.poll(() => readAutosave(page)).toBe(bytesId(rgba));

	expect(await open(rgb)).toEqual({ reads: 0, transparency: false, bitmap: true });
	await expect.poll(() => readAutosave(page)).toBe(bytesId(rgb));

	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await waitForAutosave(page);
	expect(await readAutosave(page)).not.toBe(bytesId(rgb));
	await page.keyboard.press("Control+z");
	await expect.poll(() => readAutosave(page)).toBe(bytesId(rgb));
	await expect.poll(async () => maxDifference(await canvasSample(page, 1), [40, 30, ...Array(40 * 30).fill([10, 200, 30, 255]).flat()])).toBeLessThanOrEqual(1);
});

// D-035 (1.6.0 code review): when the opened file can no longer be read (it
// changed on disk), the last save of the session falls back to encoding the
// canvas. File > New replaces the canvas before that read fails, so the
// fallback must use a copy taken when the session ended, not the new canvas.
test("an unreadable source file does not put the next document into the old session's autosave", async ({ page }) => {
	await openApp(page);
	const row = [0, ...Array(40).fill([10, 200, 30]).flat()];
	const png = makePng(40, 30, 2, zlib.deflateRawSync(Buffer.from(Array(30).fill(row).flat())));
	const old_key = await page.evaluate(() => `image#${location.hash.replace(/^#local:/, "")}`);
	// (File > New at once: once it is autosaved, the drawing is not stored again.)
	await page.evaluate(async (base64) => {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const { open_from_image_info, read_image_file } = await import("/src/functions.js");
		const info = await new Promise((resolve, reject) => read_image_file(new Blob([bytes]), (error, info) => {
			if (error) reject(error); else resolve(info);
		}));
		await new Promise((resolve, reject) => open_from_image_info(info, resolve, reject, true));
		// Like a File whose file changed on disk: the read fails a bit later.
		/* eslint-disable-next-line no-undef */
		current_history_node.source_png.arrayBuffer = () => new Promise((_resolve, reject) => setTimeout(() => {
			window.__source_read_failed = true;
			reject(new DOMException("The file changed.", "NotReadableError"));
		}, 50));
		(await import("/src/functions.js")).file_new();
	}, png.toString("base64"));
	expect(await page.evaluate(() => `image#${location.hash.replace(/^#local:/, "")}`)).not.toBe(old_key);
	await expect.poll(() => page.evaluate(async (key) => Boolean(await (await import("/src/storage.js")).autosave_store.get(key)), old_key)).toBe(true);
	expect(await page.evaluate(() => window.__source_read_failed)).toBe(true);

	const stored = await page.evaluate(async (key) => {
		const { autosave_store } = await import("/src/storage.js");
		const bitmap = await createImageBitmap((await autosave_store.get(key)).image, { colorSpaceConversion: "none" });
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const ctx = canvas.getContext("2d");
		ctx.drawImage(bitmap, 0, 0);
		return [bitmap.width, bitmap.height, ...ctx.getImageData(0, 0, bitmap.width, bitmap.height).data];
	}, old_key);
	expect(maxDifference(stored, [40, 30, ...Array(40 * 30).fill([10, 200, 30, 255]).flat()])).toBeLessThanOrEqual(1);
});

// D-035 (owner QA Q30): the newest autosave is listed first, and the list
// opens at the top.
test("Manage Storage lists the newest autosave first", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Rectangle");
	await dragOnCanvas(page);
	await waitForAutosave(page);
	await page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const blob = await new Promise((resolve) => document.createElement("canvas").toBlob(resolve, "image/png"));
		for (const key of ["image#older", "image#newer"]) {
			await autosave_store.set(key, blob);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
	});
	await menu(page, "File", "Manage Storage");
	const links = page.locator(".storage-manager tr a", { hasText: "Open" });
	await expect(links).toHaveCount(3);
	expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["#local:newer", "#local:older", null]); // (the last one is open here)
	await expect(page.locator(".storage-manager .remove-button").first()).toBeFocused();
});

// Brave's fingerprinting protection (on in the test browser) changed the
// colors the app read back from a canvas by a step or two.
test("colors are exact under fingerprinting protection", async ({ page }) => {
	await openApp(page);
	const wrong = await page.evaluate(async () => {
		const { get_rgba_from_color, make_canvas } = await import("/src/helpers.js");
		const { basic_colors, default_palette } = await import("/src/color-data.js");
		/** @type {[any, number[]][]} */
		const cases = [...basic_colors, ...default_palette].map((color) => [color, color.startsWith("#") ?
			[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)).concat(255) :
			color.match(/\d+/g).map(Number).concat(255)]);
		cases.push(
			["rgba(255, 0, 0, 0.5)", [255, 0, 0, 128]], ["rgba(255, 0, 0, 0)", [0, 0, 0, 0]], ["transparent", [0, 0, 0, 0]],
			["hsl(120deg, 100%, 50%)", [0, 255, 0, 255]], ["red", [255, 0, 0, 255]], ["#f80", [255, 136, 0, 255]], ["no color", [0, 0, 0, 255]],
		);
		const result = cases.filter(([color, rgba]) => String(get_rgba_from_color(color)) !== String(rgba)).map(([color]) => `${color}: ${get_rgba_from_color(color)}`);
		// A pattern gives its pixel (within the browser's noise).
		const tile = make_canvas(1, 1);
		tile.ctx.fillStyle = "#40c080";
		tile.ctx.fillRect(0, 0, 1, 1);
		const sampled = get_rgba_from_color(tile.ctx.createPattern(tile, "repeat"));
		if ([64, 192, 128, 255].some((value, i) => Math.abs(value - sampled[i]) > 3)) {
			result.push(`pattern: ${sampled}`);
		}
		return result;
	});
	expect(wrong).toEqual([]);
});

// D-035: Brave's fingerprinting protection alters canvas reads (also in the
// test browser), so the notice shows until "Don't show again".
test("the Fingerprinting Protection notice shows until Don't show again", async ({ page }) => {
	await openApp(page);
	const show = () => page.evaluate(async () => {
		const { show_canvas_noise_notice } = await import("/src/pwa.js");
		show_canvas_noise_notice();
	});
	expect(await page.evaluate(async () => (await import("/src/pwa.js")).canvas_readback_is_altered())).toBe(true);
	await page.evaluate(() => localStorage.removeItem("canvas noise notice off"));
	const notice = page.locator(".window:visible", { hasText: "fingerprinting blocking for this site" });
	await show();
	await expect(notice).toHaveCount(1);
	await expect(notice.locator(".window-title")).toHaveText("Fingerprinting Protection");
	await notice.getByRole("button", { name: "OK" }).click();
	await expect(notice).toHaveCount(0);
	await show();
	await notice.getByRole("button", { name: "Don't show again" }).click();
	await expect(notice).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem("canvas noise notice off"))).toBe("1");
	await show();
	await page.waitForTimeout(300);
	await expect(notice).toHaveCount(0);
});

/* global encodeBMP, UTIF */
// Audit A2 (D-030): a decoder that throws on a broken file ends in MS Paint's
// "Paint cannot open this file", not in "Internal application error".
test("broken BMP, PNG and TIFF files get \"Paint cannot open this file\" (A2)", async ({ page }) => {
	await openApp(page);
	const files = await page.evaluate(async (pngBase64) => {
		const { load_script } = await import("/src/helpers.js");
		await Promise.all([load_script("lib/bmp.js"), load_script("lib/UTIF.js")]);
		const png = Uint8Array.from(atob(pngBase64), (c) => c.charCodeAt(0));
		const canvas = document.createElement("canvas");
		canvas.width = 7;
		canvas.height = 5;
		const imageData = canvas.getContext("2d").getImageData(0, 0, 7, 5);
		const bmp = new Uint8Array(encodeBMP(imageData, 24));
		const tiff = new Uint8Array(UTIF.encodeImage(new Uint8Array(imageData.data.buffer), 7, 5));
		new DataView(bmp.buffer).setUint32(18, 0, true); // width 0
		new DataView(tiff.buffer).setUint32(4, 0x7FFFFFFF, true); // first IFD offset
		return { "broken.bmp": [...bmp], "broken.png": [...png.slice(0, 8), 0, 0, 0, 0], "broken.tif": [...tiff] };
	}, PNG_7X5);
	for (const [name, bytes] of Object.entries(files)) {
		await page.evaluate(({ name, bytes }) => {
			const dt = new DataTransfer();
			dt.items.add(new File([new Uint8Array(bytes)], name));
			document.querySelector(".canvas-area").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
		}, { name, bytes });
		const message = page.locator(".window:visible .window-content", { hasText: "Paint cannot open this file." });
		await expect(message, name).toHaveCount(1);
		await expect(page.locator(".window:visible", { hasText: "Internal application error" }), name).toHaveCount(0);
		await page.locator(".window:visible", { hasText: "Paint cannot open this file." }).getByRole("button", { name: "OK" }).click();
		await expect(message).toHaveCount(0);
	}
});

test("rarely used libraries load on first use (D-033)", async ({ page }) => {
	await openApp(page);
	const globals = () => page.evaluate(() => ["UTIF", "encodeBMP", "AnyPalette", "saveAs", "FontDetective"].filter((name) => name in window));
	expect(await globals()).toEqual([]);

	// BMP and TIFF: save, then open again.
	const sizes = await page.evaluate(async () => {
		const { read_image_file, write_image_file } = await import("/src/functions.js");
		const canvas = Object.assign(document.createElement("canvas"), { width: 7, height: 5 });
		const roundTrip = (type) => new Promise((resolve) => {
			write_image_file(canvas, type, (blob) => {
				read_image_file(blob, (error, info) => {
					resolve(error ? `error ${error.message}` : `${info.file_format} ${(info.image ?? info.image_data).width}x${(info.image ?? info.image_data).height}`);
				});
			});
		});
		return [await roundTrip("image/bmp"), await roundTrip("image/tiff")];
	});
	expect(sizes).toEqual(["image/bmp 7x5", "image/tiff 7x5"]);

	// The palette formats in the file dialogs match what AnyPalette can write.
	const [table, library] = await page.evaluate(async () => {
		const { load_script } = await import("/src/helpers.js");
		const { palette_formats } = await import("/src/file-format-data.js");
		await load_script("lib/anypalette-0.6.0.js");
		const sorted = (list) => list.map((entry) => JSON.stringify(entry)).sort();
		return [
			sorted(palette_formats.map(({ formatID, name, extensions }) => [formatID, name, extensions])),
			sorted(Object.entries(AnyPalette.formats).filter(([, format]) => format.write).map(([id, format]) => [id, format.name, format.fileExtensions])),
		];
	});
	expect(table).toEqual(library);

	// Colors > Save Colors: AnyPalette writes, FileSaver downloads.
	await menu(page, "Colors", "Save Colors");
	const dialog = page.locator(".window:visible").last();
	const downloadPromise = page.waitForEvent("download");
	await dialog.locator("button", { hasText: "Save" }).click();
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toBe("untitled.pal");
	const stream = await download.createReadStream();
	const chunks = [];
	for await (const chunk of stream) chunks.push(chunk);
	expect(Buffer.concat(chunks).subarray(0, 4).toString("latin1")).toBe("RIFF");

	// Text tool: font-detective preloads.
	await selectTool(page, "Text");
	await expect.poll(globals).toEqual(["UTIF", "encodeBMP", "AnyPalette", "saveAs", "FontDetective"]);
});

test("a library that cannot load is not reported as a broken file (D-033)", async ({ page, context, guard }) => {
	guard.allowErrors.push(/UTIF\.js|Unhandled Rejection|Failed to load resource|Service Worker/);
	// WHY context.route: it also sees the Service Worker's requests, so the
	// precache cannot fetch the file either.
	await context.route("**/lib/UTIF.js", (route) => route.abort());
	await openApp(page);
	await page.evaluate(() => {
		// (Its first bytes are enough: the file is detected as TIFF, decoding never starts.)
		const tiff = new Uint8Array(54);
		tiff.set([0x49, 0x49, 0x2A, 0]);
		const dt = new DataTransfer();
		dt.items.add(new File([tiff], "file.tif"));
		document.querySelector(".canvas-area").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
	});
	await expect(page.locator(".window:visible", { hasText: "Internal application error" })).toHaveCount(1);
	await expect(page.locator(".window:visible", { hasText: "failed to load lib/UTIF.js" })).toHaveCount(1);
	await expect(page.locator(".window:visible", { hasText: "Paint cannot open this file." })).toHaveCount(0);
});

test("the message box chord (Opus) decodes (D-033)", async ({ page }) => {
	await openApp(page);
	const seconds = await page.evaluate(async () => {
		const bytes = await (await fetch("audio/chord.opus")).arrayBuffer();
		return (await new AudioContext().decodeAudioData(bytes)).duration;
	});
	// the WAV it replaces lasted 1.10 s
	expect(seconds).toBeGreaterThan(1.05);
	expect(seconds).toBeLessThan(1.15);
});

test("links can be read in every Win98 theme", async ({ page }) => {
	await openApp(page);
	for (const theme of ["classic.css", "dark.css", "modern.css", "modern-dark.css"]) {
		await page.evaluate((theme) => import("./src/theme.js").then((m) => { m.set_theme(theme); }), theme);
		await page.waitForFunction((theme) => getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").includes(`"${theme}"`), theme);
		await page.evaluate(() => import("./src/functions.js").then((m) => { m.show_about_paint(); }));
		const contrast = await page.locator("#about-paint a").first().evaluate((link) => {
			const rgb = (color) => color.match(/[\d.]+/g).map(Number);
			const luminance = (color) => rgb(color).slice(0, 3)
				.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
				.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
			let behind = link;
			while (rgb(getComputedStyle(behind).backgroundColor)[3] === 0) {
				behind = behind.parentElement;
			}
			const [a, b] = [link, behind].map((e, i) => luminance(getComputedStyle(e)[i ? "backgroundColor" : "color"])).sort((x, y) => y - x);
			return (a + 0.05) / (b + 0.05);
		});
		expect(contrast, theme).toBeGreaterThan(4.5); // WCAG AA
		await page.locator("#close-about-paint").click();
	}
});
