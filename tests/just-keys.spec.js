// The keys of Windows 11 Paint in the Just UI (D-097); the Win98 UI keeps the Windows 98 ones.
// App globals, read inside page.evaluate():
/* global $canvas_area, brush_size:writable, current_history_node, main_canvas, main_ctx, magnification, selected_tool, selection, text_tool_font, textbox, undos */
import { test, expect } from "./fixtures.js";
import { openApp, openJust } from "./helpers.js";

const tool = (page) => page.evaluate(() => selected_tool.id);
const zoom = (page) => page.evaluate(() => Math.round(magnification * 1000) / 10);
const place = (page) => page.evaluate(() => (selection ? [selection.x, selection.y, selection.width, selection.height] : null));
/** Presses at the first point and goes to the others (picture pixels). */
async function drag(page, points, { release = true } = {}) {
	const at = (point) => page.evaluate(([x, y]) => {
		const { left, top, width } = main_canvas.getBoundingClientRect();
		const scale = width / main_canvas.width;
		return [left + (x + 0.5) * scale, top + (y + 0.5) * scale];
	}, point);
	const [first, ...others] = points;
	await page.mouse.move(...await at(first));
	await page.mouse.down();
	for (const point of others) {
		await page.mouse.move(...await at(point), { steps: 6 });
	}
	if (release) {
		await page.mouse.up();
	}
}
/** The boxes of what is dark, one for each color, and the color of a pixel. */
const dark_box = (page, area = [0, 0, 480, 320]) => page.evaluate(([x0, y0, width, height]) => {
	const { data } = main_ctx.getImageData(x0, y0, width, height);
	let box = null;
	for (let i = 0; i < data.length; i += 4) {
		if (data[i + 3] > 100 && Math.min(data[i], data[i + 1], data[i + 2]) < 100) {
			const [x, y] = [x0 + i / 4 % width, y0 + Math.floor(i / 4 / width)];
			box = box ? [Math.min(box[0], x), box[1], Math.max(box[2], x), y] : [x, y, x, y];
		}
	}
	return box;
}, area);
/** A black block at 40, 40 (60 x 40), as a step of its own. */
const draw_block = (page) => page.evaluate(async () => {
	const { undoable } = await import("/src/functions.js");
	undoable({ name: "Block" }, () => {
		main_ctx.fillStyle = "#000";
		main_ctx.fillRect(40, 40, 60, 40);
	});
});
const BLOCK = [40, 40, 99, 79];
const type_text = async (page, text = "Hello") => {
	await page.keyboard.press("t");
	await drag(page, [[200, 50], [420, 150]]);
	await expect(page.locator("div.textbox-editor")).toBeFocused();
	await page.keyboard.type(text);
	await expect.poll(() => page.evaluate(() => textbox.editor.text)).toBe(text);
};

test("S, I and Z pick a tool; again: the other selection, or the tool before", async ({ page }) => {
	await openJust(page);
	await expect(page.locator(".just-group-selection .just-split-main")).toHaveAttribute("data-tooltip", "Selection (S)");
	await expect(page.locator('.just-button[aria-label="Color picker"]')).toHaveAttribute("data-tooltip", "Color picker (I)");
	await expect(page.locator('.just-button[aria-label="Magnifier"]')).toHaveAttribute("data-tooltip", "Magnifier (Z)");
	const press = async (keys) => {
		const tools = [];
		for (const key of keys) {
			await page.keyboard.press(key);
			tools.push((await tool(page)).replace("TOOL_", ""));
		}
		return tools;
	};
	expect(await press("pssspss")).toEqual(["PENCIL", "SELECT", "FREE_FORM_SELECT", "SELECT", "PENCIL", "SELECT", "FREE_FORM_SELECT"]);
	expect(await press("ps")).toEqual(["PENCIL", "FREE_FORM_SELECT"]); // (the last one used)
	expect(await press("eiizz")).toEqual(["ERASER", "PICK_COLOR", "ERASER", "MAGNIFIER", "ERASER"]);
	expect(await press("bzizz")).toEqual(["FILL", "MAGNIFIER", "PICK_COLOR", "MAGNIFIER", "PENCIL"]);
	// Not in a field, and with a modifier they are something else.
	await page.locator(".just-zoom-input, .just-status-bar input:not([type=range])").first().focus();
	await page.keyboard.press("s");
	expect(await tool(page)).toBe("TOOL_PENCIL");
});

