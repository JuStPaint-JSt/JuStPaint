// Gestures that end in another way than with a release of the button, and what they leave
// (code review before 2.0.0).
/* global current_history_node, main_canvas, main_ctx, pointer_active, redos, selection, textbox, undos */
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, openApp, openJust } from "./helpers.js";

const engine = (page, name, ...args) => page.evaluate(async ([name, args]) => { (await import("/src/functions.js"))[name](...args); }, [name, args]);
const pick = (page, tool) => page.evaluate(async (tool) => {
	const { get_tool_by_id, select_tool } = await import("/src/functions.js");
	select_tool(get_tool_by_id(tool));
}, tool);
const point = async (page, x, y) => {
	const box = await page.locator(".main-canvas").boundingBox();
	return /** @type {[number, number]} */ ([box.x + box.width * x, box.y + box.height * y]);
};

test("a middle click on the picture pastes nothing (Linux: what is selected elsewhere)", async ({ page }) => {
	await openJust(page);
	await page.evaluate(() => {
		window.pastes = 0;
		addEventListener("paste", () => { window.pastes += 1; }, true);
		const text = document.body.appendChild(document.createElement("p"));
		text.textContent = "selected";
		text.style.cssText = "position: fixed; top: 0; z-index: 9999; user-select: text";
		getSelection().selectAllChildren(text);
		document.execCommand("copy");
	});
	await page.mouse.click(...await point(page, 0.5, 0.5), { button: "middle" });
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => window.pastes)).toBe(0);
	await expect(page.locator(".window:visible")).toHaveCount(0);
});

for (const [name, open] of [["Just", openJust], ["Win98", openApp]]) {
	test(`${name}: a middle click does not make the next image command forget the work since`, async ({ page }) => {
		await open(page);
		await page.mouse.click(...await point(page, 0.5, 0.5), { button: "middle" });
		await engine(page, "resize_canvas_and_save_dimensions", 500, 300);
		await page.evaluate(async () => { (await import("/src/image-manipulation.js")).rotate(Math.PI / 2); });
		expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual([300, 500]);
	});
}

test("Delete while a selection is dragged ends the drag", async ({ page }) => {
	await openJust(page);
	await pick(page, "TOOL_SELECT");
	await dragOnCanvas(page, [0.2, 0.2], [0.4, 0.4]);
	expect(await page.evaluate(() => selection !== null)).toBe(true);
	await page.mouse.move(...await point(page, 0.3, 0.3));
	await page.mouse.down();
	await page.mouse.move(...await point(page, 0.4, 0.4), { steps: 4 });
	await page.keyboard.press("Delete");
	const steps = await page.evaluate(() => undos.length);
	await page.mouse.move(...await point(page, 0.6, 0.6), { steps: 4 });
	await page.mouse.up();
	expect(await page.evaluate(() => [selection, undos.length, current_history_node.name])).toEqual([null, steps, "Clear Selection"]);
});

test("Escape while a new text box is drawn takes back that box, not the text before it", async ({ page }) => {
	await openJust(page);
	await pick(page, "TOOL_TEXT");
	await dragOnCanvas(page, [0.1, 0.1], [0.5, 0.3]);
	await expect(page.locator("div.textbox-editor")).toBeFocused();
	await page.keyboard.type("Hello");
	await page.mouse.move(...await point(page, 0.2, 0.6));
	await page.mouse.down();
	await page.mouse.move(...await point(page, 0.6, 0.8), { steps: 4 });
	await page.keyboard.press("Escape");
	await page.mouse.up();
	expect(await page.evaluate(() => [textbox, redos.length])).toEqual([null, 0]);
	expect(await page.evaluate(() => main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data.some((value) => value < 100))).toBe(true);
});

test("the system takes a touch away: the stroke ends", async ({ page }) => {
	await openJust(page);
	await pick(page, "TOOL_BRUSH");
	await page.mouse.move(...await point(page, 0.2, 0.2));
	await page.mouse.down();
	await page.mouse.move(...await point(page, 0.4, 0.4), { steps: 4 });
	await page.evaluate(() => { window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true })); });
	expect(await page.evaluate(() => [pointer_active, undos.length])).toEqual([false, 1]);
	await page.mouse.up();
});

test("Win98 Attributes refuses a size no picture can have", async ({ page }) => {
	await openApp(page);
	const size = await page.evaluate(() => [main_canvas.width, main_canvas.height]);
	await engine(page, "image_attributes");
	const attributes = page.locator(".window", { hasText: "Attributes" }).first();
	const [width, height] = [attributes.locator("input[type=number], input[type=text]").nth(0), attributes.locator("input[type=number], input[type=text]").nth(1)];
	await width.fill("30000");
	await height.fill("30000");
	await attributes.locator("button", { hasText: "OK" }).click();
	await expect(page.locator(".window.message-box")).toContainText("There is not enough memory");
	expect(await page.evaluate(() => [main_canvas.width, main_canvas.height])).toEqual(size);
	expect(await page.evaluate(() => localStorage.getItem("width"))).not.toBe("30000");
});
