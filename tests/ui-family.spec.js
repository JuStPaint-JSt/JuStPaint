// UI families (D-031, D-036): the Win98 chrome and the Just chrome share one
// engine; each is built only when its family is in use.
/* global current_history_node, main_canvas, root_history_node, selected_tool */
import { globSync, readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { canvasHash, closeMenus, dragOnCanvas, menu, openApp, openJust, start_in } from "./helpers.js";

const family = (page) => page.evaluate(() => document.documentElement.dataset.uiFamily);
/** The Win98 menu bar (the Just one lives in .just-menu-row). */
const WIN98_MENUS = ".vertical > .menus";

/** The stylesheet that is loaded. */
const stylesheet = (page) => page.evaluate(() =>
	getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").replace(/['"]+/g, "").trim());

/** The color the page gives the installed app's title bar. */
const title_bar = (page) => page.evaluate(() => /** @type {HTMLMetaElement[]} */ ([...document.querySelectorAll("meta[name='theme-color']")])
	.find((meta) => matchMedia(meta.media || "all").matches)?.content);
/** The Just window's color, from its stylesheet. */
const window_color = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--just-window").trim());

// Which interface a start shows (D-067).
for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
	test(`the first start: the Just UI, ${colorScheme} as the system`, async ({ page }) => {
		// (Upstream had a theme for the season: R09.)
		await page.clock.setFixedTime(new Date("2026-12-24T12:00:00"));
		await page.emulateMedia({ colorScheme });
		await page.goto("/");
		await expect(page.locator(".just-toolbar")).toBeVisible();
		expect(await family(page)).toBe("just");
		await expect.poll(() => stylesheet(page)).toBe(`just-${colorScheme}.css`);
		// The title bar has that color already before any script runs.
		expect(await title_bar(page)).toBe(await window_color(page));
		expect(await (await page.request.get("/")).text())
			.toContain(`<meta name="theme-color" content="${await window_color(page)}" media="(prefers-color-scheme: ${colorScheme})">`);
		await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
		await expect(page.locator(".just-settings").getByLabel("Use system setting")).toBeChecked();
		// It follows the system at once, and is not stored: nobody chose it.
		await page.emulateMedia({ colorScheme: colorScheme === "dark" ? "light" : "dark" });
		await expect.poll(() => stylesheet(page)).toBe(`just-${colorScheme === "dark" ? "light" : "dark"}.css`);
		expect(await page.evaluate(() => localStorage.getItem("jspaint theme"))).toBe(null);
	});
}

test("the title bar never shows another color at a start, also after a theme change (Q107)", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	// Every color the page gives the title bar, from the first tag on.
	await page.addInitScript(() => {
		window.title_bar_colors = [];
		new MutationObserver(() => {
			const color = [...document.querySelectorAll("meta[name='theme-color']")].find((meta) => matchMedia(meta.media || "all").matches)?.content;
			if (color && color !== window.title_bar_colors.at(-1)) {
				window.title_bar_colors.push(color);
			}
		}).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
	});
	const colors = async () => {
		await expect(page.locator(".just-toolbar, .tool.selected").first()).toBeVisible();
		return page.evaluate(() => window.title_bar_colors);
	};
	await page.goto("/");
	expect(await colors()).toEqual(["#f3f3f3"]);
	for (const [theme, color] of [["just-dark.css", "#202020"], ["classic.css", "#000080"], ["just-light.css", "#f3f3f3"], ["just-dark.css", "#202020"]]) {
		await page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
		await expect.poll(() => stylesheet(page)).toBe(theme);
		await expect.poll(() => title_bar(page)).toBe(color);
		await page.reload();
		expect(await colors(), theme).toEqual([color]);
	}
	// As the system: its color, also when that has changed meanwhile.
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("just-system"); });
	await expect.poll(() => title_bar(page)).toBe("#f3f3f3");
	await page.emulateMedia({ colorScheme: "dark" });
	await page.reload();
	expect(await colors()).toEqual(["#202020"]);
});