test("Ctrl+plus and minus zoom; the numpad's change the size", async ({ page }) => {
	await openJust(page);
	await page.locator(".just-group-brushes .just-split-main").click();
	await page.evaluate(() => { brush_size = 20; });
	const size = () => page.evaluate(() => brush_size);
	await page.keyboard.press("Control+Equal");
	expect([await zoom(page), await size()]).toEqual([150, 20]);
	await page.keyboard.press("Control+Minus");
	await page.keyboard.press("Control+Shift+Minus");
	expect([await zoom(page), await size()]).toEqual([75, 20]);
	await page.keyboard.press("Control+NumpadAdd");
	expect([await zoom(page), await size()]).toEqual([75, 21]);
	await page.keyboard.press("Control+0");
	// "+" and "-" alone change the size everywhere: a laptop may have no numpad.
	await page.keyboard.press("-");
	expect([await zoom(page), await size()]).toEqual([100, 20]);
	// A selection stays as it is while the picture is zoomed.
	await page.keyboard.press("Control+a");
	const before = await place(page);
	await page.keyboard.press("Control+Equal");
	expect(await place(page)).toEqual(before);
	expect(await zoom(page)).toBe(150);
});

test("Escape takes back a selection with all that was done to it, Ctrl+Y brings it back", async ({ page }) => {
	await openJust(page);
	await draw_block(page);
	const steps = await page.evaluate(() => undos.length);
	const is_as_before = async () => {
		expect(await place(page)).toBe(null);
		expect(await dark_box(page)).toEqual(BLOCK);
		expect(await page.evaluate(() => [undos.length, current_history_node.name])).toEqual([steps, "Block"]);
	};
	await page.keyboard.press("s");
	const select = () => drag(page, [[30, 30], [110, 90]]);
	// Only made:
	await select();
	await page.keyboard.press("Escape");
	await is_as_before();
	// Moved, moved with the arrows, resized, left a copy, colors inverted and turned:
	await select();
	await drag(page, [[70, 60], [270, 160]]);
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Alt+ArrowRight");
	await page.keyboard.down("Control");
	await drag(page, [[270, 160], [270, 220]]);
	await page.keyboard.up("Control");
	const moved = await place(page);
	expect(moved).toEqual([231, 190, 91, 61]);
	const copy = await dark_box(page);
	expect(copy).not.toEqual(BLOCK);
	await page.keyboard.press("Escape");
	await is_as_before();
	await page.keyboard.press("Control+y");
	expect(await place(page)).toEqual(moved);
	expect(await dark_box(page)).toEqual(copy);
	await page.keyboard.press("Escape");
	await is_as_before();
	await select();
	await page.keyboard.press("Control+Shift+i");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Escape");
	await is_as_before();
	// Pasted:
	await page.evaluate(async () => {
		const { paste } = await import("/src/functions.js");
		const { make_canvas } = await import("/src/helpers.js");
		paste(make_canvas(50, 50));
	});
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Escape");
	await is_as_before();
	// Enter still puts it down.
	await select();
	await drag(page, [[70, 60], [270, 160]]);
	await page.keyboard.press("Enter");
	expect(await dark_box(page)).toEqual([240, 140, 299, 179]);
});

