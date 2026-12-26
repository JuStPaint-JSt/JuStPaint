// A window closed without saving (D-074): the last stroke is in the autosave, and the next
// start asks about the drawing.
/* global main_canvas, main_ctx, saved:writable, file_name:writable, undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, start_in } from "./helpers.js";

/** Opens a window: a new picture, or the session in the address. */
async function open_window(context, theme, hash = "") {
	const page = await context.newPage();
	await page.addInitScript((theme) => {
		try {
			localStorage["jspaint theme"] = theme;
		} catch { /* about:blank has none */ }
	}, theme);
	await page.goto(`/${hash}`);
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".tool.selected, .just-toolbar"));
	return page;
}
/** As the X of the window. */
const close_window = async (page) => {
	const closed = page.waitForEvent("close");
	await page.close({ runBeforeUnload: true });
	await closed;
};
const draw = async (page, from, to) => {
	await page.evaluate(async () => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_BRUSH"));
	});
	await dragOnCanvas(page, from, to);
};
/** Whether there is something black near a point (a fraction of the canvas). */
const is_drawn_at = (page, [x, y]) => page.evaluate(([x, y]) => {
	const { data } = main_ctx.getImageData(main_canvas.width * x - 20, main_canvas.height * y - 20, 40, 40);
	return data.some((value, i) => i % 4 === 0 && value < 100);
}, [x, y]);
/** The first window installs the Service Worker, as a first visit does. */
const first_visit = async (page) => {
	await start_in(page, "system");
	await page.goto("/");
	await page.waitForFunction(() => navigator.serviceWorker.controller);
};
const question = (page) => page.locator(".window.message-box:visible");
/** Long enough for a question that must not come. */
const no_question = async (page) => {
	await page.waitForTimeout(1200);
	await expect(question(page)).toHaveCount(0);
};

for (const size of [null, [3000, 2000]]) {
	test(`the last stroke before the window closes is in the autosave, ${size?.join("x") ?? "a small picture"}`, async ({ page, context }) => {
		await first_visit(page);
		const window_1 = await open_window(context, "just-light.css");
		if (size) {
			await window_1.evaluate(async ([w, h]) => {
				const { resize_canvas_and_save_dimensions, set_magnification } = await import("/src/functions.js");
				resize_canvas_and_save_dimensions(w, h);
				set_magnification(0.25); // (all of it in view)
			}, size);
		}
		await draw(window_1, [0.2, 0.2], [0.4, 0.2]);
		await window_1.waitForTimeout(3000); // (this one is stored the ordinary way)
		await draw(window_1, [0.2, 0.6], [0.4, 0.6]);
		const hash = new URL(window_1.url()).hash;
		await close_window(window_1);
		const window_2 = await open_window(context, "just-light.css", hash);
		await expect.poll(() => is_drawn_at(window_2, [0.3, 0.2])).toBe(true);
		expect(await is_drawn_at(window_2, [0.3, 0.6])).toBe(true);
	});
}

test("a reload right after a stroke keeps it", async ({ page, context }) => {
	await first_visit(page);
	const window_1 = await open_window(context, "just-light.css");
	await draw(window_1, [0.2, 0.2], [0.4, 0.2]);
	await window_1.reload();
	await expect.poll(() => is_drawn_at(window_1, [0.3, 0.2])).toBe(true);
	await no_question(window_1);
});

