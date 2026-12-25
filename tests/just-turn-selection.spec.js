// The round handle turns a selection in the Just UI (D-081).
/* global main_canvas, main_ctx, selected_colors, selection, undos */
import { test, expect } from "./fixtures.js";
import { openJust, selectTool, waitForAutosave } from "./helpers.js";

/** In picture pixels, at 100 %. */
async function drag(page, points, { release = true } = {}) {
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.mouse.move(x + points[0][0] + 0.5, y + points[0][1] + 0.5);
	await page.mouse.down();
	for (const point of points.slice(1)) {
		await page.mouse.move(x + point[0] + 0.5, y + point[1] + 0.5, { steps: 4 });
	}
	if (release) {
		await page.mouse.up();
	}
}
/** Drags the round handle that can be seen to a place on the picture. */
async function turn_to(page, [x, y], options) {
	const handle = await page.locator(".selection .turning-handle:visible").last().boundingBox();
	const picture = await page.locator(".main-canvas").boundingBox();
	await drag(page, [[handle.x + 13 - picture.x, handle.y + 13 - picture.y], [x, y]], options);
}
/** The box of what is red on the picture, how many of its pixels, and how many are neither red nor white. */
const picture = (page) => page.evaluate(() => {
	const { width, height } = main_canvas;
	const { data } = main_ctx.getImageData(0, 0, width, height);
	let [x1, y1, x2, y2, red, other] = [Infinity, Infinity, -1, -1, 0, 0];
	for (let i = 0; i < data.length; i += 4) {
		const [r, g] = [data[i], data[i + 1]];
		if (r > 245 && g < 10) {
			const [x, y] = [i / 4 % width, Math.floor(i / 4 / width)];
			[x1, y1, x2, y2] = [Math.min(x1, x), Math.min(y1, y), Math.max(x2, x), Math.max(y2, y)];
			red++;
		} else if (g < 245) {
			other++;
		}
	}
	return { box: [x1, y1, x2, y2], red, other };
});
/** A red bar of 100 x 20 at 150, 140, and a selection of 140 x 60 around it. Its middle: 200, 150. */
test.beforeEach(async ({ page }) => {
	await openJust(page);
	await page.evaluate(async () => {
		const { set_magnification, undoable, get_tool_by_id, select_tool } = await import("/src/functions.js");
		set_magnification(1);
		undoable({ name: "Test" }, () => {
			main_ctx.fillStyle = "#ff0000";
			main_ctx.fillRect(150, 140, 100, 20);
		});
		select_tool(get_tool_by_id("TOOL_SELECT"));
	});
	await drag(page, [[130, 120], [269, 179]]);
	await expect(page.locator(".selection .turning-handle:visible")).toHaveCount(1);
});
const put_down = async (page) => {
	await drag(page, [[20, 20]]);
	await expect(page.locator(".selection")).toHaveCount(0);
};

test("a quarter turn: the same pixels, the other way; what is around it stays", async ({ page }) => {
	await page.keyboard.down("Shift");
	await turn_to(page, [300, 150]);
	await page.keyboard.up("Shift");
	expect(await page.evaluate(() => [selection.x, selection.y, selection.width, selection.height])).toEqual([170, 80, 60, 140]);
	await put_down(page);
	expect(await picture(page)).toEqual({ box: [190, 100, 209, 199], red: 2000, other: 0 });
	// (Undo passes over the steps of a selection, as it does when one was moved.)
	await expect.poll(async () => {
		await page.keyboard.press("Control+z");
		return (await picture(page)).box;
	}).toEqual([150, 140, 249, 159]);
	expect((await picture(page)).red).toBe(2000);
});

