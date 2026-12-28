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
	for (const name of ["just-dialogs.js", "just-edit-colors.js", "just-welcome.js", "just-history.js", "just-layers.js", "just-news.js", "just-recent.js", "just-text-editor.js"]) {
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
