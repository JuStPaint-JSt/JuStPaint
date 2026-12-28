// Edit > History in the Just UI (D-075).
/* global current_history_node, root_history_node, undos */
import { readFileSync, readdirSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { canvasSample, dragOnCanvas, maxDifference, openJust } from "./helpers.js";

const steps = (page) => page.locator(".just-history-step");
const names = (page) => page.locator(".just-history-name").allTextContents();
const undone = (page) => steps(page).evaluateAll((rows) => rows.map((row) => row.classList.contains("just-history-undone")));
const current = (page) => page.locator('.just-history-step[aria-selected="true"]');
const pick = (page, tool) => page.evaluate(async (tool) => {
	const { get_tool_by_id, select_tool } = await import("/src/functions.js");
	select_tool(get_tool_by_id(tool));
}, tool);
const open_history = async (page) => {
	await page.evaluate(async () => { (await import("/src/functions.js")).show_document_history(); });
	await expect(page.locator(".just-history-list")).toBeVisible();
};
/** Pencil, Brush; both undone; Eraser: the first two stand on a line of their own. */
async function draw_with_a_branch(page) {
	await pick(page, "TOOL_PENCIL");
	await dragOnCanvas(page, [0.1, 0.1], [0.3, 0.1]);
	await pick(page, "TOOL_BRUSH");
	await dragOnCanvas(page, [0.1, 0.3], [0.3, 0.3]);
	await page.keyboard.press("Control+z");
	await page.keyboard.press("Control+z");
	await dragOnCanvas(page, [0.1, 0.5], [0.3, 0.5]);
}

test("every step in the order it was made; what was undone and left behind has a line of its own", async ({ page }) => {
	await openJust(page);
	await draw_with_a_branch(page);
	await open_history(page);
	expect(await names(page)).toEqual(["New", "Pencil", "Brush", "Brush"]);
	expect(await undone(page)).toEqual([false, true, true, false]);
	await expect(current(page)).toContainText("Brush");
	await expect(page.locator(".just-history-count")).toHaveText("Steps: 3");
	// The dots of the two are on another line than the rest.
	const xs = await page.locator(".just-history-lines circle").evaluateAll((dots) => dots.map((dot) => dot.getAttribute("cx")));
	expect(xs[0]).toBe(xs[3]);
	expect(xs[1]).toBe(xs[2]);
	expect(xs[1]).not.toBe(xs[0]);
	// A new step comes in at the end, also while the window is open.
	await dragOnCanvas(page, [0.05, 0.9], [0.1, 0.9]);
	await expect(steps(page)).toHaveCount(5);
	await expect(current(page)).toHaveAttribute("id", "just-history-4");
});

test("a click and the arrow keys go to a step, exactly as it was", async ({ page }) => {
	await openJust(page);
	await pick(page, "TOOL_PENCIL");
	await dragOnCanvas(page, [0.1, 0.1], [0.3, 0.1]);
	const with_pencil = await canvasSample(page);
	await page.keyboard.press("Control+z");
	await pick(page, "TOOL_BRUSH");
	await dragOnCanvas(page, [0.1, 0.5], [0.3, 0.5]);
	const with_brush = await canvasSample(page);
	await open_history(page);
	await steps(page).nth(1).click();
	expect(maxDifference(await canvasSample(page), with_pencil)).toBeLessThanOrEqual(2);
	expect(await undone(page)).toEqual([false, false, true]);
	await page.keyboard.press("ArrowDown");
	expect(maxDifference(await canvasSample(page), with_brush)).toBeLessThanOrEqual(2);
	await page.keyboard.press("Home");
	expect(await page.evaluate(() => [current_history_node === root_history_node, undos.length])).toEqual([true, 0]);
	await page.keyboard.press("ArrowUp"); // (there is none before it)
	await expect(current(page)).toContainText("New");
	await page.keyboard.press("End");
	await expect(current(page)).toContainText("Brush");
});

test("small pictures only of the steps in view, given back when the window closes", async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { undoable } = await import("/src/functions.js");
		for (let i = 0; i < 60; i++) {
			undoable({ name: "Pencil", icon: null });
		}
	});
	await open_history(page);
	await expect(steps(page)).toHaveCount(61);
	const pictures = page.locator(".just-history-thumbnail canvas");
	await expect.poll(() => pictures.count()).toBeGreaterThan(5);
	expect(await pictures.count()).toBeLessThan(20);
	// The current step is in view.
	const [list, row] = [await page.locator(".just-history-list").boundingBox(), await current(page).boundingBox()];
	expect(row.y + row.height).toBeLessThanOrEqual(list.y + list.height + 1);
	await page.locator(".just-history .window-close-button").click();
	await expect(page.locator(".just-history")).toHaveCount(0);
});