test("a theme chosen before 2.0 stays, one that is gone does not (R09, D-032)", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/");
	for (const [saved, shown] of [["system", "modern-dark.css"], ["classic.css", "classic.css"], ["dark.css", "dark.css"], ["modern.css", "modern.css"],
		["modern-dark.css", "modern-dark.css"], ["just-light.css", "just-light.css"], ["just-system", "just-dark.css"], ["winter.css", "just-dark.css"]]) {
		await page.evaluate((saved) => { localStorage["jspaint theme"] = saved; }, saved);
		await page.reload();
		await expect(page.locator(shown.startsWith("just") ? ".just-toolbar" : ".tool.selected")).toBeVisible();
		await expect.poll(() => stylesheet(page), saved).toBe(shown);
		expect(await title_bar(page), saved).toBe(shown.startsWith("just") ? await window_color(page) : "#000080");
	}
	expect(requests.filter((p) => /winter|occult|bubblegum|red-wine|blue\.css/.test(p))).toEqual([]);
});

test.describe("on a phone (D-090)", () => {
	test.use({ viewport: { width: 412, height: 780 }, isMobile: true, hasTouch: true });

	test("the first start is the Just UI; the Win98 one can be chosen, and stays", async ({ page }) => {
		await page.addInitScript(() => { localStorage["canvas noise notice off"] = "1"; });
		await page.goto("/");
		await expect(page.locator(".just-toolbar")).toBeVisible();
		await page.locator(".just-open-settings").tap();
		await page.locator(".just-settings").getByLabel("Classic Light").tap();
		await expect(page.locator(".tool.selected")).toBeVisible();
		await page.reload();
		await expect(page.locator(".tool.selected")).toBeVisible();
		expect(await family(page)).toBe("win98");
	});
});

test("a small window with a mouse is not a phone", async ({ page }) => {
	await page.setViewportSize({ width: 500, height: 450 });
	await page.goto("/");
	await expect(page.locator(".just-toolbar")).toBeVisible();
});