test("Escape takes an open text back, Ctrl+Y brings it back", async ({ page }) => {
	await openJust(page);
	await draw_block(page);
	await type_text(page);
	await page.keyboard.press("Escape");
	await expect(page.locator(".textbox-editor")).toHaveCount(0);
	expect(await dark_box(page)).toEqual(BLOCK);
	await page.keyboard.press("Control+y");
	await expect(page.locator(".textbox-editor")).toHaveCount(1);
	expect(await page.evaluate(() => textbox.editor.text)).toBe("Hello");
	// Changed, put down, and it is a step as always.
	await page.keyboard.type("!");
	await page.keyboard.press("Control+Space");
	await expect(page.locator(".textbox-editor")).toHaveCount(0);
	await expect.poll(async () => (await dark_box(page))[2]).toBeGreaterThan(200);
	await page.keyboard.press("Control+z");
	expect(await dark_box(page)).toEqual(BLOCK);
	// An empty box goes and leaves nothing.
	const steps = await page.evaluate(() => undos.length);
	await page.keyboard.press("t");
	await drag(page, [[200, 50], [420, 150]]);
	await expect(page.locator(".textbox-editor")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(page.locator(".textbox-editor")).toHaveCount(0);
	expect(await page.evaluate(() => undos.length)).toBe(steps);
});

test("Ctrl+C and Ctrl+X with nothing selected take the whole picture", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openJust(page);
	await draw_block(page);
	const copied = () => page.evaluate(async () => {
		const [item] = await navigator.clipboard.read();
		if (!item.types.includes("image/png")) {
			return null;
		}
		const { width, height } = await createImageBitmap(await item.getType("image/png"));
		return `${width}x${height}`;
	});
	const size = await page.evaluate(() => `${main_canvas.width}x${main_canvas.height}`);
	const empty = () => page.evaluate(() => navigator.clipboard.writeText("-"));
	for (const key of ["Control+c", "Control+Insert"]) {
		await empty();
		await page.keyboard.press(key);
		await expect.poll(copied, key).toBe(size);
		expect(await dark_box(page)).toEqual(BLOCK);
	}
	for (const key of ["Control+x", "Shift+Delete"]) {
		await empty();
		await page.keyboard.press(key);
		await expect.poll(copied, key).toBe(size);
		expect(await dark_box(page)).toBe(null);
		expect(await page.evaluate(() => current_history_node.name)).toBe("Cut");
		await page.keyboard.press("Control+z");
		expect(await dark_box(page)).toEqual(BLOCK);
	}
	// A window has the keys: nothing is cut behind it.
	await empty();
	await page.evaluate(async () => { (await import("/src/functions.js")).show_about_paint(); });
	const about = page.locator(".about-paint");
	await about.locator(".window-title").click();
	await expect.poll(() => about.evaluate((w) => w.contains(document.activeElement))).toBe(true);
	await page.keyboard.press("Control+x");
	expect(await dark_box(page)).toEqual(BLOCK);
	expect(await copied()).toBe(null);
	await page.locator(".window:visible").getByRole("button", { name: "OK" }).or(about.locator(".window-close-button")).first().click();
	// Without the browser's clipboard (http) it goes with the event.
	const data = await page.evaluate(() => {
		Object.defineProperty(navigator, "clipboard", { value: undefined });
		const clipboardData = new DataTransfer();
		document.body.dispatchEvent(new ClipboardEvent("cut", { clipboardData, bubbles: true, cancelable: true }));
		return clipboardData.getData("text/uri-list").slice(0, 22);
	});
	expect(data).toBe("data:image/png;base64,");
	expect(await dark_box(page)).toBe(null);
	await expect(page.locator(".window:visible")).toHaveCount(0);
});

test("the app's keys work in an open text: save, new layer, gridlines, full screen", async ({ page }) => {
	await openJust(page);
	await type_text(page);
	await page.keyboard.press("Control+g");
	expect(await page.evaluate(() => localStorage["jspaint just gridlines"] ?? document.querySelector('.menu-item[aria-label="Gridlines"]').getAttribute("aria-checked"))).toBeTruthy();
	await expect(page.locator(".textbox-editor")).toBeFocused();
	// F12: the text is on the picture that is saved.
	await page.keyboard.press("F12");
	await expect(page.locator(".window:visible .window-title")).toHaveText("Save As");
	await page.locator(".window:visible").getByRole("button", { name: "Cancel" }).click();
	await expect(page.locator(".window:visible")).toHaveCount(0);
	await type_text(page, "again");
	await page.keyboard.press("Control+Shift+n");
	await expect(page.locator(".textbox-editor")).toHaveCount(0);
	await expect.poll(() => page.evaluate(() => current_history_node.layers?.list.length)).toBe(2);
	// Those that edit the text are still its own.
	await type_text(page, "abc");
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Control+b");
	expect(await page.evaluate(() => [text_tool_font.bold, textbox.editor.text, Boolean(selection)])).toEqual([true, "abc", false]);
});

