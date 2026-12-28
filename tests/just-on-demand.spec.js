// What a start of the Just UI does not load or build (D-048): it comes with its first use, and
// neither the first click nor a failure may get lost.
import { test, expect } from "./fixtures.js";
import { openJust } from "./helpers.js";

// (It would answer the requests that a test holds back.)
test.use({ serviceWorkers: "block" });

const dialog = (page) => page.locator("dialog.just-dialog[open]");
/** The windows, how each is opened and the file its code is in. @type {[string, string, (page: import("@playwright/test").Page) => Promise<unknown>][]} */
const WINDOWS = [
	["Image Properties", "just-dialogs.js", (page) => page.keyboard.press("Control+e")],
	["Resize and Skew", "just-dialogs.js", (page) => page.locator(".just-group-image .just-big:not(.just-group-collapsed)").click()],
	["Edit colors", "just-edit-colors.js", (page) => page.locator(".just-edit-colors").click()],
];

test("a start does not ask for the code of the windows; the first use does, once", async ({ page }) => {
	const asked = [];
	page.on("request", (request) => { asked.push(new URL(request.url()).pathname.split("/").pop()); });
	await openJust(page);
	await page.waitForTimeout(500);
	for (const name of ["just-dialogs.js", "just-edit-colors.js", "just-welcome.js", "just-history.js", "just-layers.js", "just-news.js", "just-recent.js", "just-remove-background.js", "just-text-editor.js"]) {
		expect(asked, name).not.toContain(name);
	}
	for (const [title, , open] of [...WINDOWS, ...WINDOWS]) {
		await open(page);
		await expect(dialog(page).locator("h2")).toHaveText(title);
		// (With its styles from the first moment on: they are in just.css.)
		expect((await dialog(page).boundingBox()).width).toBeGreaterThan(250);
		await page.keyboard.press("Escape");
		await expect(page.locator("dialog")).toHaveCount(0);
	}
	expect(asked.filter((name) => name === "just-dialogs.js" || name === "just-edit-colors.js").sort()).toEqual(["just-dialogs.js", "just-edit-colors.js"]);
});

for (const [title, file, open] of WINDOWS) {
	test(`${title}: pressed twice while its code is on its way, one window opens`, async ({ page }) => {
		await openJust(page);
		let let_go = () => {};
		await page.route(`**/${file}`, async (route) => {
			await new Promise((resolve) => { let_go = () => resolve(undefined); });
			await route.continue();
		});
		const opened = await page.evaluateHandle(() => {
			const counted = { windows: 0 };
			const { showModal } = HTMLDialogElement.prototype;
			HTMLDialogElement.prototype.showModal = function () {
				counted.windows += 1;
				showModal.call(this);
			};
			return counted;
		});
		await open(page);
		await open(page);
		await expect(dialog(page)).toHaveCount(0);
		let_go();
		await expect(dialog(page).locator("h2")).toHaveText(title);
		await page.waitForTimeout(200);
		expect(await opened.evaluate(({ windows }) => windows)).toBe(1);
		await expect(page.locator("dialog")).toHaveCount(1);
	});
}

test("a window whose code does not come says so", async ({ page, guard }) => {
	guard.allowErrors.push(/just-dialogs\.js|Failed to load resource/);
	await openJust(page);
	await page.route("**/just-dialogs.js", (route) => route.abort());
	await page.keyboard.press("Control+e");
	await expect(page.locator(".message-box")).toContainText("Failed to load the interface.");
	await page.keyboard.press("Escape");
	await expect(page.locator(".message-box")).toHaveCount(0);
	// The next try asks again.
	await page.unroute("**/just-dialogs.js");
	await page.keyboard.press("Control+e");
	await expect(dialog(page)).toBeVisible();
});

test("a change to the Classic UI closes an open window", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("Control+e");
	await expect(dialog(page)).toBeVisible();
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await expect(page.locator("dialog")).toHaveCount(0);
});

/** Follows a part from before it is there: whether all its icons are drawn in the first frame that shows it. */
const watch_first_frame = (page, selector) => page.evaluateHandle((selector) => {
	/** @type {{ icons: boolean[] | null }} */
	const seen = { icons: null };
	const look = () => {
		const part = [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length);
		if (!part) {
			requestAnimationFrame(look);
			return;
		}
		seen.icons = [...part.querySelectorAll("use")].map((use) => use.getBBox().width > 0);
	};
	look();
	return seen;
}, selector);

test("the canvas's menu is made with its first opening, icons and all; the first click in it counts", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("s"); // (Select)
	const anchor = page.locator(".just-context-anchor");
	await expect(anchor).toHaveCount(0);
	const frame = await watch_first_frame(page, ".just-context-menu");
	const canvas = page.locator(".main-canvas");
	await canvas.click({ button: "right", position: { x: 100, y: 80 } });
	const items = page.locator(".just-context-menu:visible .menu-item");
	await expect(items).toHaveCount(13);
	const { x, y } = await canvas.boundingBox();
	const place = await page.locator(".just-context-menu:visible").boundingBox();
	expect([place.x - x - 100, place.y - y - 80].map(Math.abs).every((far) => far <= 2)).toBe(true);
	expect(await frame.evaluate(({ icons }) => icons)).toEqual(Array(13).fill(true));
	await items.filter({ hasText: "Select all" }).click();
	await expect(page.locator(".selection")).toBeVisible();
	await expect(items).toHaveCount(0);
	// The next one is the same menu; Rotate has its icons too.
	await page.mouse.click(x + 60, y + 60, { button: "right" }); // (on the selection)
	await page.locator(".just-context-menu:visible .menu-item[aria-label='Rotate']").click();
	await expect(page.locator(".just-context-menu:visible", { hasText: "Rotate 180°" }).locator(".menu-item .just-icon")).toHaveCount(4);
	await expect(anchor).toHaveCount(1);
});