for (const [theme, language, title, message, open, start_new] of [
	["just-light.css", "en", "Do you want to open your last drawing?", '"Untitled" was closed without saving.', "Open", "Start fresh"],
	["just-dark.css", "pl", "Czy chcesz otworzyć ostatni rysunek?", 'Rysunek "Bez tytułu" zamknięto bez zapisania.', "Otwórz", "Zacznij od nowa"],
	["system", "en", "Paint", "untitled was closed without saving.\nDo you want to open it?", "Open", "Start fresh"],
	["system", "pl", "Paint", "Rysunek bez nazwy zamknięto bez zapisania.\nCzy chcesz go otworzyć?", "Otwórz", "Zacznij od nowa"],
]) {
	test(`the next start asks about a drawing closed without saving: ${theme}, ${language}`, async ({ page, context }) => {
		await context.addInitScript((language) => {
			try {
				localStorage["jspaint language"] = language;
			} catch { /* about:blank has none */ }
		}, language);
		await first_visit(page);
		const window_1 = await open_window(context, theme);
		await draw(window_1, [0.2, 0.2], [0.4, 0.2]);
		const session = new URL(window_1.url()).hash;
		await close_window(window_1);

		// Open: the drawing, in its session, still not saved; the empty picture leaves nothing.
		const window_2 = await open_window(context, theme);
		const box = question(window_2);
		// The title is there to its last letter, whatever font the system has.
		await window_2.addStyleTag({ content: "* { letter-spacing: 0.06em !important; }" });
		expect(await box.locator(".window-title").evaluate((title) => title.scrollWidth - title.clientWidth)).toBeLessThanOrEqual(0);
		await expect(box.locator(".window-title")).toHaveText(title);
		await expect(box).toContainText(message);
		await box.locator("button", { hasText: open }).click();
		await expect.poll(() => is_drawn_at(window_2, [0.3, 0.2])).toBe(true);
		expect(new URL(window_2.url()).hash).toBe(session);
		expect(await window_2.evaluate(() => saved)).toBe(false);
		await expect(question(window_2)).toHaveCount(0);
		await close_window(window_2);

		// Nothing changed since, and it still is in no file: asked again. Start fresh: not any more.
		const window_3 = await open_window(context, theme);
		await question(window_3).locator("button", { hasText: start_new }).click();
		expect(await is_drawn_at(window_3, [0.3, 0.2])).toBe(false);
		await close_window(window_3);
		const window_4 = await open_window(context, theme);
		await no_question(window_4);
		// It was not deleted.
		const again = await open_window(context, theme, session);
		await expect.poll(() => is_drawn_at(again, [0.3, 0.2])).toBe(true);
	});
}

