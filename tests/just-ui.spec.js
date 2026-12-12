// The Just UI chrome (D-036 stage C): toolbar, sliders, status bar, menus
// and Settings wired to the engine; dummies only say "Coming soon!".
// App globals, read inside page.evaluate():
/* global airbrush_size, brush_shape, brush_size, get_tool_by_id, magnification, main_canvas, selected_colors, selected_tool, stroke_size, undos */
import { test, expect } from "./fixtures.js";
import { canvasHash, canvasSample, dragOnCanvas, maxDifference } from "./helpers.js";

/** Opens the app in a Just theme. */
async function openJust(page, theme = "just-light.css") {
	await page.addInitScript((theme) => {
		localStorage["jspaint dev just"] = "true";
		localStorage["jspaint theme"] = theme;
	}, theme);
	await page.goto("/");
	await expect(page.locator(".main-canvas")).toBeVisible();
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".just-toolbar"));
}

const toolId = (page) => page.evaluate(() => selected_tool.id);
const toolbar = (page) => page.locator(".just-toolbar");
const toolButton = (page, name) => page.locator(`.just-group-tools .just-button[data-tooltip="${name}"]`);
const shapeOption = (page, name) => page.locator(`.just-group-shapes .just-dropdown[data-tooltip="${name}"]`);

test("tool buttons select engine tools and follow the selection", async ({ page }) => {
	await openJust(page);
	await expect(toolButton(page, "Pencil")).toHaveAttribute("aria-pressed", "true");
	for (const [name, id] of [["Fill", "TOOL_FILL"], ["Text", "TOOL_TEXT"], ["Eraser", "TOOL_ERASER"],
		["Color picker", "TOOL_PICK_COLOR"], ["Magnifier", "TOOL_MAGNIFIER"], ["Pencil", "TOOL_PENCIL"]]) {
		await toolButton(page, name).click();
		expect(await toolId(page)).toBe(id);
		await expect(toolButton(page, name)).toHaveAttribute("aria-pressed", "true");
	}
	// Selection: the split button's list, then its main part.
	await page.locator(".just-group-selection .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Free-form" }).click();
	expect(await toolId(page)).toBe("TOOL_FREE_FORM_SELECT");
	await toolButton(page, "Pencil").click();
	await page.locator(".just-group-selection .just-split-main").click();
	expect(await toolId(page)).toBe("TOOL_FREE_FORM_SELECT");
});

test("brushes and the size slider set the engine's tool and size", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Calligraphy pen" }).click();
	expect(await page.evaluate(() => [selected_tool.id, brush_shape])).toEqual(["TOOL_BRUSH", "diagonal"]);
	const slider = page.locator(".just-side .just-slider").first();
	await expect(slider).toBeVisible();
	await slider.fill("20");
	expect(await page.evaluate(() => brush_size)).toBe(20);
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Airbrush" }).click();
	expect(await toolId(page)).toBe("TOOL_AIRBRUSH");
	await slider.fill("30");
	expect(await page.evaluate(() => [airbrush_size, brush_size])).toEqual([30, 20]);
	// No size for the fill tool: the sliders hide.
	await toolButton(page, "Fill").click();
	await expect(page.locator(".just-side")).toBeHidden();
});

test("shapes draw with the chosen fill, thickness and colors", async ({ page }) => {
	await openJust(page);
	await expect(shapeOption(page, "Fill")).toBeDisabled();
	await toolbar(page).locator('.just-shape[data-tooltip="Rectangle"]').click();
	expect(await toolId(page)).toBe("TOOL_RECTANGLE");
	await shapeOption(page, "Fill").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Solid fill" }).click();
	await shapeOption(page, "Size").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "8px" }).click();
	expect(await page.evaluate(() => [stroke_size, get_tool_by_id("TOOL_ELLIPSE").$options.fill])).toEqual([8, true]);

	await toolbar(page).locator('.just-color[data-tooltip="Red"]').click();
	await toolbar(page).locator('.just-color-slot[data-tooltip="Color 2"]').click();
	await toolbar(page).locator('.just-color[data-tooltip="Blue"]').click();
	expect(await page.evaluate(() => [selected_colors.foreground, selected_colors.background])).toEqual(["#ed1c24", "#00a2e8"]);

	const before = await canvasHash(page);
	await dragOnCanvas(page);
	expect(await canvasHash(page)).not.toBe(before);
});

