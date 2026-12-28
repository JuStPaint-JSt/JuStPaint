// The welcome window of the Just UI and its tour (D-076).
/* global undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, openJust } from "./helpers.js";

const KEY = "jspaint just welcome shown";
const welcome = (page) => page.locator("dialog.just-welcome[open]");
/** As a browser that has never shown it. (The fixture says it was shown.) */
const never_shown = (page) => page.addInitScript((key) => {
	if (!sessionStorage.getItem("cleared")) {
		sessionStorage.setItem("cleared", "1");
		localStorage.removeItem(key);
	}
}, KEY);
const start = async (page, theme) => {
	await page.addInitScript((theme) => { localStorage["jspaint theme"] ??= theme; }, theme);
	await page.goto("/");
	await expect(page.locator(".just-toolbar, .tool.selected").first()).toBeVisible();
};
const no_welcome = async (page) => {
	await page.waitForTimeout(1200);
	await expect(welcome(page)).toHaveCount(0);
};

test("shown once, at the first start in Just; Just Paint! closes it and one can draw", async ({ page }) => {
	await never_shown(page);
	await start(page, "just-light.css");
	await expect(welcome(page)).toContainText("The definitive Paint experience");
	const go = welcome(page).getByRole("button", { name: "Just Paint!" });
	await expect(go).toHaveCount(1);
	await expect(go).toBeFocused();
	// Links: outside only on a click, without a referrer; Donate on the left (D-103).
	const links = await welcome(page).locator("a").evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute("href"), a.rel]));
	expect(links).toEqual([
		["Donate", "https://github.com/sponsors/WszystkoiNic", "noopener noreferrer"],
		["GitHub", "https://github.com/JuStPaint-JSt/JuStPaint", "noopener noreferrer"],
		["Privacy Policy", "PRIVACY.txt", "noopener noreferrer"],
		["WiN", "https://github.com/WszystkoiNic", "noopener noreferrer"],
	]);
	await expect(welcome(page).locator(".just-welcome-made-by")).toHaveText("Made by WiN");
	// The bars (D-104): the longer, lighter one lies under the other.
	const bars = () => welcome(page).locator(".just-welcome-track").evaluateAll((tracks) => tracks.map((track) => [...track.children].map((bar) => [bar.classList.contains("more"), Math.round(bar.getBoundingClientRect().width / track.clientWidth * 100)])));
	await expect.poll(bars).toEqual([[[true, 54], [false, 10]], [[true, 100], [false, 34]]]);
	await go.click();
	await expect(page.locator("dialog.just-welcome")).toHaveCount(0);
	await dragOnCanvas(page);
	expect(await page.evaluate(() => undos.length)).toBe(1);
	await page.reload();
	await no_welcome(page);
});

test("the tour: forward, back, and out from any page; again from Settings > About", async ({ page }) => {
	await openJust(page);
	await no_welcome(page);
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await page.locator(".just-settings-about").getByRole("button", { name: "Take the tour" }).click();
	const next = () => welcome(page).locator(".just-dialog-footer .just-button").last();
	const heading = welcome(page).locator("h2");
	await expect(welcome(page).locator(".just-welcome-back")).toBeHidden();
	await next().click();
	await expect(heading).toHaveText("Your colors stay");
	await welcome(page).locator(".just-welcome-back").click();
	await expect(heading).toHaveText("JuStPaint");
	const { height } = await welcome(page).boundingBox();
	const pages = await welcome(page).locator(".just-welcome-dots i").count();
	for (let i = 1; i < pages; i++) {
		await next().click();
		await expect(welcome(page).locator(".just-welcome-dots i").nth(i)).toHaveClass("now");
		// The window keeps its size, and nothing is cut off.
		expect((await welcome(page).boundingBox()).height).toBeCloseTo(height, 0);
		expect(await welcome(page).locator(".just-welcome-words").evaluate((words) => words.scrollHeight - words.clientHeight)).toBeLessThanOrEqual(0);
	}
	await expect(welcome(page).getByRole("button", { name: "Just Paint!" })).toHaveCount(1);
	await next().click();
	await expect(page.locator("dialog.just-welcome")).toHaveCount(0);
	// Escape, and a click beside it, close it too.
	for (const close of [() => page.keyboard.press("Escape"), () => page.mouse.click(5, 5)]) {
		await page.locator(".just-settings-about").getByRole("button", { name: "Take the tour" }).click();
		await expect(welcome(page)).toBeVisible();
		await close();
		await expect(page.locator("dialog.just-welcome")).toHaveCount(0);
	}
});