test("the Win98 family never loads the Just UI", async ({ page }) => {
	const requests = [];
	page.on("request", (r) => requests.push(new URL(r.url()).pathname));
	await openApp(page);
	expect(await family(page)).toBe("win98");
	await expect(page.locator(WIN98_MENUS)).toBeVisible();
	expect(requests.filter((p) => p.includes("/src/just/"))).toEqual([]);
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

test("if the Just UI cannot load, the Win98 UI is used for now (D-036)", async ({ page, context, guard }) => {
	guard.allowErrors.push(/just\.js|Failed to load|Failed to fetch|Service Worker/);
	// WHY context.route: it also sees the Service Worker's requests.
	await context.route("**/src/just/just.js", (route) => route.abort());
	await start_in(page, "just-light.css");
	await page.goto("/");
	await expect(page.locator(".window:visible", { hasText: "Failed to load the Just interface" })).toHaveCount(1);
	await expect.poll(() => family(page)).toBe("win98");
	await expect(page.locator(WIN98_MENUS)).toBeVisible();
	await expect(page.locator(".tools-component")).toBeVisible();
	// The choice is kept: a later start tries the Just UI again.
	expect(await page.evaluate(() => localStorage["jspaint theme"])).toBe("just-light.css");
});

test.describe("theme changes", () => {
	// WHY no service worker: it would answer the stylesheet requests the test
	// holds back.
	test.use({ serviceWorkers: "block" });

	test("a family change never shows a chrome without its stylesheet (Q42)", async ({ page }) => {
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
		await start_in(page, family === "just" ? "just-light.css" : "system");
		await page.addInitScript(() => {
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
		});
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
		for (const name of ["win98-chrome.js", "win98-menus.js", "$ToolBox.js", "$ColorBox.js", "edit-colors.js"]) {
			expect(files.some((file) => file === `/src/${name}`), name).toBe(family === "win98");
		}
		if (family === "just") { // nothing from the Win98 themes (D-052)
			expect(files.filter((file) => file.startsWith("/styles/themes/")).sort()).toEqual(["/styles/themes/just-light.css", "/styles/themes/just.css"]);
		}
		// Nor does a line with the Pencil, the tool one starts with, need WebGL.
		await dragOnCanvas(page);
		expect(await page.evaluate(() => [current_history_node.name, window.created])).toEqual(["Pencil", []]);
	});
}

// WHY: a single character above U+00FF (an arrow, an em-dash, an emoji, also in a comment) makes the browser keep
// all of the file with two bytes for each character. Written as \u2588 or \u{1F313} it costs nothing.
test("our scripts have no character above U+00FF", () => {
	const wide = globSync("app/src/**/*.js").flatMap((file) =>
		readFileSync(file, "utf8").split("\n").flatMap((line, i) => (/[^\0-\xFF]/.test(line) ? `${file}:${i + 1}: ${line.trim()}` : [])));
	expect(wide).toEqual([]);
});

/* global make_canvas, pointer, showMessageBox */
test("the message box sound plays, and its audio context goes after it (D-048)", async ({ page }) => {
	await openApp(page);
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
		await start_in(page, family === "just" ? "just-light.css" : "system");
		await page.addInitScript(() => {
			window.bare_frames = 0;
			const look = () => {
				const canvas = document.querySelector(".main-canvas");
				if (canvas && getComputedStyle(canvas).visibility === "visible" && !document.querySelector(".menus")) {
					window.bare_frames++;
				}
				requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		});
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
	await start_in(page, "system");
	await page.goto("/");
	await page.waitForFunction(() => document.querySelector(".tool.selected"));
	const box = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(box.x + 100, box.y + 50);
	await page.mouse.move(box.x + 120, box.y + 60, { steps: 3 });
	const [x, y] = await page.evaluate(() => [pointer.x, pointer.y]);
	expect(Math.abs(x - 120)).toBeLessThanOrEqual(1);
	expect(Math.abs(y - 60)).toBeLessThanOrEqual(1);
});

for (const worker of [true, false]) {
	test(`a PNG is packed ${worker ? "in a Worker, not on the page's thread" : "on the page's thread where there is no Worker"}: every pixel, as it was when saving began (D-086)`, async ({ page }) => {
		if (!worker) {
			await page.addInitScript(() => { delete window.OffscreenCanvas; window.Worker = class { constructor() { throw new Error("none here"); } }; });
		}
		await openApp(page);
		const result = await page.evaluate(async () => {
			const { get_image_blob } = await import("/src/functions.js");
			const canvas = make_canvas(300, 200);
			for (let i = 0; i < 300; i++) {
				canvas.ctx.fillStyle = `hsl(${i * 7} 80% 50% / ${i < 150 ? 1 : 0.5})`;
				canvas.ctx.fillRect(i, i % 50, 1, 100);
			}
			const before = canvas.ctx.getImageData(0, 0, 300, 200).data;
			const file = get_image_blob(canvas, "image/png");
			canvas.ctx.fillRect(0, 0, 300, 200); // (a stroke right after)
			const image = await createImageBitmap(await file);
			const read = make_canvas(300, 200);
			read.ctx.drawImage(image, 0, 0);
			const after = read.ctx.getImageData(0, 0, 300, 200).data;
			// (A tolerance: Brave alters what is read, D-035.)
			return { different: before.filter((value, i) => Math.abs(value - after[i]) > 3).length, on_page: typeof window.UPNG !== "undefined" };
		});
		expect(result).toEqual({ different: 0, on_page: !worker });
	});
}

test("closing the window while a PNG is packed asks first; after that it does not (D-086)", async ({ page }) => {
	// The Worker gets the picture when the test says so.
	await page.addInitScript(() => {
		window.Worker = class extends Worker {
			postMessage(message, transfer) {
				if (message instanceof ImageBitmap) {
					window.go_on = () => { super.postMessage(message, transfer); };
				} else {
					super.postMessage(message, transfer);
				}
			}
		};
	});
	await openApp(page);
	await page.locator(".main-canvas").click(); // (without a click the browser never asks)
	const questions = [];
	page.on("dialog", (dialog) => {
		questions.push(dialog.type());
		dialog.dismiss();
	});
	await page.evaluate(async () => {
		const { get_image_blob } = await import("/src/functions.js");
		get_image_blob(main_canvas, "image/png").then((blob) => { window.packed = blob.size; });
	});
	await page.waitForFunction(() => window.go_on);
	await page.close({ runBeforeUnload: true });
	await expect.poll(() => questions).toEqual(["beforeunload"]);
	await page.evaluate(() => { window.go_on(); });
	await expect.poll(() => page.evaluate(() => window.packed), { timeout: 20_000 }).toBeGreaterThan(50);
	const closed = page.waitForEvent("close");
	await page.close({ runBeforeUnload: true });
	await closed;
	expect(questions).toHaveLength(1);
});

test("a PNG is saved even if its encoder cannot load (D-048)", async ({ page, context, guard }) => {
	guard.allowErrors.push(/UPNG|png-codec|Failed to load resource|browser's PNG encoder|Service Worker/);
	await context.route(/UPNG|png-codec/, (route) => route.abort());
	await openApp(page);
	expect(await page.evaluate(async () => {
		const { write_image_file } = await import("/src/functions.js");
		return new Promise((resolve) => { write_image_file(main_canvas, "image/png", (blob) => { resolve(blob.type || blob.size); }); });
	})).toBe("image/png");
});

/** Where an open window is, or null. */
const place_of = async (page, selector) => {
	const box = await page.locator(selector).boundingBox({ timeout: 2000 }).catch(() => null);
	return box && [Math.round(box.x), Math.round(box.y)];
};

test("open windows stay where they are when the UI family changes, as its own version (D-091)", async ({ page }) => {
	await page.setViewportSize({ width: 1300, height: 800 });
	await openJust(page);
	await dragOnCanvas(page);
	const set_theme = (theme) => page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
	await page.evaluate(async () => {
		const { show_document_history, show_news } = await import("/src/functions.js");
		await show_news();
		await show_document_history();
	});
	for (const [selector, left] of [[".news-window", 40], [".just-history", 740]]) {
		await page.locator(selector).evaluate((element, left) => { Object.assign(element.style, { left: `${left}px`, top: "60px" }); }, left);
	}
	for (const [theme, history, other] of [["classic.css", ".history-window", ".just-history"], ["modern-dark.css", ".history-window", ".just-history"], ["just-dark.css", ".just-history", ".history-window"], ["modern.css", ".history-window", ".just-history"]]) {
		await set_theme(theme);
		await expect(page.locator(history), theme).toBeVisible();
		await expect(page.locator(other), theme).toHaveCount(0);
		await expect(page.locator(".news-window .just-news-side"), theme).toHaveCount(theme.startsWith("just") ? 1 : 0);
		await expect.poll(() => place_of(page, history), theme).toEqual([740, 60]);
		await expect.poll(() => place_of(page, ".news-window"), theme).toEqual([40, 60]);
	}
	// It works: a click goes back to the start.
	await page.locator(".history-window .history-entry").first().click();
	expect(await page.evaluate(() => current_history_node === root_history_node)).toBe(true);
	// A closed one does not come back.
	await page.locator(".history-window .window-close-button").click();
	await page.locator(".news-window .window-close-button").click();
	await set_theme("just-light.css");
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await expect(page.locator(".just-history, .history-window, .news-window")).toHaveCount(0);
});

test("the keys stay with the picture when an open History changes its look", async ({ page }) => {
	await openJust(page);
	await dragOnCanvas(page);
	await page.evaluate(async () => { await (await import("/src/functions.js")).show_document_history(); });
	await page.mouse.click(900, 700); // (beside the picture)
	const set_theme = (theme) => page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
	for (const [theme, history] of [["classic.css", ".history-window"], ["just-light.css", ".just-history"]]) {
		await page.evaluate(() => { document.activeElement?.blur(); });
		await set_theme(theme);
		await expect(page.locator(history), theme).toBeVisible();
		await expect.poll(() => page.evaluate(() => document.activeElement === document.body), theme).toBe(true);
	}
	await page.keyboard.press("Control+z");
	expect(await page.evaluate(() => current_history_node === root_history_node)).toBe(true);
});

test("the UI changes again while the windows of the first change still load: one of each is left", async ({ page }) => {
	await page.route("**/just-history.js", async (route) => { await new Promise((done) => { setTimeout(done, 1200); }); await route.continue(); });
	await page.route("**/just-news.js", async (route) => { await new Promise((done) => { setTimeout(done, 1200); }); await route.continue(); });
	await openApp(page);
	await page.evaluate(async () => {
		const { show_document_history, show_news } = await import("/src/functions.js");
		await show_news();
		await show_document_history();
		const { set_theme } = await import("/src/theme.js");
		set_theme("just-light.css");
	});
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await page.waitForTimeout(3000);
	await expect(page.locator(".just-history")).toHaveCount(0);
	await expect(page.locator(".history-window")).toHaveCount(1);
	await expect(page.locator(".news-window")).toHaveCount(1);
	await expect(page.locator(".just-news-side")).toHaveCount(0);
});

test("the Win98 polygon: two taps of a finger 300 ms apart are two points, as upstream (D-031)", async ({ page }) => {
	await openApp(page);
	await page.locator('[title="Polygon"]').first().click();
	const points = await page.evaluate(async () => {
		const { left, top } = main_canvas.getBoundingClientRect();
		const send = (type, x, y) => main_canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: "touch", pointerId: 5, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX: left + x, clientY: top + y }));
		send("pointerdown", 50, 50); send("pointermove", 150, 50); send("pointerup", 150, 50);
		await new Promise((done) => { setTimeout(done, 450); });
		send("pointerdown", 150, 120); send("pointerup", 150, 120);
		await new Promise((done) => { setTimeout(done, 300); });
		send("pointerdown", 150, 120); send("pointerup", 150, 120);
		return selected_tool.points.length;
	});
	expect(points).toBe(4);
});

test("Settings > Classic interface follows the system with the Classic look (D-092 Am. 1)", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/");
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	const names = await page.locator(".just-settings label", { hasText: /Classic|Modern/ }).allTextContents();
	expect(names).toEqual(["Classic - follow the system setting", "Classic Light", "Classic Dark", "Modern Light", "Modern Dark"]);
	await page.locator(".just-settings").getByLabel("Classic - follow the system setting").click();
	await expect.poll(() => stylesheet(page)).toBe("dark.css");
	await page.emulateMedia({ colorScheme: "light" });
	await expect.poll(() => stylesheet(page)).toBe("classic.css");
	expect(await page.evaluate(() => localStorage["jspaint theme"])).toBe("classic-system");
});

test("System keeps the look in use, Classic or Modern (D-092)", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await openApp(page);
	for (const [name, light, dark] of [["Classic Dark", "classic.css", "dark.css"], ["Modern Light", "modern.css", "modern-dark.css"]]) {
		await menu(page, "Extras", "Themes", name);
		await menu(page, "Extras", "Themes", "System");
		await expect.poll(() => stylesheet(page), name).toBe(light);
		await page.emulateMedia({ colorScheme: "dark" });
		await expect.poll(() => stylesheet(page), name).toBe(dark);
		await page.reload();
		await expect(page.locator(".tool.selected")).toBeVisible();
		await expect.poll(() => stylesheet(page), name).toBe(dark);
		await page.emulateMedia({ colorScheme: "light" });
		await expect.poll(() => stylesheet(page), name).toBe(light);
	}
});