test("undo, redo, zoom and image buttons work", async ({ page }) => {
	await openJust(page);
	const undo = page.locator('.just-menu-row [data-tooltip^="Undo"]');
	const redo = page.locator('.just-menu-row [data-tooltip^="Redo"]');
	await expect(undo).toBeDisabled();
	// WHY samples: Brave farbles canvas reads, so a restored image may not hash the same.
	const blank = await canvasSample(page);
	await dragOnCanvas(page);
	await expect(undo).toBeEnabled();
	expect(maxDifference(await canvasSample(page), blank)).toBeGreaterThan(200);
	await undo.click();
	expect(maxDifference(await canvasSample(page), blank)).toBeLessThanOrEqual(2);
	await expect(redo).toBeEnabled();

	// Zoom presets, the zoom field, the +/- buttons; the status bar follows.
	await page.locator(".just-zoom-more").click();
	await page.locator(".just-zoom-flyout .just-flyout-item", { hasText: /^200%$/ }).click();
	expect(await page.evaluate(() => magnification)).toBe(2);
	await page.locator(".just-zoom-input").fill("5000");
	await page.locator(".just-zoom-input").press("Enter");
	expect(await page.evaluate(() => magnification)).toBe(10);
	await expect(page.locator(".just-zoom-input")).toHaveValue("1000%");
	await page.locator(".just-zoom-input").fill("50");
	await page.locator(".just-zoom-input").press("Enter");
	expect(await page.evaluate(() => magnification)).toBe(0.5);
	await page.locator('.just-status-bar [data-tooltip="Zoom in"]').click();
	expect(await page.evaluate(() => magnification)).toBe(0.75);
	await expect(page.locator(".just-zoom-input")).toHaveValue("75%");

	// Rotate right swaps the canvas size.
	const [w, h] = await page.evaluate(() => [main_canvas.width, main_canvas.height]);
	await toolbar(page).locator('.just-button[data-tooltip="Rotate"]').click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Rotate right 90°" }).click();
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([h, w]);
	await expect(page.locator(".just-status-bar")).toContainText(`${h} × ${w}px`);
});

test("the canvas is centered in the canvas area", async ({ page }) => {
	await openJust(page);
	const area = await page.locator(".canvas-area").boundingBox();
	const canvas = await page.locator(".main-canvas").boundingBox();
	const left = canvas.x - area.x;
	const right = area.x + area.width - (canvas.x + canvas.width);
	expect(Math.abs(left - right)).toBeLessThan(4);
});

test("dummies only say Coming soon! (D-036)", async ({ page }) => {
	await openJust(page);
	const before = await canvasSample(page);
	const dummies = toolbar(page).locator(".just-dummy");
	const count = await dummies.count();
	expect(count).toBe(17 + 1); // 17 shapes + Layers
	for (let i = 0; i < count; i++) {
		await dummies.nth(i).click();
		await expect(page.locator(".just-tooltip")).toBeVisible();
		await expect(page.locator(".just-tooltip")).toContainText("Coming soon!");
	}
	await page.locator(".just-group-brushes .just-split-more").click();
	const brush_dummies = page.locator(".just-flyout:visible .just-dummy");
	expect(await brush_dummies.count()).toBe(5);
	await brush_dummies.first().click();
	await expect(page.locator(".just-tooltip")).toContainText("Coming soon!");
	await page.keyboard.press("Escape");
	await page.locator(".just-side .just-slider-card.just-dummy").click();
	await expect(page.locator(".just-tooltip")).toContainText("Opacity - Coming soon!");
	await expect(page.locator(".just-side .just-slider").nth(1)).toHaveValue("100");
	// A dummy menu item: the tooltip shows on hover and goes on the next item.
	await page.keyboard.press("Alt+E");
	await page.locator(".menu-popup:visible .menu-item[aria-label='Copy visible layers']").hover();
	await expect(page.locator(".just-tooltip")).toContainText("Coming soon!");
	await page.locator(".menu-popup:visible .menu-item[aria-label='History']").hover();
	await expect(page.locator(".just-tooltip")).toBeHidden();
	await page.keyboard.press("Escape");
	expect(await toolId(page)).toBe("TOOL_PENCIL");
	// Nothing happened to the picture: no history step, same pixels
	// (with a tolerance: Brave farbles canvas reads).
	expect(await page.evaluate(() => undos.length)).toBe(0);
	expect(maxDifference(await canvasSample(page), before)).toBeLessThanOrEqual(2);
});

test("Settings switches the theme and the UI family", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	await expect(page.locator(".just-settings")).toBeVisible();
	await expect(page.locator(".just-settings input[value='just-light.css']")).toBeChecked();
	await page.locator(".just-settings label", { hasText: "Dark" }).first().click();
	await expect.poll(() => page.evaluate(() => localStorage["jspaint theme"])).toBe("just-dark.css");
	await page.locator(".just-settings label", { hasText: "Use system setting" }).click();
	await expect.poll(() => page.evaluate(() => localStorage["jspaint theme"])).toBe("just-system");
	await page.locator(".just-settings label", { hasText: "Classic Light" }).click();
	await expect.poll(() => page.evaluate(() => document.documentElement.dataset.uiFamily)).toBe("win98");
	await expect(page.locator(".just-settings")).toBeHidden();
	await expect(page.locator(".just-top")).toBeHidden();
	await expect(page.locator(".vertical > .menus")).toBeVisible();
	// The canvas goes back to the Win98 padding.
	expect(await page.locator(".canvas-area").evaluate((el) => el.style.padding)).toBe("");
});

test("a narrow window collapses toolbar groups into flyouts", async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 600 });
	await openJust(page);
	const tools = page.locator(".just-group-tools");
	await expect(tools.locator(".just-group-collapsed")).toBeVisible();
	await expect(tools.locator(".just-group-body")).toBeHidden();
	await tools.locator(".just-group-collapsed").click();
	await page.locator('.just-group-flyout [data-tooltip="Eraser"]').click();
	expect(await toolId(page)).toBe("TOOL_ERASER");
	await page.keyboard.press("Escape");
	// The controls go back into their group.
	await expect(tools.locator(".just-group-body")).toHaveCount(1);
});