test("any angle: the frame turns with it and is gone meanwhile, no half covered pixels, no loss when it turns again", async ({ page }) => {
	await turn_to(page, [270, 80], { release: false });
	await expect(page.locator(".turned-frame")).toBeHidden();
	await page.mouse.up();
	await expect(page.locator(".turned-frame")).toHaveCSS("rotate", /^45deg|^4[45]\./);
	await expect(page.locator(".selection .turning-handle:visible")).toHaveCount(1);
	const frame = await page.evaluate(() => { const { offsetWidth, offsetHeight } = document.querySelector(".turned-frame"); return [offsetWidth, offsetHeight]; });
	expect(Math.abs(frame[0] - 140)).toBeLessThanOrEqual(1);
	expect(Math.abs(frame[1] - 60)).toBeLessThanOrEqual(1);
	// Around, in many pieces, and back to where it was: nothing is lost.
	for (const place of [[300, 170], [250, 260], [120, 230], [90, 90]]) {
		await turn_to(page, place);
	}
	await page.keyboard.down("Shift");
	await turn_to(page, [200, 40]);
	await page.keyboard.up("Shift");
	expect(await page.evaluate(() => undos.length)).toBe(3); // (the picture, the selection, all the turning)
	await put_down(page);
	expect(await picture(page)).toEqual({ box: [150, 140, 249, 159], red: 2000, other: 0 });
});

test("turned by 30 degrees: about as many pixels, only whole ones; the autosave has it; moved and copied as any selection", async ({ page }) => {
	await page.keyboard.down("Shift");
	await turn_to(page, [250, 63]);
	await page.keyboard.up("Shift");
	const before = await page.evaluate(() => [selection.x, selection.y]);
	await drag(page, [[200, 150], [260, 200]]);
	expect(await page.evaluate(() => [selection.x, selection.y])).toEqual([before[0] + 60, before[1] + 50]);
	await put_down(page);
	const { box, red, other } = await picture(page);
	expect(other).toBe(0);
	expect(Math.abs(red - 2000)).toBeLessThan(60);
	expect(Math.abs((box[0] + box[2]) / 2 - 260)).toBeLessThanOrEqual(1.5);
	expect(Math.abs((box[1] + box[3]) / 2 - 200)).toBeLessThanOrEqual(1.5);
	await waitForAutosave(page);
});

test("the handles of the turned frame resize it in its own direction", async ({ page }) => {
	await page.keyboard.down("Shift");
	await turn_to(page, [300, 150]); // a quarter to the right: its right side is at the bottom
	await page.keyboard.up("Shift");
	await drag(page, [[200, 220], [200, 290]]);
	const [x, y, width, height] = await page.evaluate(() => [selection.x, selection.y, selection.width, selection.height]);
	expect([x, y, width]).toEqual([170, 80, 60]);
	expect(Math.abs(height - 210)).toBeLessThanOrEqual(1);
	await put_down(page);
	const { box, other } = await picture(page);
	expect(other).toBe(0);
	expect([box[0], box[2]]).toEqual([190, 209]);
	expect(Math.abs(box[3] - box[1] + 1 - 150)).toBeLessThanOrEqual(2);
});

test("Flip takes what is seen as the new selection; Undo and a Windows 98 theme leave no handle behind", async ({ page }) => {
	await turn_to(page, [270, 80]);
	await page.evaluate(async () => { (await import("/src/image-manipulation.js")).flip_horizontal(); });
	await expect(page.locator(".turned-frame")).toHaveCount(0);
	await expect(page.locator(".selection .turning-handle:visible")).toHaveCount(1);
	await turn_to(page, [270, 80]);
	await page.keyboard.press("Control+z");
	await expect(page.locator(".turned-frame, .selection")).toHaveCount(0);
	await drag(page, [[130, 120], [269, 179]]);
	await turn_to(page, [270, 80]);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await expect(page.locator(".turning-handle, .turned-frame")).toHaveCount(0);
	await selectTool(page, "Select");
	await drag(page, [[20, 20], [60, 60]]);
	await expect(page.locator(".selection")).toHaveCount(1);
	await expect(page.locator(".turning-handle")).toHaveCount(0);
});