test("on its way out the window keeps its layout", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	for (const pages_on of [0, 1]) {
		await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(); });
		await expect(welcome(page)).toBeVisible();
		if (pages_on) {
			await welcome(page).getByRole("button", { name: "Take the tour" }).click();
		}
		const { before, after } = await page.evaluate(() => {
			const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("dialog.just-welcome"));
			// (offset*: without the transform that moves it)
			const layout = () => [dialog, ...dialog.children].map((/** @type {HTMLElement} */ e) => [e.className.split(" ")[0], e.offsetWidth, e.offsetHeight]);
			const before = layout();
			dialog.close();
			return { before, after: layout() };
		});
		expect(before[0][1]).toBeGreaterThan(500);
		expect(after).toEqual(before);
		await expect(page.locator("dialog.just-welcome")).toHaveCount(0);
	}
});

test("Undo without limit: the circle rests on the dots, nowhere between them", async ({ page }) => {
	await openJust(page, "just-light.css", { animation: "on" });
	await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(); });
	const next = welcome(page).locator(".just-dialog-footer .just-button").last();
	for (let i = 0; i < 5; i++) {
		await next.click();
	}
	await expect(welcome(page).locator("h2")).toHaveText("Undo without limit");
	const { dots, rests } = await page.evaluate(() => {
		const circle = document.querySelector(".just-welcome-history .now");
		const [animation] = circle.getAnimations();
		animation.pause();
		const at = (/** @type {number} */ time) => {
			animation.currentTime = time;
			return Number(circle.getAttribute("cx")) + new DOMMatrix(getComputedStyle(circle).transform).e;
		};
		const { delay, endTime } = animation.effect.getComputedTiming();
		const rests = [];
		for (let time = delay; time < endTime; time += 20) {
			if (Math.abs(at(time + 20) - at(time)) < 0.5) {
				rests.push(at(time));
			}
		}
		const dots = [...document.querySelectorAll(".just-welcome-history circle:not(.left, .now)")].map((dot) => Number(dot.getAttribute("cx")));
		return { dots, rests };
	});
	expect(dots).toHaveLength(5);
	expect(rests.filter((x) => !dots.some((dot) => Math.abs(dot - x) < 5))).toEqual([]);
	for (const dot of dots) {
		expect(rests.some((x) => Math.abs(dot - x) < 5), `it rests at ${dot}`).toBe(true);
	}
});

test("the first change from the Windows 98 look to Just shows it too; the Windows 98 look never does", async ({ page }) => {
	await never_shown(page);
	await start(page, "classic.css");
	await no_welcome(page);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("just-dark.css"); });
	await expect(welcome(page)).toBeVisible();
});

test("not over the question about an unsaved drawing", async ({ page, context }) => {
	await never_shown(page);
	await start(page, "just-light.css");
	await welcome(page).getByRole("button", { name: "Just Paint!" }).click();
	await dragOnCanvas(page);
	await page.waitForTimeout(2500); // (the autosave)
	await page.close({ runBeforeUnload: true });
	const next = await context.newPage();
	await never_shown(next);
	await next.goto("/");
	await expect(next.locator(".window.message-box:visible")).toContainText("was closed without saving");
	await no_welcome(next);
	// It comes at the start after that.
	expect(await next.evaluate((key) => localStorage.getItem(key), KEY)).toBe(null);
});

test("on GitHub Pages the notice about it is a part of the first page", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(["GitHub (Microsoft) sees your IP address."]); });
	await expect(welcome(page)).toContainText("GitHub (Microsoft) sees your IP address.");
	await welcome(page).getByRole("button", { name: "Take the tour" }).click();
	await expect(welcome(page)).not.toContainText("GitHub (Microsoft)");
});

test("all of it is in Polish", async ({ page }) => {
	const texts = [];
	for (const language of ["en", "pl"]) {
		await page.addInitScript((language) => { localStorage["jspaint language"] = language; }, language);
		await openJust(page);
		await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(); });
		const seen = [];
		const pages = await welcome(page).locator(".just-welcome-dots i").count();
		for (let i = 0; i < pages; i++) {
			seen.push(...await welcome(page).locator("h2, p, a, .just-welcome-made-by, .just-button-label, .just-welcome-bars > span").allTextContents());
			await welcome(page).locator(".just-dialog-footer .just-button").last().click();
		}
		texts.push(seen);
	}
	const same = texts[0].filter((text, i) => text === texts[1][i] && !/^(JuStPaint|JS Paint.*|Windows 11 Paint|GitHub|WiN|Just Paint!|[\d< ]+(ms|MB))$/.test(text));
	expect(same).toEqual([]);
});

test("without its styles the window opens all the same", async ({ page, guard }) => {
	guard.allowErrors.push(/just-welcome\.css|Failed to load resource/);
	await openJust(page);
	await page.route("**/just-welcome.css", (route) => route.abort());
	await page.locator(".just-open-settings").click();
	await page.locator(".just-settings-about").getByRole("button", { name: "Take the tour" }).click();
	await expect(welcome(page)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.locator("dialog.just-welcome")).toHaveCount(0);
});