test("in a text Ctrl+L, E, R align and Ctrl+Shift+> and < change its size", async ({ page }) => {
	await openJust(page);
	await type_text(page);
	const font = () => page.evaluate(() => [text_tool_font.align ?? "left", text_tool_font.size]);
	await page.keyboard.press("Control+a");
	const [, size] = await font();
	await page.keyboard.press("Control+e");
	expect(await font()).toEqual(["center", size]);
	await page.keyboard.press("Control+r");
	expect(await font()).toEqual(["right", size]);
	await page.keyboard.press("Control+l");
	expect(await font()).toEqual(["left", size]);
	await page.keyboard.press("Control+Shift+Period");
	const [, bigger] = await font();
	expect(bigger).toBeGreaterThan(size);
	await page.keyboard.press("Control+Shift+Comma");
	await page.keyboard.press("Control+Shift+Comma");
	expect((await font())[1]).toBeLessThan(size);
	await expect(page.locator(".textbox-editor")).toBeFocused();
	await expect(page.locator('.just-text-bar [data-align="center"]')).toHaveAttribute("data-tooltip", "Align center (Ctrl+E)");
});

test("Alt+arrows resize a selection by 10 px, with Ctrl by 1; Space puts it down", async ({ page }) => {
	await openJust(page);
	await draw_block(page);
	await page.keyboard.press("s");
	await drag(page, [[40, 40], [99, 79]]);
	expect(await place(page)).toEqual([40, 40, 60, 40]);
	const steps = await page.evaluate(() => undos.length);
	await page.keyboard.press("Alt+ArrowRight");
	await page.keyboard.press("Alt+ArrowDown");
	expect(await place(page)).toEqual([40, 40, 70, 50]);
	await page.keyboard.press("Control+Alt+ArrowLeft");
	await page.keyboard.press("Control+Alt+ArrowUp");
	expect(await place(page)).toEqual([40, 40, 69, 49]);
	expect(await page.evaluate(() => undos.length)).toBe(steps + 1); // (one step for all in a row)
	for (let i = 0; i < 8; i++) {
		await page.keyboard.press("Alt+ArrowUp");
	}
	expect(await place(page)).toEqual([40, 40, 69, 1]);
	await page.keyboard.press("Alt+ArrowDown");
	await page.keyboard.press("Space");
	expect(await place(page)).toBe(null);
	expect(await dark_box(page)).toEqual([40, 40, 108, 50]);
	expect(await tool(page)).toBe("TOOL_SELECT");
	// Nothing else opens or moves with Alt.
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
});

test("an open shape: Alt+arrows, arrows with Shift or Ctrl, Space", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-shape[data-tooltip="Rectangle"]').click();
	await drag(page, [[100, 100], [160, 140]]);
	const frame = page.locator(".open-shape");
	const box = () => frame.evaluate((element) => [element.offsetWidth, element.offsetHeight]);
	const [width, height] = await box();
	const before = await dark_box(page);
	await page.keyboard.press("Shift+ArrowRight");
	await page.keyboard.press("Control+ArrowRight");
	await page.keyboard.press("ArrowRight");
	expect(await dark_box(page)).toEqual([before[0] + 3, before[1], before[2] + 3, before[3]]);
	await page.keyboard.press("Alt+ArrowRight");
	await page.keyboard.press("Control+Alt+ArrowDown");
	expect(await box()).toEqual([width + 10, height + 1]);
	expect(await dark_box(page)).toEqual([before[0] + 3, before[1], before[2] + 13, before[3] + 1]);
	await page.keyboard.press("Space");
	await expect(frame).toHaveCount(0);
	expect(await dark_box(page)).toEqual([before[0] + 3, before[1], before[2] + 13, before[3] + 1]);
});

