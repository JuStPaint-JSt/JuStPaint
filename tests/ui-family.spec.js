// UI families (D-031, D-036): the Win98 chrome and the Just chrome share one
// engine; each is built only when its family is in use.
import { test, expect } from "./fixtures.js";
import { canvasHash, closeMenus, dragOnCanvas, menu, openApp } from "./helpers.js";

const JUST_FLAG = () => { localStorage["jspaint dev just"] = "true"; };

const family = (page) => page.evaluate(() => document.documentElement.dataset.uiFamily);
/** The Win98 menu bar (the Just one lives in .just-menu-row). */
const WIN98_MENUS = ".vertical > .menus";

/** Opens the app in a Just theme (no Tool Box to wait for). */
async function openJust(page) {
	await page.addInitScript(JUST_FLAG);
	await page.addInitScript(() => { localStorage["jspaint theme"] = "just-light.css"; });
	await page.goto("/");
	await expect(page.locator(".main-canvas")).toBeVisible();
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".just-status-bar"));
}

test("the Win98 family never loads the Just UI", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await openApp(page);
	expect(await family(page)).toBe("win98");
	await expect(page.locator(WIN98_MENUS)).toBeVisible();
	expect(requests.filter((p) => p.includes("/src/just/"))).toEqual([]);
	// Without the dev flag the Themes menu has no Just entries (D-036).
	const themes = await menu(page, "Extras", "Themes");
	await expect(themes.locator('.menu-item[aria-label="Just Light"]')).toHaveCount(0);
});

test("a Just theme starts without building the Win98 chrome", async ({ page }) => {
	await openJust(page);
	expect(await family(page)).toBe("just");
	await expect(page.locator(`${WIN98_MENUS}, .tools-component, .colors-component, .status-area`)).toHaveCount(0);
	// The shared status fields live in the Just status bar.
	await expect(page.locator(".just-status-bar .status-coordinates")).toHaveCount(2);
	// The engine works without the Win98 chrome (default tool: Pencil).
	const before = await canvasHash(page);
	await dragOnCanvas(page);
	expect(await canvasHash(page)).not.toBe(before);
});

test("switching families is live and keeps the Win98 state", async ({ page }) => {
	await page.addInitScript(JUST_FLAG);
	await openApp(page);
	// A Win98 choice that must survive the trip: Color Box hidden.
	await menu(page, "View", "Color Box");
	await expect(page.locator(".colors-component")).toBeHidden();
	await closeMenus(page);

	await menu(page, "Extras", "Themes", "Just Light");
	await expect.poll(() => family(page)).toBe("just");
	await expect(page.locator(".just-status-bar")).toBeVisible();
	await expect(page.locator(WIN98_MENUS)).toBeHidden();
	await expect(page.locator(".tools-component")).toBeHidden();
	await expect(page.locator(".just-status-bar .status-coordinates")).toHaveCount(2);
	// The hidden Win98 menu bar ignores its access keys; Alt+F opens the Just File menu.
	await page.keyboard.press("Alt+F");
	await expect(page.locator(".menu-popup:visible")).toHaveCount(1);
	await expect(page.locator(".menu-popup:visible .menu-item[aria-label='Import to canvas']")).toHaveCount(1);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);

	await page.evaluate(() => import("/src/theme.js").then((m) => m.set_theme("modern.css")));
	await expect.poll(() => family(page)).toBe("win98");
	await expect(page.locator(WIN98_MENUS)).toBeVisible();
	await expect(page.locator(".just-top")).toBeHidden();
	await expect(page.locator(".tools-component")).toBeVisible();
	await expect(page.locator(".colors-component")).toBeHidden();
	await expect(page.locator(".just-status-bar")).toBeHidden();
	await expect(page.locator(".status-area .status-coordinates")).toHaveCount(2);
	await page.keyboard.press("Alt+F");
	await expect(page.locator(".menu-popup:visible")).toHaveCount(1);
	await expect(page.locator(".menu-popup:visible .menu-item[aria-label='Manage Storage']")).toHaveCount(1);
});

test("without the dev flag a saved Just theme falls back to System (D-036)", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await page.addInitScript(() => { localStorage["jspaint theme"] = "just-dark.css"; });
	await openApp(page);
	expect(await family(page)).toBe("win98");
});

