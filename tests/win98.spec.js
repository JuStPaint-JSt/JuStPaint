// The Win98 interface: Tool Box, Color Box, menus and Edit Colors, and what they leave behind; the app's start.
/* global $colorbox, current_history_node, main_canvas, main_ctx, palette:writable, pointer_active, pointers, selection */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, menu, openApp, openJust, selectTool, start_in } from "./helpers.js";

const EDIT_COLORS = ".edit-colors-window";

/** @param {import("@playwright/test").Page} page */
const set_theme = async (page, name) => {
	await page.evaluate((name) => import("/src/theme.js").then((theme) => { theme.set_theme(name); }), name);
	await page.waitForFunction((name) => getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").includes(`"${name}"`), name);
};

// What is made again and again must leave no listeners: they keep what it was, and run at every event.
for (const [name, use] of /** @type {const} */ ([
	["a theme change", async (page) => { await set_theme(page, "classic.css"); await set_theme(page, "modern.css"); }],
	["the pointer over a tool", async (page) => { await page.locator(".tool").first().hover(); await page.locator(".canvas-area").hover(); }],
])) {
	test(`${name} leaves nothing listening`, async ({ page }) => {
		await openApp(page);
		const listeners = () => page.evaluate(() => [window, ...document.querySelectorAll(".tool")]
			.flatMap((target) => Object.values($._data(target, "events"))).reduce((sum, { length }) => sum + length, 0));
		await use(page);
		const after_one = await listeners();
		await use(page);
		await use(page);
		expect(await listeners()).toBe(after_one);
	});
}

test("every color swatch is drawn again when the theme changes", async ({ page }) => {
	await openApp(page);
	const drawn = () => page.evaluate(() => [...document.querySelectorAll(".swatch")].filter((swatch) => {
		const canvas = swatch.querySelector("canvas");
		return canvas.width === swatch.clientWidth && canvas.height === swatch.clientHeight && canvas.getContext("2d").getImageData(0, 0, 1, 1).data[3] === 255;
	}).length);
	// 28 of the palette and the two colors in use (the third is not set).
	await expect.poll(drawn).toBe(30);
	await page.evaluate(() => {
		for (const canvas of document.querySelectorAll(".swatch canvas")) {
			canvas.width = 1;
		}
	});
	expect(await drawn()).toBe(0);
	await set_theme(page, "classic.css");
	await expect.poll(drawn).toBe(30);
});

test("a new theme resets the palette together with the look, not before", async ({ page, context }) => {
	await openApp(page);
	let release;
	const held = new Promise((resolve) => { release = resolve; });
	await context.route("**/styles/themes/classic.css", async (route) => { await held; await route.continue(); });
	const first_color = () => page.evaluate(() => [palette[0], document.querySelector(".color-button").dataset.color]);
	await page.evaluate(() => {
		palette = ["#123456", ...palette.slice(1)];
		$colorbox.rebuild_palette();
		import("/src/theme.js").then((theme) => { theme.set_theme("classic.css"); });
	});
	await page.waitForTimeout(300);
	expect(await first_color()).toEqual(["#123456", "#123456"]);
	release();
	await expect.poll(first_color).toEqual(["rgb(0,0,0)", "rgb(0,0,0)"]);
});

for (const theme of ["modern.css", "classic.css", "just-light.css"]) {
	test(`${theme} that comes late at the start: the interface waits for it and is measured under it`, async ({ page, context }) => {
		await start_in(page, theme);
		await page.addInitScript(() => {
			window.unstyled_frames = 0;
			const look = () => {
				const canvas = document.querySelector(".main-canvas");
				if (canvas && getComputedStyle(canvas).visibility === "visible" && !getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded")) {
					window.unstyled_frames++;
				}
				requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		});
		const sizes = async () => {
			await page.goto("/");
			await page.waitForFunction((theme) => document.querySelector(".tool.selected, .just-toolbar") && getComputedStyle(document.documentElement).getPropertyValue("--theme-loaded").includes(theme), theme);
			await page.waitForTimeout(200);
			return page.evaluate(() => [...document.querySelectorAll(".main-canvas, .handle, .grab-region, .swatch canvas, .palette")].map((element) => {
				const { x, y, width, height } = element.getBoundingClientRect();
				return [element.className, x, y, width, height, element.width].join(" ");
			}));
		};
		const in_time = await sizes();
		await context.route(`**/styles/themes/${theme}`, async (route) => { await new Promise((resolve) => { setTimeout(resolve, 1000); }); await route.continue(); });
		expect(await sizes()).toEqual(in_time);
		expect(await page.evaluate(() => window.unstyled_frames)).toBe(0);
	});
}

test("a closed Edit Colors window draws nothing any more", async ({ page }) => {
	await openApp(page);
	await menu(page, "Colors", "Edit Colors...");
	await expect(page.locator(EDIT_COLORS)).toBeVisible();
	const drawn_at_a_pointer_release = () => page.evaluate(() => {
		let drawn = 0;
		const { fillRect } = CanvasRenderingContext2D.prototype;
		CanvasRenderingContext2D.prototype.fillRect = function (...args) {
			drawn++;
			fillRect.apply(this, args);
		};
		$(window).triggerHandler("pointerup");
		CanvasRenderingContext2D.prototype.fillRect = fillRect;
		return drawn;
	});
	expect(await drawn_at_a_pointer_release()).toBeGreaterThan(1000);
	await page.locator(EDIT_COLORS).getByRole("button", { name: "Cancel" }).click();
	expect(await drawn_at_a_pointer_release()).toBe(0);
});

test("Edit Colors: Alt+B and Alt+C go to the basic and the custom colors, to the last one there", async ({ page }) => {
	await openApp(page);
	await menu(page, "Colors", "Edit Colors...");
	const focus = () => page.evaluate(() => {
		const grid = document.activeElement.closest(".color-grid");
		return [grid?.id, [...grid?.children ?? []].indexOf(document.activeElement)];
	});
	await page.locator("#basic-colors .swatch").nth(10).click();
	await page.keyboard.press("Alt+c");
	expect(await focus()).toEqual(["custom-colors", 0]);
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Alt+b");
	expect(await focus()).toEqual(["basic-colors", 10]);
	await page.keyboard.press("Alt+c");
	expect(await focus()).toEqual(["custom-colors", 1]);
});

test("Edit Colors: a click on a basic color does not make the next custom color overwrite the first", async ({ page }) => {
	await openApp(page);
	await menu(page, "Colors", "Edit Colors...");
	await page.locator(EDIT_COLORS).getByRole("button", { name: "Define Custom Colors" }).click();
	for (const i of [0, 1, 2]) {
		await page.locator("#basic-colors .swatch").nth(i).click();
		await page.locator(EDIT_COLORS).getByRole("button", { name: "Add To Custom Colors" }).click();
	}
	const taken = await page.locator("#custom-colors .swatch").evaluateAll((swatches) => swatches.flatMap((swatch, i) => swatch.dataset.color === "#FFFFFF" ? [] : i));
	expect(taken).toEqual([0, 1, 8]); // (first down, then to the right: 8 is under 0)
});

test("a canceled Open dialog leaves nothing in the page", async ({ page }) => {
	await openApp(page);
	const canceled = page.evaluate(() => new Promise((resolve) => { window.addEventListener("cancel", () => { resolve("yes"); }); }));
	await menu(page, "File", "Open"); // (Without a window the browser cancels its file dialog by itself.)
	expect(await canceled).toBe("yes");
	await expect(page.locator("input[type=file]")).toHaveCount(0);
});

for (const [name, open] of /** @type {const} */ ([["Win98", openApp], ["Just", openJust]])) {
	test(`${name}: the menus give screen readers valid shortcuts`, async ({ page }) => {
		await open(page);
		const shortcuts = await page.locator(".menu-item[aria-keyshortcuts]").evaluateAll((items) => items.map((item) => item.getAttribute("aria-keyshortcuts")).filter(Boolean));
		expect(shortcuts.length).toBeGreaterThan(15);
		expect(shortcuts.filter((keys) => !/^((Control|Alt|Shift)\+)*([A-Z0-9]|F\d+|Delete|Page(Up|Down))$/.test(keys))).toEqual([]);
	});
}

test("Modern: the arrow keys show the menu and the item they are on, and only those", async ({ page }) => {
	await openApp(page);
	await set_theme(page, "modern.css");
	const marked = () => page.locator(".menu-button:visible, .menu-item:visible").evaluateAll((elements) => elements
		.filter((element) => getComputedStyle(element).backgroundColor !== "rgba(0, 0, 0, 0)")
		.map((element) => (element.querySelector(".menu-item-label") ?? element).textContent));
	await page.keyboard.press("Alt+e");
	expect(await marked()).toEqual(["Edit", "Undo"]);
	await page.keyboard.press("ArrowDown");
	expect(await marked()).toEqual(["Edit", "Repeat"]);
	await page.locator(".menu-item:visible", { hasText: "Select All" }).hover();
	expect(await marked()).toEqual(["Edit", "Select All"]);
	await page.keyboard.press("ArrowDown");
	expect(await marked()).toEqual(["Edit", "Copy To..."]);
	await page.keyboard.press("Escape");
	expect(await marked()).toEqual(["Edit"]);
});

test("a new picture has the size of the last one; a damaged stored size is ignored", async ({ page }) => {
	const size_in_a_new_session = async (name) => {
		await openApp(page, `#local:${name}`);
		await page.reload();
		await page.waitForFunction(() => document.querySelector(".tool.selected"));
		return page.evaluate(() => [main_canvas.width, main_canvas.height]);
	};
	expect(await size_in_a_new_session("1")).toEqual([683, 384]);
	await page.evaluate(() => import("/src/functions.js").then(({ resize_canvas_and_save_dimensions }) => { resize_canvas_and_save_dimensions(300, 200); }));
	expect(await size_in_a_new_session("2")).toEqual([300, 200]);
	await page.evaluate(() => { localStorage.height = "{"; });
	expect(await size_in_a_new_session("3")).toEqual([683, 384]);
});

test("a second finger takes the first one's fill back: at once for good, later as Undo does", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Fill With Color");
	const fill_with_two_fingers = (pause) => page.evaluate(async (pause) => {
		const { left, top } = main_canvas.getBoundingClientRect();
		const finger = (type, pointerId) => {
			main_canvas.dispatchEvent(new PointerEvent(type, {
				bubbles: true, pointerId, pointerType: "touch", isPrimary: pointerId === 1, buttons: type === "pointerup" ? 0 : 1, clientX: left + 50 * pointerId, clientY: top + 50,
			}));
		};
		finger("pointerdown", 1);
		const filled = main_ctx.getImageData(9, 9, 1, 1).data[0] < 9;
		await new Promise((resolve) => { setTimeout(resolve, pause); });
		finger("pointerdown", 2);
		const fingers = pointers.length;
		finger("pointerup", 1);
		finger("pointerup", 2);
		const taken_back = main_ctx.getImageData(9, 9, 1, 1).data[0] > 250;
		return { filled, fingers, taken_back, pointer_active, kept: current_history_node.futures.length };
	}, pause);
	expect(await fill_with_two_fingers(0)).toEqual({ filled: true, fingers: 2, taken_back: true, pointer_active: false, kept: 0 });
	expect(await fill_with_two_fingers(600)).toEqual({ filled: true, fingers: 2, taken_back: true, pointer_active: false, kept: 1 });
});

test("the Fonts window lists every font family once, in alphabetical order", async ({ page }) => {
	await page.addInitScript(() => {
		window.queryLocalFonts = () => Promise.resolve(["Noto", "Arial", "Źródło", "Zen", "Noto", "éclair", "Dosis"].map((family) => /** @type {any} */ ({ family })));
	});
	await openApp(page);
	await selectTool(page, "Text");
	await dragOnCanvas(page);
	await expect(page.locator(".font-box option")).toHaveText(["Arial", "Dosis", "éclair", "Noto", "Zen", "Źródło"]);
	await expect(page.locator(".font-box select")).toHaveValue('"Arial"');
});

test("a Windows .theme file gives the window and the menus its colors", async ({ page }) => {
	await openApp(page);
	const colors = () => page.evaluate(() => [document.documentElement, document.querySelector(".menu-popup")].map((element) => {
		const style = getComputedStyle(element);
		return ["--ButtonFace", "--Menu", "--MenuText"].map((name) => style.getPropertyValue(name));
	}));
	// (Its reader loads with the first such file, and a menu that was open before follows, too.)
	expect(await page.evaluate(() => "parseThemeFileString" in window)).toBe(false);
	await page.locator(".menu-button").first().click();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.evaluate(() => import("/src/functions.js").then(({ open_from_file }) => {
		open_from_file(new File(["[Control Panel\\Colors]\r\nButtonFace=10 120 130\r\nMenu=20 90 80\r\nMenuText=250 240 5\r\n"], "Sea.theme"));
	}));
	await expect.poll(async () => (await colors())[0]).toEqual(["rgb(10, 120, 130)", "rgb(20, 90, 80)", "rgb(250, 240, 5)"]);
	expect((await colors())[1]).toEqual((await colors())[0]);
	await page.locator(".menu-button").first().click();
	expect(await colors()).toEqual([["rgb(10, 120, 130)", "rgb(20, 90, 80)", "rgb(250, 240, 5)"], ["rgb(10, 120, 130)", "rgb(20, 90, 80)", "rgb(250, 240, 5)"]]);
});

for (const [name, open] of /** @type {const} */ ([["Win98", openApp], ["Just", openJust]])) {
	test(`${name}: a closed window leaves no listeners behind`, async ({ page }) => {
		await page.addInitScript(() => {
			window.listening = 0;
			const { addEventListener } = window;
			window.addEventListener = function (type, listener, options) {
				window.listening++;
				options?.signal?.addEventListener("abort", () => { window.listening--; });
				return addEventListener.call(this, type, listener, options);
			};
		});
		await open(page);
		const open_and_close = () => page.evaluate(async () => {
			const { showMessageBox } = await import("/src/msgbox.js");
			const before = window.listening;
			const { $window } = showMessageBox({ message: "Hello" });
			const while_open = window.listening;
			$window.close();
			await new Promise((resolve) => { setTimeout(resolve, 300); });
			return [while_open > before, window.listening - before];
		});
		await open_and_close(); // (jQuery's own ones, one for all of a kind)
		expect(await open_and_close()).toEqual([true, 0]);
	});
}

test("a window closed with Escape while it is dragged leaves nothing dragging", async ({ page }) => {
	await openApp(page);
	await page.evaluate(async () => { (await import("/src/msgbox.js")).showMessageBox({ message: "Hello" }); });
	const { x, y } = await page.locator(".window:visible .window-title", { hasText: /./ }).last().boundingBox();
	await page.mouse.move(x + 5, y + 5);
	await page.mouse.down();
	await page.mouse.move(x + 60, y + 60, { steps: 3 });
	await expect(page.locator("body.dragging")).toHaveCount(1);
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await expect(page.locator("body.dragging")).toHaveCount(0);
});

test("a selection does not jump after View > Tool Box or Color Box", async ({ page }) => {
	await openApp(page);
	await selectTool(page, "Select");
	const drag = async (from, to) => {
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		await page.mouse.move(x + from, y + from);
		await page.mouse.down();
		await page.mouse.move(x + to, y + to, { steps: 4 });
		await page.mouse.up();
	};
	await drag(50, 150);
	const place = () => page.evaluate(() => [selection.x, selection.y]);
	let [at] = await place();
	for (const key of ["Control+t", "Control+l", "Control+t", "Control+l"]) {
		await page.keyboard.press(key);
		await drag(at + 40, at + 60);
		at += 20;
		expect(await place(), key).toEqual([at, at]);
	}
});

// Selecting a free-form shape and then with Ctrl a rectangle is one step with two icons: the left half of one, the right half of the other.
test("History: a step of two tools shows a half of each icon, where one icon would be", async ({ page }) => {
	await openApp(page);
	const name = "Two tools";
	await page.evaluate(async (name) => {
		const { show_document_history, undoable } = await import("/src/functions.js");
		undoable({ name, icon: ["p_free.gif", "p_sel.gif"] });
		await show_document_history();
	}, name);
	const icons = page.locator(".history-entry", { hasText: name }).locator(".history-entry-icon-area");
	await expect.poll(() => icons.locator("img").evaluateAll((images) => images.map(({ naturalWidth }) => naturalWidth))).toEqual([15, 15]);
	const shown = await icons.screenshot();
	// As upstream drew it: on a canvas of 16 x 16.
	await icons.evaluate((area) => {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 16;
		const ctx = canvas.getContext("2d");
		area.querySelectorAll("img").forEach((image, i) => { ctx.drawImage(image, i * 8, 0, 8, 16, i * 8, 0, 8, 16); });
		area.replaceChildren(canvas);
	});
	expect(shown.equals(await icons.screenshot())).toBe(true);
});