test("Shift at a corner keeps the proportions, of a selection and of an open shape", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("s");
	await drag(page, [[40, 40], [139, 89]]);
	expect(await place(page)).toEqual([40, 40, 100, 50]);
	const drag_corner = async (container, dx, dy) => {
		// (The handles go around from the top right one; the seventh is the bottom right one.)
		const { x, y, width, height } = await page.locator(`${container} .handle`).nth(6).boundingBox();
		await page.mouse.move(x + width / 2, y + height / 2);
		await page.mouse.down();
		await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: 5 });
		await page.mouse.up();
	};
	await page.keyboard.down("Shift");
	await drag_corner(".selection", 100, 5);
	await page.keyboard.up("Shift");
	const [x, y, width, height] = await place(page);
	expect([x, y]).toEqual([40, 40]);
	expect(Math.abs(width - 200)).toBeLessThanOrEqual(3);
	expect(Math.abs(width - 2 * height)).toBeLessThanOrEqual(1);
	await drag_corner(".selection", -50, 20); // without it: free
	const [, , free_width, free_height] = await place(page);
	expect(free_width).toBeLessThan(width);
	expect(free_height).toBeGreaterThan(height);
	await page.keyboard.press("Escape");
	await page.locator('.just-shape[data-tooltip="Oval"]').click();
	await drag(page, [[100, 100], [180, 140]]);
	await page.keyboard.down("Shift");
	await drag_corner(".open-shape", 80, 0);
	await page.keyboard.up("Shift");
	const shape = await page.locator(".open-shape").evaluate((element) => element.offsetWidth / element.offsetHeight);
	expect(Math.abs(shape - 2)).toBeLessThan(0.1);
});

test("the Pencil with Shift draws a straight line in the direction it begins", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("p");
	await page.keyboard.down("Shift");
	await drag(page, [[50, 50], [150, 58], [150, 150]]);
	expect(await dark_box(page)).toEqual([50, 50, 150, 50]);
	await drag(page, [[250, 50], [245, 120], [300, 120]]);
	expect(await dark_box(page, [200, 0, 200, 320])).toEqual([250, 50, 250, 120]);
	await drag(page, [[50, 200], [100, 250], [180, 250]]);
	expect(await dark_box(page, [0, 160, 220, 150])).toEqual([50, 200, 100, 250]);
	expect(await page.evaluate(() => [[75, 225], [75, 200]].map(([x, y]) => main_ctx.getImageData(x, y, 1, 1).data[0] < 100))).toEqual([true, false]);
	await page.keyboard.up("Shift");
	await page.keyboard.press("Control+z");
	expect(await dark_box(page, [0, 160, 220, 150])).toBe(null);
	// Pressed in the middle of a stroke: from there on.
	await drag(page, [[300, 200], [320, 230]], { release: false });
	await page.keyboard.down("Shift");
	const { x, y } = await page.evaluate(() => { const { left, top } = main_canvas.getBoundingClientRect(); return { x: left, y: top }; });
	await page.mouse.move(x + 400.5, y + 236.5, { steps: 8 });
	await page.mouse.up();
	await page.keyboard.up("Shift");
	expect(await dark_box(page, [330, 160, 150, 150])).toEqual([330, 230, 400, 230]);
	// Another tool stays free.
	await page.locator(".just-group-brushes .just-split-main").click();
	await page.keyboard.down("Shift");
	await drag(page, [[300, 30], [340, 60], [380, 30]]);
	await page.keyboard.up("Shift");
	expect((await dark_box(page, [280, 0, 200, 150]))[3]).toBeGreaterThan(55);
});

test("the layers' keys work before the panel was ever opened", async ({ page }) => {
	await openJust(page);
	await draw_block(page);
	await page.keyboard.press("Control+h");
	await expect.poll(() => page.evaluate(() => current_history_node.layers?.list.map(({ hidden }) => Boolean(hidden)))).toEqual([true]);
	await expect(page.locator(".just-layers-panel:visible")).toHaveCount(0);
	await page.keyboard.press("Control+z");
	expect(await dark_box(page)).toEqual(BLOCK);
});

test("Ctrl+Shift with a letter that Paint does not know does nothing", async ({ page }) => {
	await openJust(page);
	for (const letter of "aefow") {
		await page.keyboard.press(`Control+Shift+${letter}`);
	}
	await page.keyboard.press("Control+Shift+r");
	expect(await place(page)).toBe(null);
	await expect(page.locator(".window:visible, dialog[open], .bitmap-view")).toHaveCount(0);
});