test("no question: saved, nothing drawn, open in another window, a link, Don't save", async ({ page, context }) => {
	await first_visit(page);
	const start = async () => {
		const page = await open_window(context, "just-light.css");
		return page;
	};
	// Nothing drawn.
	await close_window(await start());
	let last = await start();
	await no_question(last);
	// Saved.
	await draw(last, [0.2, 0.2], [0.4, 0.2]);
	await last.evaluate(() => { saved = true; });
	await close_window(last);
	last = await start();
	await no_question(last);
	// Open in another window, that was hidden meanwhile.
	await draw(last, [0.2, 0.2], [0.4, 0.2]);
	await last.evaluate(() => {
		Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	expect(await last.evaluate(() => JSON.parse(localStorage["jspaint unsaved drawings"]).length)).toBe(1);
	const other = await start();
	await no_question(other);
	// File > New > Don't save.
	await last.evaluate(async () => { (await import("/src/functions.js")).file_new(); });
	await question(last).locator("button", { hasText: "Don't save" }).click();
	await expect.poll(() => last.evaluate(() => undos.length)).toBe(0);
	await close_window(last);
	await close_window(other);
	last = await start();
	await no_question(last);
	// File > Exit > Don't save (a tab stays open: closed here).
	await draw(last, [0.2, 0.2], [0.4, 0.2]);
	await last.locator(".menu-button", { hasText: "File" }).click();
	await last.locator('.menu-item[aria-label="Exit"]').click();
	await Promise.all([
		last.waitForEvent("close", { timeout: 1500 }).catch(() => close_window(last)),
		question(last).locator("button", { hasText: "Don't save" }).click(),
	]);
	last = await start();
	await no_question(last);
});

test("two windows closed without saving: asked about both, the last one first; the name comes back", async ({ page, context }) => {
	await first_visit(page);
	const window_1 = await open_window(context, "just-light.css");
	const window_2 = await open_window(context, "just-light.css");
	await draw(window_1, [0.2, 0.2], [0.4, 0.2]);
	await draw(window_2, [0.2, 0.6], [0.4, 0.6]);
	await window_2.evaluate(() => { file_name = "holiday.2026.jpg"; });
	await close_window(window_1);
	await close_window(window_2);
	const window_3 = await open_window(context, "just-light.css");
	await expect(question(window_3)).toContainText('"holiday.2026.jpg" was closed');
	await question(window_3).locator("button", { hasText: "Open" }).click();
	await expect.poll(() => is_drawn_at(window_3, [0.3, 0.6])).toBe(true);
	expect(await window_3.evaluate(() => file_name)).toBe("holiday.2026.jpg");
	const window_4 = await open_window(context, "just-light.css");
	await expect(question(window_4)).toContainText('"Untitled" was closed');
	// Drawing goes on without an answer: File > New puts the question away.
	await window_4.evaluate(async () => { (await import("/src/functions.js")).file_new(); });
	await expect(question(window_4)).toHaveCount(0);
});

test("Settings > Ask about unsaved drawings: off, no question; the tour has the same switch", async ({ page, context }) => {
	await first_visit(page);
	const window_1 = await open_window(context, "just-light.css");
	await window_1.locator('.just-menu-row [data-tooltip="Settings"]').click();
	const in_settings = window_1.locator(".just-settings").getByRole("switch", { name: "Ask about unsaved drawings" });
	await expect(in_settings).toBeChecked();
	await window_1.locator(".just-settings").getByRole("button", { name: "Take the tour" }).click();
	const tour = window_1.locator("dialog.just-welcome[open]");
	while (await tour.getByRole("switch").count() === 0) {
		await tour.locator(".just-dialog-footer .just-button").last().click();
	}
	await expect(tour.locator("h2")).toHaveText("Closed without saving?");
	await tour.getByRole("switch").click();
	await window_1.keyboard.press("Escape");
	await expect(tour).toHaveCount(0);
	await window_1.locator('.just-settings [data-tooltip="Back"]').click();
	await window_1.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await expect(in_settings).not.toBeChecked();
	await window_1.locator('.just-settings [data-tooltip="Back"]').click();
	await draw(window_1, [0.2, 0.2], [0.4, 0.2]);
	const session = new URL(window_1.url()).hash;
	await close_window(window_1);
	const window_2 = await open_window(context, "just-light.css");
	await no_question(window_2);
	// Nothing was deleted, and it is asked about once the switch is on again.
	await window_2.evaluate(() => { localStorage["jspaint ask about unsaved drawings"] = "on"; });
	await close_window(window_2);
	const window_3 = await open_window(context, "just-light.css");
	await question(window_3).locator("button", { hasText: "Open" }).click();
	await expect.poll(() => is_drawn_at(window_3, [0.3, 0.2])).toBe(true);
	expect(new URL(window_3.url()).hash).toBe(session);
});

test("the last stroke is stored also where a picture cannot be handed over as an ImageBitmap (Firefox)", async ({ page, context }) => {
	await first_visit(page);
	const window_1 = await open_window(context, "just-light.css");
	await window_1.evaluate(() => {
		const { postMessage } = ServiceWorker.prototype;
		ServiceWorker.prototype.postMessage = function (message, transfer) {
			if (message.pixels instanceof ImageBitmap) {
				throw new DOMException("The object could not be cloned.", "DataCloneError");
			}
			return postMessage.call(this, message, transfer);
		};
	});
	await draw(window_1, [0.2, 0.6], [0.4, 0.6]);
	const hash = new URL(window_1.url()).hash;
	await close_window(window_1);
	const window_2 = await open_window(context, "just-light.css", hash);
	await expect.poll(() => is_drawn_at(window_2, [0.3, 0.6])).toBe(true);
});

test("text typed while the question is there: asked about once, not twice", async ({ page, context }) => {
	await first_visit(page);
	const window_1 = await open_window(context, "just-light.css");
	await draw(window_1, [0.2, 0.6], [0.4, 0.6]);
	await window_1.waitForTimeout(2500);
	await close_window(window_1);
	const window_2 = await open_window(context, "just-light.css");
	await expect(question(window_2)).toHaveCount(1);
	await window_2.evaluate(async () => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_TEXT"));
	});
	await dragOnCanvas(window_2, [0.02, 0.02], [0.3, 0.2]);
	await window_2.keyboard.type("abc");
	await question(window_2).locator("button", { hasText: "Open" }).click();
	await question(window_2).locator("button", { hasText: "Don't save" }).click();
	await expect.poll(() => is_drawn_at(window_2, [0.3, 0.6])).toBe(true);
	await no_question(window_2);
});