test("if the Just UI cannot load, the Win98 UI is used for now (D-036)", async ({ page, context, guard }) => {
	guard.allowErrors.push(/just\.js|Failed to load|Failed to fetch|Service Worker/);
	// WHY context.route: it also sees the Service Worker's requests.
	await context.route("**/src/just/just.js", (route) => route.abort());
	await page.addInitScript(JUST_FLAG);
	await page.addInitScript(() => { localStorage["jspaint theme"] = "just-light.css"; });
	await page.goto("/");
	await expect(page.locator(".window:visible", { hasText: "Failed to load the Just interface" })).toHaveCount(1);
	await expect.poll(() => family(page)).toBe("win98");
	await expect(page.locator(WIN98_MENUS)).toBeVisible();
	await expect(page.locator(".tools-component")).toBeVisible();
	// The choice is kept: a later start tries the Just UI again.
	expect(await page.evaluate(() => localStorage["jspaint theme"])).toBe("just-light.css");
});

test("Edit Colors without a palette swatch does not throw (D-036)", async ({ page }) => {
	await page.addInitScript(() => { localStorage.dev_edit_colors = "true"; });
	await openJust(page);
	await expect(page.locator(".window:visible", { hasText: "Edit Colors" })).toHaveCount(0);
});

test.describe("theme changes", () => {
	// WHY no service worker: it would answer the stylesheet requests the test
	// holds back.
	test.use({ serviceWorkers: "block" });

	test("a family change never shows a chrome without its stylesheet (Q42)", async ({ page }) => {
		await page.addInitScript(JUST_FLAG);
		await openApp(page);
		// Counts the frames in which either chrome shows under the other's theme.
		await page.evaluate(() => {
			// @ts-ignore
			window.mixed_frames = 0;
			const shown = (selector) => {
				const element = document.querySelector(selector);
				return Boolean(element) && element.getClientRects().length > 0;
			};
			const check = () => {
				const theme = getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded");
				const just_theme = theme.includes("just");
				if ((shown(".just-top") && !just_theme) || (shown(".vertical > .menus") && just_theme)) {
					// @ts-ignore
					window.mixed_frames++;
				}
				requestAnimationFrame(check);
			};
			requestAnimationFrame(check);
		});
		/** Holds back a stylesheet until the returned function is called. */
		const hold = async (name) => {
			let release;
			const held = new Promise((resolve) => { release = resolve; });
			await page.route(`**/styles/themes/${name}`, async (route) => {
				await held;
				await route.continue();
			});
			return release;
		};
		const set_theme = (name) => page.evaluate((name) => import("/src/theme.js").then((m) => m.set_theme(name)), name);

		const release_just = await hold("just-light.css");
		await set_theme("just-light.css");
		// While the stylesheet loads, the Win98 UI stays as it was.
		await page.waitForTimeout(400);
		expect(await family(page)).toBe("win98");
		await expect(page.locator(WIN98_MENUS)).toBeVisible();
		await expect(page.locator(".just-top")).toBeHidden();
		release_just();
		await expect.poll(() => family(page)).toBe("just");
		await expect(page.locator(".just-top")).toBeVisible();
		await expect(page.locator(WIN98_MENUS)).toBeHidden();

		const release_classic = await hold("classic.css");
		await set_theme("classic.css");
		await page.waitForTimeout(400);
		expect(await family(page)).toBe("just");
		await expect(page.locator(".just-top")).toBeVisible();
		release_classic();
		await expect.poll(() => family(page)).toBe("win98");
		await expect(page.locator(WIN98_MENUS)).toBeVisible();
		await page.waitForTimeout(100);
		// @ts-ignore
		expect(await page.evaluate(() => window.mixed_frames)).toBe(0);
	});
});

