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