test("Shift+F10 opens the canvas's menu the first time too, and Escape gives the keys back", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("Shift+F10");
	await expect(page.locator(".just-context-menu:visible .menu-item.highlight")).toHaveAttribute("aria-label", "Cut");
	await page.keyboard.press("Escape");
	await expect(page.locator(".just-context-menu:visible")).toHaveCount(0);
	await page.keyboard.press("e");
	await expect(page.locator('.just-tools-grid [data-tooltip^="Eraser"]')).toHaveAttribute("aria-pressed", "true");
});

test("Settings is made with its first opening, icons and all, and shows what is chosen", async ({ page }) => {
	await openJust(page, "just-dark.css");
	const settings = page.locator(".just-settings");
	await expect(settings.locator("input")).toHaveCount(0);
	const frame = await watch_first_frame(page, ".just-settings-columns");
	const seen = await page.evaluate(() => new Promise((resolve) => {
		/** @type {HTMLElement} */ (document.querySelector(".just-open-settings")).click();
		resolve([...document.querySelectorAll(".just-settings h2")].length); // (at once: no empty page in between)
	}));
	expect(seen).toBe(4);
	await expect.poll(() => frame.evaluate(({ icons }) => icons?.every(Boolean) && icons.length)).toBe(7);
	await expect(settings.getByRole("radio", { name: "Dark", exact: true })).toBeChecked();
	await expect(settings.locator("input[value='en']")).toBeChecked();
	// Once: opened again it has the same controls, and what was changed meanwhile.
	await page.locator('.just-settings [data-tooltip="Back"]').click();
	await expect(settings).toBeHidden();
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("just-light.css"); });
	await expect(page.locator("#theme-link")).toHaveAttribute("href", /just-light/);
	await page.locator(".just-open-settings").click();
	await expect(settings.getByRole("radio", { name: "Light", exact: true })).toBeChecked();
	await expect(settings.locator(".just-settings-columns")).toHaveCount(1);
});

test("the lists of zooms and of text sizes are made with their first opening, once", async ({ page }) => {
	await openJust(page);
	const rows = (list) => page.locator(`.${list}:visible .just-flyout-item`);
	await page.locator(".just-zoom-more").click();
	await expect(rows("just-zoom-flyout")).toHaveCount(16);
	await rows("just-zoom-flyout").filter({ hasText: /^200%$/ }).click();
	await expect(page.locator(".just-zoom-input")).toHaveValue("200%");
	await page.locator(".just-zoom-more").click();
	await expect(rows("just-zoom-flyout")).toHaveCount(16);
	await page.keyboard.press("Escape");

	await page.keyboard.press("t");
	const arrow = page.locator(".just-size .just-combo-more");
	await arrow.focus();
	await page.keyboard.press("Enter"); // (the first opening, from the keyboard)
	await expect(rows("just-size-flyout")).toHaveCount(20);
	await expect(page.locator(".just-size-flyout [aria-checked='true']")).toHaveText("12");
	await expect(rows("just-size-flyout").first()).toBeFocused();
	await page.keyboard.press("Escape");
	await arrow.click();
	await rows("just-size-flyout").filter({ hasText: /^48$/ }).click();
	await expect(page.locator(".just-size input")).toHaveValue("48");
	await arrow.click();
	await expect(rows("just-size-flyout")).toHaveCount(20);
	await expect(page.locator(".just-size-flyout [aria-checked='true']")).toHaveText("48");
});

test.describe("on a phone", () => {
	test.use({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });

	test("the first tap on Edit colors, on Resize and on the gear opens it", async ({ page }) => {
		await page.goto("/");
		await expect(page.locator("html.just-phone .just-phone-options")).toBeVisible();
		for (const [group, name, title] of [["colors", "Edit colors", "Edit colors"], ["image", "Resize and skew", "Resize and Skew"]]) {
			await page.locator(`.just-group-${group} .just-group-collapsed`).tap();
			await page.locator(`.just-group-flyout [aria-label="${name}"]`).tap();
			await expect(dialog(page).locator("h2")).toHaveText(title);
			await expect(page.locator(".just-group-flyout:not([hidden])")).toHaveCount(0); // (the sheet went away)
			await dialog(page).getByRole("button", { name: "Cancel" }).tap();
			await expect(page.locator("dialog")).toHaveCount(0);
		}
		// (The megaphone is in the header of Settings from the start.)
		await expect(page.locator('.just-settings-header [data-tooltip="What\'s new"]')).toHaveCount(1);
		await page.locator(".just-open-settings").tap();
		await expect(page.locator(".just-settings").getByText("App theme")).toBeVisible();
		await expect(page.locator('.just-settings-header [data-tooltip="What\'s new"]')).toBeVisible();
	});
});