test("PageDown, End and Home move the view of a big picture", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { resize_canvas_and_save_dimensions, set_magnification } = await import("/src/functions.js");
		resize_canvas_and_save_dimensions(3000, 3000);
		set_magnification(1);
		$canvas_area.scrollTop(0).scrollLeft(0);
	});
	const scroll = () => page.evaluate(() => [Math.round($canvas_area.scrollLeft()), Math.round($canvas_area.scrollTop())]);
	await page.keyboard.press("p");
	await page.keyboard.press("PageDown");
	await expect.poll(async () => (await scroll())[1]).toBeGreaterThan(200);
	await page.keyboard.press("End");
	const bottom = await page.evaluate(() => $canvas_area[0].scrollHeight - $canvas_area[0].clientHeight);
	await expect.poll(async () => (await scroll())[1]).toBeGreaterThan(bottom - 3);
	await page.keyboard.press("Control+End");
	await expect.poll(async () => (await scroll())[0]).toBeGreaterThan(1000);
	await page.keyboard.press("Home");
	await page.keyboard.press("Control+Home");
	await expect.poll(scroll).toEqual([0, 0]);
});

test("the Win98 UI keeps its own keys", async ({ page }) => {
	await openApp(page);
	await draw_block(page);
	const before = await tool(page);
	for (const key of "siz") {
		await page.keyboard.press(key);
	}
	expect(await tool(page)).toBe(before);
	await page.locator('.tool[title="Select"]').click();
	await drag(page, [[30, 30], [110, 90]]);
	await drag(page, [[70, 60], [270, 160]]);
	await page.keyboard.press("Escape"); // puts it down
	expect(await dark_box(page)).toEqual([240, 140, 299, 179]);
	await page.locator('.tool[title="Pencil"]').click();
	await page.keyboard.down("Shift");
	await drag(page, [[50, 50], [100, 70]]);
	await page.keyboard.up("Shift");
	expect((await dark_box(page, [0, 0, 150, 120]))[3]).toBe(70);
	await page.keyboard.press("Control+x"); // nothing is selected
	expect(await dark_box(page, [0, 0, 150, 120])).not.toBe(null);
});

// What the review before 3.0 found: Cut without a selection takes everything, so it must be meant.
test("Cut never takes the whole picture by accident", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openJust(page);
	await draw_block(page);
	const steps = () => page.evaluate(() => undos.length);
	// A key that is held: the selection only.
	for (const [modifier, key] of [["Shift", "Delete"], ["Control", "x"]]) {
		await page.keyboard.press("s");
		await drag(page, [[120, 100], [180, 140]]);
		const before = await steps();
		await page.keyboard.down(modifier);
		for (let i = 0; i < 4; i++) {
			await page.keyboard.down(key);
		}
		await page.keyboard.up(key);
		await page.keyboard.up(modifier);
		expect(await dark_box(page), `${modifier}+${key} held`).toEqual(BLOCK);
		expect(await steps()).toBe(before + 1);
	}
	// "Delete layer" with a plain picture, the panel never opened:
	const before = await steps();
	await page.keyboard.press("Control+Shift+Delete");
	await page.waitForTimeout(300);
	expect(await dark_box(page)).toEqual(BLOCK);
	expect(await steps()).toBe(before);
	// A curve that is not finished:
	await page.locator('.just-shape[data-tooltip="Curve"]').click();
	await drag(page, [[200, 200], [300, 250]]);
	await page.keyboard.press("Control+x");
	expect(await dark_box(page, [0, 0, 480, 150])).toEqual(BLOCK);
	await page.keyboard.press("p");
	// A hidden layer: nobody would see that it is empty now.
	await page.keyboard.press("Control+h");
	await expect.poll(() => page.evaluate(() => current_history_node.layers?.list[0].hidden)).toBe(true);
	const hidden = await steps();
	await page.keyboard.press("Control+x");
	expect(await steps()).toBe(hidden);
	await page.keyboard.press("Control+h");
	expect(await dark_box(page, [0, 0, 480, 150])).toEqual(BLOCK);
});

test("what is copied is in the clipboard at once, however busy the page is", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openJust(page);
	await draw_block(page);
	await page.evaluate(() => {
		HTMLCanvasElement.prototype.toBlob = () => { }; // (it waits until the page has nothing else to do: here for ever)
		return navigator.clipboard.writeText("-");
	});
	const is_copied = () => page.evaluate(async () => (await navigator.clipboard.read())[0].types.includes("image/png"));
	await page.keyboard.press("Control+x");
	await expect.poll(is_copied).toBe(true);
	expect(await dark_box(page)).toBe(null);
	// It is the picture as it was before it was cut, and the newer copy wins.
	await page.keyboard.press("Control+v");
	await expect.poll(() => place(page)).not.toBe(null);
	await page.keyboard.press("Space");
	expect(await dark_box(page)).toEqual(BLOCK);
	await drag(page, [[50, 50], [59, 59]]); // (Select is the tool since the paste)
	await page.evaluate(async () => {
		const { copy_picture } = await import("/src/functions.js");
		copy_picture(main_canvas);
		copy_picture(selection.canvas);
	});
	// (It cannot be read while the second copy gets there.)
	await expect.poll(() => page.evaluate(async () => (await createImageBitmap(await (await navigator.clipboard.read())[0].getType("image/png"))).width).catch(() => null)).toBe(10);
	await page.waitForTimeout(500);
	expect(await page.evaluate(async () => (await createImageBitmap(await (await navigator.clipboard.read())[0].getType("image/png"))).width)).toBe(10);
});