test("File > New empties the open History; the Win98 UI keeps its own window", async ({ page }) => {
	await openJust(page);
	await draw_with_a_branch(page);
	await open_history(page);
	await page.evaluate(async () => { (await import("/src/functions.js")).reset_document(); });
	expect(await names(page)).toEqual(["New"]);
	await page.locator(".just-history .window-close-button").click();
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await page.evaluate(async () => { (await import("/src/functions.js")).show_document_history(); });
	await expect(page.locator(".history-window .history-entry")).toHaveCount(1);
	await expect(page.locator(".just-history")).toHaveCount(0);
});

for (const language of ["en", "pl"]) {
	test(`every step has the icon of its kind: also the newer shapes, and what is done to a selection (${language})`, async ({ page }) => {
		await page.addInitScript((language) => { localStorage["jspaint language"] = language; }, language);
		await openJust(page);
		const icons = () => page.locator(".just-history-step > .just-icon use").evaluateAll((uses) => uses.map((use) => use.getAttribute("href").split("#")[1]));
		await open_history(page);
		await page.evaluate(async () => {
			const { change_layers, clear, delete_selection, deselect, image_invert_colors, select_all, undoable } = await import("/src/functions.js");
			const { flip_horizontal, flip_vertical, rotate, stretch_and_skew } = await import("/src/image-manipulation.js");
			const { tools } = await import("/src/tools.js");
			const { path_shapes } = await import("/src/just/just-shapes.js");
			const turn = Math.PI / 2;
			for (const { tool } of path_shapes) {
				undoable({ name: tool.name, icon: tool.help_icon });
			}
			for (const { name, help_icon } of tools) {
				undoable({ name, icon: help_icon });
			}
			rotate(turn);
			rotate(-turn);
			stretch_and_skew(0.5, 1, 0, 0);
			stretch_and_skew(1, 1, 0.1, 0);
			stretch_and_skew(1, 0.9, 0, 0.1);
			flip_horizontal();
			flip_vertical();
			image_invert_colors();
			select_all();
			rotate(turn);
			stretch_and_skew(0.5, 0.5, 0, 0);
			flip_vertical();
			delete_selection();
			clear();
			deselect();
			change_layers("New layer", (layers) => layers);
		});
		expect(await icons()).toEqual([
			"new", ...Array(17).fill("shapes"),
			"free-form", "select", "eraser", "fill", "history", "history", "pencil", "brush", "brush", "text", ...Array(6).fill("shapes"),
			"rotate", "rotate-left", "resize", "resize", "resize", "flip-horizontal", "flip", "invert-colors",
			"select-all", "rotate", "resize", "flip", "delete", "delete", "layers",
		]);
	});
}

test("the pictures of all steps (help/) have an icon in Just, and the sprite has it", async ({ page }) => {
	await openJust(page);
	await open_history(page);
	const files = readdirSync("app/help").filter((name) => !["p_blank.png", "p_eye.gif", "p_zoom.gif"].includes(name)); // (no step has the last two)
	await page.evaluate(async (files) => {
		const { undoable } = await import("/src/functions.js");
		files.forEach((icon) => { undoable({ name: icon, icon }); });
	}, files);
	const icons = await page.locator(".just-history-step > .just-icon use").evaluateAll((uses) => uses.map((use) => use.getAttribute("href").split("#")[1]));
	expect(icons).toHaveLength(files.length + 1);
	const sprite = readFileSync("app/images/just/icons.svg", "utf8");
	files.forEach((name, i) => {
		expect(icons[i + 1], name).not.toBe("history");
		expect(sprite, name).toContain(`id="${icons[i + 1]}"`);
	});
});
