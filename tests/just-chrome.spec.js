// The Just UI around the picture: what the audit before 2.1 found, by mouse and by keyboard.
/* global main_canvas, main_ctx, magnification, selection, textbox, undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, openJust } from "./helpers.js";

const paint = (page) => page.evaluate(async () => {
	(await import("/src/functions.js")).undoable({ name: "Test" }, () => { main_ctx.fillRect(50, 50, 40, 30); });
});
const steps = (page) => page.evaluate(() => undos.length);

test("after a slider was moved with the mouse the keys work, and an open text box goes on", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("p");
	for (const slider of [page.locator(".just-side .just-slider").first(), page.locator(".just-side .just-slider").nth(1), page.locator(".just-zoom-slider")]) {
		await paint(page);
		await slider.click({ position: { x: 8, y: 8 } });
		await page.keyboard.press("Control+z");
		expect(await steps(page)).toBe(0);
	}
	await page.keyboard.press("t");
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await page.keyboard.type("ab");
	await page.locator(".just-zoom-slider").click({ position: { x: 30, y: 8 } });
	await page.keyboard.type("cd");
	expect(await page.evaluate(() => textbox.editor.text)).toBe("abcd");
});

test("Enter on a button of the toolbar works on the selection, not on the whole picture", async ({ page }) => {
	await openJust(page);
	await paint(page);
	await page.evaluate(async () => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_SELECT"));
	});
	await dragOnCanvas(page, [0.05, 0.05], [0.4, 0.3]);
	const before = await page.evaluate(() => [main_canvas.width, selection.width, selection.height]);
	await page.locator('.just-toolbar [data-tooltip^="Rotate"]').first().focus();
	await page.keyboard.press("Enter");
	await page.locator(".just-flyout:visible .just-flyout-item").first().waitFor();
	await page.keyboard.press("Enter");
	expect(await page.evaluate(() => [main_canvas.width, selection?.height, selection?.width])).toEqual(before);
});

test("lists stay inside a low window; the welcome window keeps its buttons", async ({ page }) => {
	await page.setViewportSize({ width: 1200, height: 460 });
	await openJust(page);
	await page.locator(".just-zoom-more").click();
	const list = await page.locator(".just-zoom-flyout").boundingBox();
	expect(list.y).toBeGreaterThanOrEqual(0);
	expect(list.y).toBeLessThan(300);
	await page.keyboard.press("Escape");
	await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(["A notice of several lines. ".repeat(12)]); });
	const go_on = page.locator(".just-welcome .just-dialog-footer button").last();
	await expect(go_on).toBeVisible();
	const button = await go_on.boundingBox();
	expect(button.y + button.height).toBeLessThanOrEqual(460);
});

test("the automatically hidden toolbar lies over the text bar", async ({ page }) => {
	await openJust(page);
	await page.evaluate(() => { localStorage["jspaint just toolbar"] = "auto"; });
	await page.reload();
	await page.locator(".just-show-toolbar").waitFor();
	await page.keyboard.press("t");
	await dragOnCanvas(page, [0.1, 0.2], [0.7, 0.5]);
	await expect(page.locator(".just-text-bar")).toBeVisible();
	await page.locator(".just-show-toolbar").click();
	const covered = await page.evaluate(() => {
		const bar = document.querySelector(".just-text-bar").getBoundingClientRect();
		return [...document.querySelectorAll(".just-toolbar button")].filter((button) => {
			const { left, top, width, height } = button.getBoundingClientRect();
			const [x, y] = [left + width / 2, top + height / 2];
			return width && x > bar.left && x < bar.right && y > bar.top && y < bar.bottom && !button.closest(".just-group").contains(document.elementFromPoint(x, y));
		}).length;
	});
	expect(covered).toBe(0);
});

test("History: the current step is in view with earlier drawings under it; it goes with the Just UI", async ({ page }) => {
	await page.setViewportSize({ width: 1000, height: 640 });
	await openJust(page);
	await page.evaluate(async () => {
		const { undoable } = await import("/src/functions.js");
		for (let i = 0; i < 14; i++) {
			undoable({ name: `Step ${i}` }, () => { main_ctx.fillRect(i * 10, 10, 5, 5); });
		}
		const { autosave_store } = await import("/src/storage.js");
		const image = await new Promise((resolve) => { main_canvas.toBlob(resolve); });
		await autosave_store.set("image#earlier", image, { name: "Earlier.png", format: "image/png", saved: true });
	});
	await page.keyboard.press("Control+Shift+y");
	await expect(page.locator(".just-history")).toContainText("Earlier");
	const [list, current] = [await page.locator(".just-history [role=listbox]").first().boundingBox(), await page.locator(".just-history [aria-selected=true]").first().boundingBox()];
	expect(current.y + current.height).toBeLessThanOrEqual(list.y + list.height + 1);
	expect(current.y).toBeGreaterThanOrEqual(list.y - 1);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".just-history")).toHaveCount(0);
});

test("Settings: Alt+F opens no menu over it, Ctrl+wheel zooms nothing behind it", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-menu-row [data-tooltip^="Settings"]').click();
	await page.keyboard.press("Alt+f");
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
	const before = await page.evaluate(() => magnification);
	await page.mouse.move(500, 400);
	await page.keyboard.down("Control");
	await page.mouse.wheel(0, -300);
	await page.keyboard.up("Control");
	await page.waitForTimeout(100);
	expect(await page.evaluate(() => magnification)).toBe(before);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Alt+f");
	await expect(page.locator(".menu-popup:visible")).toHaveCount(1);
});

test("Custom rotation opens at the angle; Escape in the zoom field takes the typed number back; the status bar has the selection's size", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).image_flip_and_rotate(true); });
	await expect(page.locator(".flip-and-rotate input[type=text], .flip-and-rotate input[type=number], .flip-and-rotate .no-spinner").first()).toBeEnabled();
	await page.keyboard.press("Escape");
	const field = page.locator(".just-zoom-input");
	const zoom = await field.inputValue();
	await field.click();
	await page.keyboard.type("70");
	await page.keyboard.press("Escape");
	await expect(field).toHaveValue(zoom);
	await page.evaluate(async () => {
		const { get_tool_by_id, select_tool } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_SELECT"));
	});
	await dragOnCanvas(page, [0.1, 0.1], [0.4, 0.4]);
	const size = await page.evaluate(() => `${selection.width}x${selection.height}`);
	await expect(page.locator(".just-status-bar")).toContainText(size);
	await page.keyboard.press("Escape");
	await expect(page.locator(".just-status-bar")).not.toContainText(size);
});

test.describe("with a finger", () => {
	test.use({ hasTouch: true });
	test("a tap on a slider does not take the keys either", async ({ page }) => {
		await openJust(page);
		await page.keyboard.press("p");
		await paint(page);
		const { x, y, width, height } = await page.locator(".just-side .just-slider").first().boundingBox();
		await page.touchscreen.tap(x + width / 2, y + height * 0.4);
		await page.waitForTimeout(100);
		await page.keyboard.press("Control+z");
		expect(await steps(page)).toBe(0);
	});
});

test("a picture higher than the window: after the toolbar hides, the app knows where it is, and a dragged selection does not jump", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { resize_canvas_and_save_dimensions, set_magnification } = await import("/src/functions.js");
		resize_canvas_and_save_dimensions(500, 900); // (as wide as there is room, so its margins stay the same)
		set_magnification(1);
	});
	const off = () => page.evaluate(() => {
		const [real, cached] = [document.querySelector(".main-canvas").getBoundingClientRect(), window.canvas_bounding_client_rect];
		return Math.abs(real.top - cached.top) + Math.abs(real.left - cached.left);
	});
	await expect.poll(off).toBeLessThan(1);
	const { y } = await page.locator(".main-canvas").boundingBox();
	await page.getByRole("menuitem", { name: "View" }).first().click();
	await page.locator(".menu-popup:visible .menu-item[aria-label='Automatically hide toolbar']").click();
	await expect.poll(async () => (await page.locator(".main-canvas").boundingBox()).y).toBeLessThan(y - 50);
	await expect.poll(off).toBeLessThan(1);
	await page.evaluate(async () => {
		const { select_tool, get_tool_by_id } = await import("/src/functions.js");
		select_tool(get_tool_by_id("TOOL_SELECT"));
	});
	const box = await page.locator(".main-canvas").boundingBox();
	const drag = async (from, to) => {
		await page.mouse.move(box.x + from, box.y + from);
		await page.mouse.down();
		await page.mouse.move(box.x + to, box.y + to, { steps: 4 });
		await page.mouse.up();
	};
	await drag(100, 200);
	// (And back.)
	const place = () => page.evaluate(() => [selection.x, selection.y]);
	expect(await place()).toEqual([100, 100]);
	await page.locator(".just-show-toolbar").click();
	await expect.poll(off).toBeLessThan(1);
	Object.assign(box, await page.locator(".main-canvas").boundingBox());
	await drag(150, 170);
	expect(await place()).toEqual([120, 120]);
});

test("a small picture stays in the middle when the window gets smaller", async ({ page }) => {
	await page.setViewportSize({ width: 1400, height: 850 });
	await openJust(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).resize_canvas_and_save_dimensions(180, 120); });
	const off_middle = () => page.evaluate(() => {
		const picture = document.querySelector(".main-canvas").getBoundingClientRect();
		const box = document.querySelector(".horizontal").getBoundingClientRect();
		return [Math.round(picture.left - box.left - (box.right - picture.right)), Math.round(picture.top - box.top - (box.bottom - picture.bottom))].map((off) => Math.abs(off) <= 2);
	});
	for (const [width, height] of [[1400, 850], [700, 500], [1000, 450], [1400, 850]]) {
		await page.setViewportSize({ width, height });
		await expect.poll(off_middle, `${width}x${height}`).toEqual([true, true]);
	}
});