test("Cut right after a text waits for its last letters", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openJust(page);
	await type_text(page, "ab");
	await expect.poll(() => page.evaluate(() => Boolean(textbox.image) && !textbox.late_image)).toBe(true);
	await page.evaluate(async () => {
		const { deselect, edit_cut } = await import("/src/functions.js");
		textbox.$editor[0].focus();
		document.execCommand("insertText", false, "cdefgh");
		if (!textbox.late_image) { throw new Error("nothing was loading"); }
		deselect();
		edit_cut();
	});
	await expect.poll(() => page.evaluate(() => current_history_node.name)).toBe("Cut");
	expect(await dark_box(page)).toBe(null);
	await page.keyboard.press("Control+z");
	const all = await dark_box(page);
	// (As wide as the same text that was put down in peace.)
	await page.keyboard.press("Control+z");
	await type_text(page, "abcdefgh");
	await expect.poll(() => page.evaluate(() => Boolean(textbox.image) && !textbox.late_image)).toBe(true);
	await page.keyboard.press("Control+Space");
	expect(await dark_box(page)).toEqual(all);
});

test("keys that belong to something else: the layers' list, the Thumbnail, the browser's Back", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { resize_canvas_and_save_dimensions, set_magnification } = await import("/src/functions.js");
		resize_canvas_and_save_dimensions(480, 3000);
		set_magnification(1);
		$canvas_area.scrollTop(0);
		window.addEventListener("keydown", (event) => { window.last_key_prevented = event.defaultPrevented; });
	});
	await page.locator(".just-layers-button").click();
	await page.locator(".just-layer").first().focus();
	await page.keyboard.press("PageDown");
	expect(await page.evaluate(() => [window.last_key_prevented, $canvas_area.scrollTop()])).toEqual([false, 0]);
	await page.evaluate(() => { document.activeElement.blur(); });
	await page.keyboard.press("Alt+ArrowLeft");
	expect(await page.evaluate(() => window.last_key_prevented)).toBe(true);
	// Escape closes the Thumbnail, and the selection stays where it was moved.
	await page.keyboard.press("s");
	await drag(page, [[40, 40], [99, 79]]);
	await page.keyboard.press("ArrowRight");
	await page.evaluate(async () => { (await import("/src/functions.js")).toggle_thumbnail(); });
	await page.locator(".thumbnail-window .window-title").click();
	await expect.poll(() => page.evaluate(() => Boolean(document.activeElement.closest(".thumbnail-window")))).toBe(true); // (a moment after the click)
	await page.keyboard.press("Escape");
	expect(await place(page)).toEqual([41, 40, 60, 40]);
});

test("a thin strip dragged wide with Shift stays as big as a canvas can be", async ({ page }) => {
	await openJust(page);
	await page.keyboard.press("s");
	await drag(page, [[40, 10], [41, 209]]);
	expect(await place(page)).toEqual([40, 10, 2, 200]);
	const { x, y, width, height } = await page.locator(".selection .handle").nth(6).boundingBox();
	await page.keyboard.down("Shift");
	await page.mouse.move(x + width / 2, y + height / 2);
	await page.mouse.down();
	await page.mouse.move(x + width / 2 + 300, y + height / 2, { steps: 3 });
	await page.mouse.up();
	await page.keyboard.up("Shift");
	const [, , new_width, new_height] = await place(page);
	expect(new_height).toBeLessThanOrEqual(16384);
	expect(new_width).toBeGreaterThan(100);
	await page.keyboard.press("Escape");
	expect(await place(page)).toBe(null);
});