// D-048: what a start loads and creates.
for (const family of ["win98", "just"]) {
	test(`the ${family} start loads only what it uses`, async ({ page }) => {
		await page.addInitScript((family) => {
			if (family === "just") {
				localStorage["jspaint dev just"] = "true";
				localStorage["jspaint theme"] = "just-light.css";
			}
			window.created = [];
			window.AudioContext = class extends AudioContext {
				constructor() {
					super();
					window.created.push("AudioContext");
				}
			};
			const { getContext } = HTMLCanvasElement.prototype;
			HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
				if (type.startsWith("webgl")) {
					window.created.push(type);
				}
				return getContext.call(this, type, ...rest);
			};
		}, family);
		const files = [];
		page.on("request", (request) => { files.push(new URL(request.url()).pathname); });
		await page.goto("/");
		await page.waitForFunction((family) => document.querySelector(family === "just" ? ".just-toolbar" : ".tool.selected"), family);
		await page.waitForTimeout(500);
		const loaded = (name) => files.some((file) => file.includes(name));
		expect(await page.evaluate(() => window.created)).toEqual([]);
		for (const name of ["UPNG", "UTIF", "pako", "bmp.js", "anypalette", "chord", "98.custom-build.css", "just-text-editor", "just-text-html"]) {
			expect(loaded(name), name).toBe(false);
		}
		expect(loaded("/just/"), "the Just UI").toBe(family === "just");
		for (const name of ["win98-chrome.js", "$ToolBox.js", "$ColorBox.js", "edit-colors.js"]) {
			expect(files.some((file) => file === `/src/${name}`), name).toBe(family === "win98");
		}
		if (family === "just") { // nothing from the Win98 themes (D-052)
			expect(files.filter((file) => file.startsWith("/styles/themes/")).sort()).toEqual(["/styles/themes/just-light.css", "/styles/themes/just.css"]);
		}
	});
}

/* global main_canvas, pointer, showMessageBox */
test("the message box sound plays, and its audio context goes after it (D-048)", async ({ page }) => {
	await page.goto("/");
	await page.waitForFunction(() => document.querySelector(".tool.selected"));
	await page.evaluate(() => {
		window.contexts = [];
		window.AudioContext = class extends AudioContext {
			constructor() {
				super();
				window.contexts.push(this);
			}
			createBufferSource() {
				const source = super.createBufferSource();
				window.source = source;
				return source;
			}
		};
	});
	// (Without a user gesture the browser may refuse to play it: no error then,
	// also not when the context closes. The fixture fails on any.)
	await page.evaluate(() => { showMessageBox({ message: "Test" }); });
	await expect.poll(() => page.evaluate(() => window.source?.buffer?.duration ?? 0)).toBeGreaterThan(1);
	await expect.poll(() => page.evaluate(() => window.contexts.map(({ state }) => state)), { timeout: 8000 }).toEqual(["closed"]);
});

for (const family of ["win98", "just"]) {
	test(`the ${family} start never shows the canvas without its interface (D-048)`, async ({ page }) => {
		await page.addInitScript((family) => {
			if (family === "just") {
				localStorage["jspaint dev just"] = "true";
				localStorage["jspaint theme"] = "just-light.css";
			}
			window.bare_frames = 0;
			const look = () => {
				const canvas = document.querySelector(".main-canvas");
				if (canvas && getComputedStyle(canvas).visibility === "visible" && !document.querySelector(".menus")) {
					window.bare_frames++;
				}
				requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		}, family);
		// The interface's code arrives late.
		await page.route(/win98-chrome\.js|just\/just\.js/, async (route) => {
			await new Promise((resolve) => { setTimeout(resolve, 600); });
			await route.continue();
		});
		await page.goto("/");
		await expect(page.locator(".main-canvas")).toBeVisible();
		await expect(page.locator(".menus").first()).toBeVisible();
		expect(await page.evaluate(() => window.bare_frames)).toBe(0);
	});
}

test("the pointer is where the tools draw right after a Win98 start (D-048)", async ({ page }) => {
	await page.goto("/");
	await page.waitForFunction(() => document.querySelector(".tool.selected"));
	const box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(box.x + 100, box.y + 50);
	await page.mouse.move(box.x + 120, box.y + 60, { steps: 3 });
	const [x, y] = await page.evaluate(() => [pointer.x, pointer.y]);
	expect(Math.abs(x - 120)).toBeLessThanOrEqual(1);
	expect(Math.abs(y - 60)).toBeLessThanOrEqual(1);
});

test("a PNG is saved even if its encoder cannot load (D-048)", async ({ page, context, guard }) => {
	guard.allowErrors.push(/UPNG|png-codec|Failed to load resource|browser's PNG encoder|Service Worker/);
	await context.route(/UPNG|png-codec/, (route) => route.abort());
	await page.goto("/");
	await page.waitForFunction(() => document.querySelector(".tool.selected"));
	expect(await page.evaluate(async () => {
		const { write_image_file } = await import("/src/functions.js");
		return new Promise((resolve) => { write_image_file(main_canvas, "image/png", (blob) => { resolve(blob.type || blob.size); }); });
	})).toBe("image/png");
});
