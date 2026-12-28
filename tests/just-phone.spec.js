// Just on a phone (D-090) and fingers on the picture (D-093).
/* global current_history_node, magnification, main_canvas, main_ctx, pointer_active, pointers, redos, root_history_node, saved:writable, selected_colors, selected_tool, selection, shift_lock, textbox, undos */
import { test, expect } from "./fixtures.js";

test.use({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });

const open = async (page, init) => {
	await page.addInitScript(() => { localStorage["canvas noise notice off"] = "1"; });
	if (init) {
		await page.addInitScript(init);
	}
	await page.goto("/");
	await expect(page.locator("html.just-phone .just-phone-options")).toBeVisible();
	await page.evaluate(() => import("/src/just/just-touch.js")); // (it comes a moment after the interface)
};
/** @param {"Tools" | "Shapes" | "Image" | "Colors"} group @param {string} name */
const pick = async (page, group, name) => {
	await page.locator(`.just-group-${group.toLowerCase()} .just-group-collapsed`).tap();
	await page.locator(`.just-group-flyout [aria-label="${name}"]`).tap();
	await expect(page.locator(".just-group-flyout:not([hidden])")).toHaveCount(0); // (a sheet closes after a choice)
};
/** Fingers: `down`, `move` and `up` tell where all of them are, in shares of the picture. */
const make_fingers = async (page) => {
	const cdp = await page.context().newCDPSession(page);
	const send = async (type, points) => {
		const box = await page.locator(".main-canvas").boundingBox();
		await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y, id]) => ({ x: box.x + box.width * x, y: box.y + box.height * y, id })) });
	};
	return {
		down: (...points) => send("touchStart", points),
		move: (...points) => send("touchMove", points), // (one that is missing is lifted)
		up: () => send("touchEnd", []),
		cancel: () => send("touchCancel", []),
		/** One finger from one place to another. */
		async drag(from, to, steps = 5) {
			await send("touchStart", [[...from, 0]]);
			for (let i = 1; i <= steps; i++) {
				await send("touchMove", [[from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps, 0]]);
			}
			await send("touchEnd", []);
		},
		/** Two fingers go apart around a place. */
		async pinch([x, y], from = 0.1, to = 0.3) {
			await send("touchStart", [[x - from, y, 0]]);
			await send("touchStart", [[x - from, y, 0], [x + from, y, 1]]);
			const box = await page.locator(".main-canvas").boundingBox();
			for (let i = 1; i <= 6; i++) {
				const apart = from + (to - from) * i / 6;
				await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [[x - apart, 0], [x + apart, 1]].map(([px, id]) => ({ x: box.x + box.width * px, y: box.y + box.height * y, id })) });
				await page.waitForTimeout(20);
			}
			await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
			await page.waitForTimeout(50);
		},
	};
};
const ink = (page) => page.evaluate(() => {
	const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
	let count = 0;
	for (let i = 0; i < data.length; i += 4) { count += Number(data[i] < 128); }
	return count;
});
const steps = (page) => page.evaluate(() => undos.length);

test("the layout: everything on the screen, 44 px high, and the picture never moves", async ({ page }) => {
	await open(page);
	expect(await page.evaluate(() => document.documentElement.dataset.uiFamily)).toBe("just");
	const place = async () => {
		const { x, y, width, height } = await page.locator(".main-canvas").boundingBox();
		return [x, y, width, height].map(Math.round);
	};
	const before = await place();
	expect(before[2]).toBe(320); // (as wide as the screen, without the margin)
	expect(before[0]).toBe(20);
	expect(await page.evaluate(() => { const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.querySelector(".canvas-area"); return [scrollWidth - clientWidth, scrollHeight - clientHeight]; })).toEqual([0, 0]);
	expect(before[3]).toBeGreaterThan(400);
	for (const [group, name] of [["Tools", "Fill"], ["Tools", "Text"], ["Tools", "Magnifier"], ["Tools", "Eraser"], ["Shapes", "Heart"], ["Shapes", "Line"], ["Tools", "Color picker"]]) {
		await pick(page, group, name);
		expect(await place(), name).toEqual(before);
		const small = await page.locator(".just-menu-row button, .just-menu-row .menu-button, .just-phone-options button, .just-toolbar button").evaluateAll((all) => all
			.filter((b) => b.getClientRects().length)
			.map((b) => { const { left, right, height } = b.getBoundingClientRect(); return { name: b.ariaLabel ?? b.textContent, left, right, height }; })
			.filter(({ left, right, height }) => height < 38 || left < 0 || (right > innerWidth && !document.querySelector(".just-text-bar:not([hidden])"))));
		expect(small, name).toEqual([]);
	}
	// The groups show what is in use.
	await expect(page.locator(".just-group-tools .just-group-collapsed")).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".just-group-tools .just-group-collapsed use").first()).toHaveAttribute("href", /#pick-color$/);
	await expect(page.locator(".just-group-shapes .just-group-collapsed")).toHaveAttribute("aria-pressed", "false");
});

test("the row of options belongs to the tool", async ({ page }) => {
	await open(page);
	const row = page.locator(".just-phone-options");
	/** (All of the row is used.) */
	const right_of = async (locator) => { const { x, width } = await locator.boundingBox(); return x + width; };
	await expect(row.getByLabel("Size", { exact: true })).toBeVisible();
	expect(await right_of(row.getByLabel("Opacity", { exact: true }))).toBeGreaterThan(335);
	await page.locator(".just-group-selection .just-split-main").tap();
	await expect(row.getByLabel("Crop")).toBeDisabled();
	expect(await right_of(row.getByLabel("Select all"))).toBeGreaterThan(335);
	await row.getByLabel("Select all").tap();
	await expect(row.getByLabel("Crop")).toBeEnabled();
	await row.getByLabel("Delete").tap();
	await expect(row.getByLabel("Crop")).toBeDisabled();
	await pick(page, "Shapes", "Oval");
	await row.getByLabel("Outline").tap();
	await page.locator(".just-flyout:not([hidden]) .just-flyout-item", { hasText: "Crayon" }).tap();
	await expect(page.locator(".just-flyout:not([hidden])")).toHaveCount(0);
	await pick(page, "Tools", "Magnifier");
	await expect(row.getByLabel("Fit to window")).toBeVisible();
	await pick(page, "Tools", "Text");
	await expect(row.getByLabel("Font", { exact: true })).toBeVisible();
});

test("a second tap on Brushes opens the list; a tap beside a sheet only closes it", async ({ page }) => {
	await open(page);
	await page.locator(".just-group-brushes").tap();
	expect(await page.evaluate(() => selected_tool.id)).toBe("TOOL_BRUSH");
	await expect(page.locator(".just-flyout:not([hidden])")).toHaveCount(0);
	await page.locator(".just-group-brushes").tap();
	const sheet = page.locator(".just-flyout:not([hidden])");
	await expect(sheet).toContainText("Watercolor brush");
	const bar = await page.locator(".just-toolbar").boundingBox();
	await expect.poll(async () => { // (it slides in)
		const { y, height } = await sheet.boundingBox();
		return Math.round(y + height);
	}).toBe(Math.round(bar.y));
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.touchscreen.tap(x + 40, y + 20);
	await expect(sheet).toHaveCount(0);
	expect(await steps(page)).toBe(0);
	await page.touchscreen.tap(x + 40, y + 20);
	await expect.poll(() => steps(page)).toBe(1);
});

test("a tap on a row with a submenu opens it and chooses nothing in it", async ({ page }) => {
	await open(page);
	const [download] = [page.waitForEvent("download", { timeout: 1500 }).then(() => "saved", () => "nothing")];
	await page.locator(".just-menu-row .menu-button").first().tap();
	await page.locator(".menu-popup:visible .menu-item[aria-label=\"Save as\"]").tap();
	await expect(page.locator(".menu-popup:visible .menu-item", { hasText: "BMP picture" })).toBeVisible();
	await page.waitForTimeout(700); // (and it stays)
	await expect(page.locator(".menu-popup:visible .menu-item", { hasText: "BMP picture" })).toBeVisible();
	await expect(page.locator(".window:visible")).toHaveCount(0);
	expect(await download).toBe("nothing");
	// A tap on the picture closes the menu and draws nothing.
	const { x, y, width, height } = await page.locator(".main-canvas").boundingBox();
	await page.touchscreen.tap(x + width - 10, y + height - 10);
	await expect(page.locator(".menu-popup:visible")).toHaveCount(0);
	expect(await steps(page)).toBe(0);
});

test("one finger draws all of its way, also the first few pixels", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await fingers.drag([0.2, 0.2], [0.6, 0.2]);
	expect(await steps(page)).toBe(1);
	const size = await page.evaluate(() => main_canvas.width);
	expect(await ink(page)).toBeGreaterThan(size * 0.38);
	// The tap after a quick stroke counts.
	await pick(page, "Tools", "Pencil");
	// Shorter than the waiting distance: a line, not a dot.
	const before = await ink(page);
	await fingers.drag([0.5, 0.5], [0.52, 0.5]);
	expect(await steps(page)).toBe(2);
	expect(await ink(page) - before).toBeGreaterThan(size * 0.015);
});

test("two fingers zoom around the place between them and change nothing", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await fingers.drag([0.2, 0.9], [0.4, 0.9]);
	await page.evaluate(() => { saved = true; });
	for (const tool of ["Pencil", "Fill", "Text", "Magnifier"]) {
		await pick(page, "Tools", tool);
		const before = await page.evaluate(() => magnification);
		const box = await page.locator(".main-canvas").boundingBox();
		const middle = [box.x + box.width / 2, box.y + box.height / 2];
		await fingers.pinch([0.5, 0.5]);
		const [after, pixel] = await page.evaluate(([x, y]) => {
			const { left, top, width, height } = main_canvas.getBoundingClientRect();
			return [magnification, [(x - left) / width, (y - top) / height]];
		}, middle);
		expect(after / before, tool).toBeGreaterThan(2.7);
		expect(after / before, tool).toBeLessThan(3.3);
		expect(Math.abs(pixel[0] - 0.5), tool).toBeLessThan(0.02);
		expect(Math.abs(pixel[1] - 0.5), tool).toBeLessThan(0.02);
		expect(await page.evaluate(() => [undos.length, redos.length, saved, Boolean(textbox), pointers.length]), tool).toEqual([1, 0, true, false, 0]);
		await page.evaluate(async () => { (await import("/src/just/just-zoom.js")).reset_zoom(); });
	}
});

test("a second finger that comes late: what is drawn stays, and Undo takes it back (D-093 Am. 1)", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	/** One finger draws for a while, then a second one comes and both move. */
	const draw_and_pinch = async () => {
		await fingers.down([0.2, 0.2, 0]);
		await fingers.move([0.4, 0.3, 0]);
		await fingers.move([0.5, 0.4, 0]);
		await page.waitForTimeout(300);
		expect(await page.evaluate(() => pointer_active)).toBe(true);
		await fingers.down([0.5, 0.4, 0], [0.8, 0.8, 1]);
		const drawn = await ink(page);
		await fingers.move([0.45, 0.35, 0], [0.85, 0.85, 1]);
		await fingers.move([0.4, 0.3, 0], [0.9, 0.9, 1]);
		await fingers.move([0.4, 0.3, 0]); // (the one that stays draws nothing)
		await fingers.move([0.2, 0.7, 0]);
		await fingers.up();
		return drawn;
	};
	const before = await page.evaluate(() => magnification);
	const drawn = await draw_and_pinch();
	expect(drawn).toBeGreaterThan(await page.evaluate(() => main_canvas.width * 0.25));
	expect(await ink(page)).toBe(drawn);
	expect(await steps(page)).toBe(1);
	expect(await page.evaluate(() => magnification)).toBeGreaterThan(before * 1.1);
	expect(await page.evaluate(() => [pointer_active, pointers.length])).toEqual([false, 0]);
	await page.evaluate(async () => { (await import("/src/functions.js")).undo(); (await import("/src/just/just-zoom.js")).reset_zoom(); });
	expect(await ink(page)).toBe(0);
	// A shape stays too, open to changes; a polygon goes on.
	await pick(page, "Shapes", "Rectangle");
	await draw_and_pinch();
	expect(await steps(page)).toBe(1);
	await expect(page.locator(".open-shape")).toHaveCount(1);
	await page.evaluate(async () => { (await import("/src/functions.js")).undo(); (await import("/src/just/just-zoom.js")).reset_zoom(); });
	await pick(page, "Shapes", "Polygon");
	await draw_and_pinch();
	expect(await page.evaluate(() => [selected_tool.points.length, undos.length])).toEqual([2, 0]);
});

/**
 * Sends touches and pens: [type, pointer id, x, y (shares of the picture), "pen"?], or [ms] to wait.
 * The events tell times of their own: on a busy computer a quick pinch would be a slow one.
 */
const send_all = (page, events) => page.evaluate(async (events) => {
	let time = performance.now();
	for (const [type, pointerId, x, y, pointerType = "touch"] of events) {
		if (typeof type === "number") {
			time += type;
			await new Promise((done) => { setTimeout(done, type); });
			continue;
		}
		const { left, top, width, height } = main_canvas.getBoundingClientRect();
		const [clientX, clientY] = [left + width * x, top + height * y];
		const is_beside = x < 0 || x > 1 || y < 0 || y > 1;
		const event = new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: pointerId !== 6, pointerType, pointerId, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX, clientY });
		Object.defineProperty(event, "timeStamp", { value: time });
		(is_beside ? document.querySelector(".canvas-area") : main_canvas).dispatchEvent(event);
	}
}, events);

test("a second finger soon after the first: it was the start of a pinch, and leaves nothing", async ({ page }) => {
	await open(page);
	const second = [["pointerdown", 6, 0.8, 0.5], ["pointerup", 6, 0.8, 0.5], ["pointerup", 5, 0.2, 0.5]];
	await send_all(page, [["pointerdown", 5, 0.2, 0.5], ["pointermove", 5, 0.25, 0.5], [130], ["pointermove", 5, 0.3, 0.5], ...second]);
	expect(await page.evaluate(() => [undos.length, redos.length, pointer_active])).toEqual([0, 0, false]);
	// One that lies still may take longer: a dot would be left.
	await send_all(page, [["pointerdown", 5, 0.2, 0.5], [350], ...second]);
	expect(await page.evaluate(() => [undos.length, redos.length, pointer_active])).toEqual([0, 0, false]);
	expect(await ink(page)).toBe(0);
	await make_fingers(page).then((fingers) => fingers.drag([0.2, 0.2], [0.6, 0.2])); // and the next finger draws
	expect(await steps(page)).toBe(1);
});

test("a pinch leaves an unfinished polygon its points, also one that begins beside the picture or after its last tap", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await pick(page, "Shapes", "Polygon");
	await fingers.drag([0.2, 0.2], [0.7, 0.2]);
	await page.waitForTimeout(450); // (not a double tap)
	await fingers.drag([0.7, 0.6], [0.7, 0.7]);
	const points = () => page.evaluate(() => selected_tool.points.length);
	expect(await points()).toBe(3);
	// The first finger lies on the gray beside it.
	await send_all(page, [["pointerdown", 5, 0.5, -0.1], [150], ["pointerdown", 6, 0.5, 0.5], ["pointerup", 6, 0.5, 0.5], ["pointerup", 5, 0.5, -0.1]]);
	expect(await points()).toBe(3);
	// On the picture, too early for a point of its own: that one goes, no other.
	await send_all(page, [["pointerdown", 5, 0.3, 0.7], [150], ["pointerdown", 6, 0.5, 0.5], ["pointerup", 6, 0.5, 0.5], ["pointerup", 5, 0.3, 0.7]]);
	expect(await points()).toBe(3);
	// The second tap of a double tap finishes it, and stays down: a finger more does not take all of it away.
	await page.waitForTimeout(450);
	await send_all(page, [["pointerdown", 5, 0.3, 0.7], ["pointerup", 5, 0.3, 0.7], [10], ["pointerdown", 5, 0.3, 0.7], [150], ["pointerdown", 6, 0.6, 0.5], ["pointerup", 6, 0.6, 0.5], ["pointerup", 5, 0.3, 0.7]]);
	expect(await steps(page)).toBe(1);
	expect(await ink(page)).toBeGreaterThan(100);
});

test("a pinch with the Color picker picks nothing, and it stays; with Fill a saved picture stays saved", async ({ page }) => {
	await open(page);
	for (const wait of [150, 600]) {
		await pick(page, "Tools", "Color picker");
		const before = await page.evaluate(() => [selected_tool.id, JSON.stringify(selected_colors)]);
		await send_all(page, [["pointerdown", 5, 0.3, 0.7], [wait], ["pointerdown", 6, 0.6, 0.5], ["pointerup", 6, 0.6, 0.5], ["pointerup", 5, 0.3, 0.7]]);
		expect(await page.evaluate(() => [selected_tool.id, JSON.stringify(selected_colors)]), `${wait} ms`).toEqual(before);
	}
	await page.touchscreen.tap(180, 300); // (a tap does pick)
	await expect.poll(() => page.evaluate(() => selected_tool.name)).toBe("Pencil");
	await pick(page, "Tools", "Fill");
	await page.evaluate(() => { saved = true; });
	await send_all(page, [["pointerdown", 5, 0.3, 0.7], [150], ["pointerdown", 6, 0.6, 0.5], ["pointerup", 6, 0.6, 0.5], ["pointerup", 5, 0.3, 0.7]]);
	expect(await page.evaluate(() => [saved, undos.length, redos.length])).toEqual([true, 0, 0]);
});

test("a pen that comes during a pinch ends it: the next one begins where the view is by then", async ({ page }) => {
	await open(page);
	await send_all(page, [["pointerdown", 5, 0.4, 0.5], ["pointerdown", 6, 0.6, 0.5], ["pointermove", 6, 0.9, 0.5], [60], ["pointerdown", 7, 0.5, 0.5, "pen"], ["pointerup", 7, 0.5, 0.5, "pen"], ["pointerup", 6, 0.9, 0.5], ["pointerup", 5, 0.4, 0.5]]);
	expect(await page.evaluate(() => magnification)).toBeGreaterThan(1.2);
	await page.evaluate(async () => { (await import("/src/just/just-zoom.js")).reset_zoom(); });
	const before = await page.evaluate(() => magnification);
	await send_all(page, [["pointerdown", 5, 0.4, 0.5], ["pointerdown", 6, 0.6, 0.5], [30], ["pointerup", 6, 0.6, 0.5], ["pointerup", 5, 0.4, 0.5]]);
	expect(await page.evaluate(() => magnification)).toBeCloseTo(before, 5);
});

test("a gesture that begins with one finger leaves a saved picture saved", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await fingers.drag([0.2, 0.9], [0.4, 0.9]);
	await page.evaluate(() => { saved = true; });
	await pick(page, "Tools", "Text");
	await fingers.down([0.3, 0.3, 0]);
	await page.waitForTimeout(160); // (the engine has it by now)
	await fingers.down([0.3, 0.3, 0], [0.6, 0.6, 1]);
	await fingers.move([0.25, 0.25, 0], [0.7, 0.7, 1]);
	await fingers.up();
	expect(await page.evaluate(() => [saved, undos.length, Boolean(textbox)])).toEqual([true, 1, false]);
});

test("two fingers on a selection move the view, not the selection", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await page.locator(".just-group-selection .just-split-main").tap();
	await page.locator('.just-phone-actions [aria-label="Select all"]').tap();
	await fingers.pinch([0.5, 0.5], 0.1, 0.25);
	expect(await page.evaluate(() => [selection.x, selection.y])).toEqual([0, 0]);
	expect(await page.evaluate(() => magnification)).toBeGreaterThan(1);
	// Late: the drag ends where it was, and does not jump.
	await page.evaluate(async () => { (await import("/src/just/just-zoom.js")).reset_zoom(); });
	await fingers.down([0.3, 0.3, 0]);
	await fingers.move([0.35, 0.3, 0]);
	await fingers.move([0.4, 0.3, 0]);
	await fingers.down([0.4, 0.3, 0], [0.8, 0.9, 1]);
	const at = await page.evaluate(() => [selection.x, selection.y]);
	await fingers.move([0.42, 0.32, 0], [0.7, 0.95, 1]);
	await fingers.up();
	expect(await page.evaluate(() => [selection.x, selection.y])).toEqual(at);
});

test("the system takes a touch away: a short stroke goes, a longer one stays", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	// (In one go: a busy computer would make the short one long.)
	await page.evaluate(() => {
		const { left, top, width, height } = main_canvas.getBoundingClientRect();
		for (const [type, x] of /** @type {const} */ ([["pointerdown", 0.02], ["pointermove", 0.1], ["pointermove", 0.2], ["pointercancel", 0.2]])) {
			main_canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: "touch", pointerId: 9, button: type === "pointermove" ? -1 : 0, buttons: 1, clientX: left + width * x, clientY: top + height / 2 }));
		}
	});
	expect(await page.evaluate(() => [undos.length, redos.length, pointer_active])).toEqual([0, 0, false]);
	expect(await ink(page)).toBe(0);
	await fingers.down([0.2, 0.5, 0]);
	await fingers.move([0.4, 0.5, 0]);
	await page.waitForTimeout(600);
	await fingers.cancel();
	expect(await steps(page)).toBe(1);
	expect(await ink(page)).toBeGreaterThan(0);
});

test("a pen draws, and the palm beside it does nothing", async ({ page }) => {
	await open(page);
	const events = await page.evaluate(async () => {
		const canvas = main_canvas;
		const { left, top, width, height } = canvas.getBoundingClientRect();
		const send = (type, pointerType, pointerId, x, y, target = canvas) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: pointerId !== 6, pointerType, pointerId, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX: left + width * x, clientY: top + height * y }));
		send("pointerdown", "touch", 5, 0.9, 0.9); // the palm comes first
		send("pointerdown", "pen", 7, 0.2, 0.2);
		send("pointermove", "pen", 7, 0.3, 0.2);
		send("pointerdown", "touch", 6, 0.8, 0.8);
		send("pointermove", "touch", 6, 0.7, 0.9);
		send("pointermove", "pen", 7, 0.4, 0.2);
		send("pointerup", "touch", 6, 0.7, 0.9);
		// On the toolbar too.
		const toolbar = document.querySelector(".just-toolbar");
		send("pointerdown", "touch", 6, 0.8, 1.2, toolbar);
		send("pointermove", "touch", 6, 0.7, 1.2, toolbar);
		send("pointerup", "touch", 6, 0.7, 1.2, toolbar);
		send("pointermove", "pen", 7, 0.6, 0.2);
		send("pointerup", "pen", 7, 0.6, 0.2);
		send("pointerup", "touch", 5, 0.9, 0.9);
		await new Promise((done) => { setTimeout(done, 200); });
		const { data } = main_ctx.getImageData(0, Math.round(main_canvas.height / 2), main_canvas.width, Math.round(main_canvas.height / 2));
		return [undos.length, data.some((value) => value < 128)];
	});
	expect(events).toEqual([1, false]);
	expect(await ink(page)).toBeGreaterThan(await page.evaluate(() => main_canvas.width * 0.38));
});

test("Text: a tap opens a box, a tap beside it puts the text down and no more", async ({ page }) => {
	await open(page);
	await pick(page, "Tools", "Text");
	const { x, y, width, height } = await page.locator(".main-canvas").boundingBox();
	await page.touchscreen.tap(x + width * 0.9, y + height * 0.3);
	await expect(page.locator("div.textbox-editor")).toBeFocused();
	const box = await page.evaluate(() => ({ left: textbox.x, right: textbox.x + textbox.width, width: main_canvas.width }));
	expect(box.left).toBeGreaterThanOrEqual(0);
	expect(box.right).toBeLessThanOrEqual(box.width);
	await page.keyboard.type("Hi");
	// The keyboard takes half of the screen: the text stays in sight.
	await page.setViewportSize({ width: 360, height: 340 });
	await page.waitForTimeout(300);
	const [text, area] = [await page.locator(".textbox").boundingBox(), await page.locator(".canvas-area").boundingBox()];
	expect(text.y).toBeGreaterThanOrEqual(area.y - 1);
	expect(text.y + text.height).toBeLessThanOrEqual(area.y + area.height + 1);
	await page.setViewportSize({ width: 360, height: 640 });
	await page.waitForTimeout(300);
	await page.touchscreen.tap(x + width * 0.3, y + height * 0.8);
	await expect.poll(() => page.evaluate(() => Boolean(textbox))).toBe(false);
	await page.waitForTimeout(200); // (and no other one opens)
	expect(await page.evaluate(() => Boolean(textbox))).toBe(false);
	expect(await ink(page)).toBeGreaterThan(20);
});

/**
 * An open text box in the middle of the picture, 120 px wide and 80 high on the screen, with a word in it. Fingers
 * here are in CSS px, for the browser itself to find what they press.
 */
const open_text_box = async (page) => {
	await open(page);
	await pick(page, "Tools", "Text");
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	const cdp = await page.context().newCDPSession(page);
	const send = (type, ...points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
	const drag = async (from, to, hold = 0) => {
		await send("touchStart", from);
		await page.waitForTimeout(hold);
		for (let i = 1; i <= 5; i++) {
			await send("touchMove", [from[0] + (to[0] - from[0]) * i / 5, from[1] + (to[1] - from[1]) * i / 5]);
		}
		await send("touchEnd");
		await page.waitForTimeout(50);
	};
	await drag([x + 90, y + 150], [x + 210, y + 230]);
	await expect(page.locator("div.textbox-editor")).toBeFocused();
	await page.keyboard.type("Hello");
	const box = async () => {
		const { x: left, y: top, width, height } = await page.locator(".textbox").boundingBox();
		return { left, top, width, height, right: left + width, bottom: top + height };
	};
	return { send, drag, box };
};

test("a finger takes hold of a text box beside its frame, on it and in the text; a tap sets the caret", async ({ page }) => {
	const { send, drag, box } = await open_text_box(page);
	/** Where it is moved to, and that it is only moved. */
	const moves = async (name, from, hold) => {
		const before = await box();
		await drag(from(before), from(before).map((at) => at + 30), hold);
		const after = await box();
		expect(Math.abs(after.left - before.left - 30), name).toBeLessThan(3);
		expect(Math.abs(after.top - before.top - 30), name).toBeLessThan(3);
		expect([after.width, after.height], name).toEqual([before.width, before.height]);
		await drag([after.right - 40, after.bottom - 30], [after.right - 70, after.bottom - 60]); // and back
	};
	// (What the browser may do with a touch itself: in the text a long press opens its own menu.)
	await page.evaluate(() => {
		window.addEventListener("touchstart", (event) => { document.documentElement.dataset.touch = event.defaultPrevented ? "ours" : "the browser's"; });
	});
	const touch = page.locator("html");
	// WHY: the browser gives what is up to 10 px beside a text field (16 for a big thumb) to the field.
	await moves("beside the frame", ({ left, top }) => [left + 34, top - 6]);
	await drag([(await box()).left + 34, (await box()).top - 6], [(await box()).left + 34, (await box()).top - 6], 600);
	await expect(touch).toHaveAttribute("data-touch", "ours");
	await moves("in the text", ({ left, top }) => [left + 30, top + 30]);
	await expect(touch).toHaveAttribute("data-touch", "the browser's");
	await moves("in the text, after a while", ({ left, top }) => [left + 30, top + 30], 250);
	/** The corner at the right and bottom, and a handle at the side. */
	const resizes = async (name, from, [dx, dy]) => {
		const before = await box();
		const start = from(before);
		await drag(start, [start[0] + dx, start[1] + dy]);
		const after = await box();
		expect([Math.round(after.left), Math.round(after.top)], name).toEqual([Math.round(before.left), Math.round(before.top)]);
		expect(Math.sign(Math.round((after.width - before.width) / 10)), name).toBe(Math.sign(dx));
		expect(Math.sign(Math.round((after.height - before.height) / 10)), name).toBe(Math.sign(dy));
	};
	await resizes("beside the corner", ({ right, bottom }) => [right + 5, bottom + 5], [30, 30]);
	await resizes("inside the corner", ({ right, bottom }) => [right - 4, bottom - 4], [-30, -30]);
	await resizes("beside the side", ({ right, top, height }) => [right + 6, top + height / 2], [30, 0]);
	expect(await page.evaluate(() => [document.activeElement.textContent, getSelection().isCollapsed, undos.length])).toEqual(["Hello", true, 0]);
	// A tap, also over a handle that reaches into the box.
	const { left, top } = await box();
	for (const at of [[left + 3, top + 5], [left + 22, top + 14]]) {
		await page.keyboard.press("End");
		await send("touchStart", at);
		await send("touchEnd");
		await expect.poll(() => page.evaluate(() => getSelection().anchorOffset), String(at)).toBeLessThan(5);
	}
	expect(await page.evaluate(() => textbox.$editor[0] === document.activeElement)).toBe(true);
	// The tap after a quick drag in the text counts.
	await drag([left + 30, top + 30], [left + 60, top + 60]);
	const bold = page.locator('.just-text-bar [aria-label="Bold"]');
	await bold.tap();
	await expect(bold).toHaveAttribute("aria-pressed", "true");
});

test("a finger that holds a word goes on selecting; a second finger moves the view, not the text box", async ({ page }) => {
	const { send, drag, box } = await open_text_box(page);
	const before = await box();
	const middle = [before.left + 30, before.top + 14];
	// (Android selects the word itself.)
	await send("touchStart", middle);
	await page.evaluate(() => getSelection().selectAllChildren(textbox.$editor[0]));
	await page.waitForTimeout(450);
	await send("touchMove", [middle[0] + 40, middle[1] + 40]);
	await send("touchEnd");
	expect(await box()).toEqual(before);
	expect(await page.evaluate(() => String(getSelection()))).toBe("Hello");
	// What was selected before does not keep the box in its place, however long the finger lies there.
	await drag(middle, [middle[0] + 20, middle[1] + 20], 450);
	expect((await box()).left).toBeGreaterThan(before.left + 15);

	const state = () => page.evaluate(() => [textbox?.x, textbox?.y, textbox?.$editor[0].textContent, undos.length]);
	const [was, zoom] = [await state(), await page.evaluate(() => magnification)];
	const { left, top } = await box();
	const [a, b] = [[left + 30, top + 40], [left + 110, top + 40]];
	await send("touchStart", a);
	await page.waitForTimeout(200);
	await send("touchStart", a, b);
	for (let i = 1; i <= 5; i++) {
		await send("touchMove", [a[0] - i * 8, a[1]], [b[0] + i * 8, b[1]]);
		await page.waitForTimeout(20);
	}
	await send("touchEnd");
	await expect.poll(() => page.evaluate(() => magnification)).toBeGreaterThan(zoom * 1.3);
	expect(await state()).toEqual(was);
	// One that comes while the box is dragged: the box stays where it is by then.
	await page.evaluate(async () => { (await import("/src/just/just-zoom.js")).reset_zoom(); });
	const now = await box();
	const from = [now.left + 30, now.top + 40];
	await send("touchStart", from);
	await send("touchMove", [from[0] + 25, from[1]]);
	const moved = await state();
	await send("touchStart", [from[0] + 25, from[1]], [from[0] + 100, from[1]]);
	await send("touchMove", [from[0] + 10, from[1]], [from[0] + 120, from[1]]);
	await send("touchEnd");
	expect(moved[0]).toBeGreaterThan(was[0]);
	expect(await state()).toEqual(moved);
});

for (const animations of ["on", "off"]) {
	test(`nothing shows through Settings or takes its taps, animations ${animations}`, async ({ page }) => {
		await page.addInitScript((value) => { localStorage["jspaint just animations"] = value; }, animations);
		const { drag } = await open_text_box(page);
		const row = await page.locator(".just-phone-options").boundingBox();
		const settings = page.locator(".just-settings");
		/** @param {string} name of the tool in use */
		const check = async (name) => {
			await page.locator(".just-open-settings").tap();
			await expect(settings).toBeVisible();
			await page.waitForTimeout(250); // (it fades in)
			const beside = await page.evaluate(([y, height]) => {
				const wrong = [];
				for (let at = y + 4; at < innerHeight; at += 10) {
					for (let x = 10; x < innerWidth; x += 20) {
						const element = document.elementFromPoint(x, at);
						if (!element.closest(".just-settings")) { wrong.push(`${x},${at}: ${element.className}`); }
					}
				}
				const shown = [...document.querySelectorAll(".just-text-bar, .just-side, .just-toolbar, .just-status-bar, .canvas-area")]
					.filter((element) => element.checkVisibility({ visibilityProperty: true })).map((element) => element.className);
				return [wrong, shown, height];
			}, [row.y, row.height]);
			expect(beside, name).toEqual([[], [], 48]);
			await settings.locator("button").first().tap();
			await expect(settings).toBeHidden();
			await expect(page.locator(".just-toolbar")).toBeVisible();
		};
		await check("Text, with a box open");
		expect(await page.evaluate(() => textbox.$editor[0].textContent)).toBe("Hello");
		await expect(page.locator(".just-text-bar")).toBeVisible();
		await page.locator(".just-group-brushes").tap();
		await check("Brushes");
		await pick(page, "Shapes", "Rectangle");
		const { x, y } = await page.locator(".main-canvas").boundingBox();
		await drag([x + 40, y + 40], [x + 140, y + 140]);
		await check("Rectangle, with a shape open");
		await expect(page.locator(".open-shape")).toHaveCount(1);
		await expect(page.locator(".just-phone-options .just-side")).toBeVisible();
	});
}

test("Layers is on the toolbar: it opens and closes the panel, whose buttons are seen and not covered", async ({ page }) => {
	await open(page);
	const layers = page.locator('.just-toolbar [aria-label="Layers"].just-layers-button');
	const panel = page.locator(".just-layers");
	await expect(layers).toBeVisible();
	await expect(layers).toHaveAttribute("aria-pressed", "false");
	const { width, height } = await layers.boundingBox();
	expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
	await layers.tap();
	await expect(panel).toBeVisible();
	await expect(layers).toHaveAttribute("aria-pressed", "true");
	const add = panel.locator('[aria-label^="Create new layer"]');
	await add.tap();
	const tiles = panel.locator('.just-layer[role="option"]');
	await expect(tiles).toHaveCount(2);
	// The buttons that hide a layer show, where no pointer can rest on a tile; its middle chooses the layer.
	await expect(tiles.last().locator(".just-layer-eye")).toHaveCSS("opacity", "1");
	await tiles.last().tap();
	await expect(tiles.last()).toHaveAttribute("aria-selected", "true");
	await tiles.last().locator(".just-layer-eye").tap();
	const bar = page.locator(".just-layer-bar");
	await expect(bar).toBeVisible();
	await page.waitForTimeout(300); // (it settles in)
	const [bar_box, panel_box] = [await bar.boundingBox(), await panel.boundingBox()];
	expect(bar_box.x).toBeGreaterThanOrEqual(0);
	expect(bar_box.x + bar_box.width).toBeLessThanOrEqual(panel_box.x);
	await bar.locator("button").tap();
	await expect(bar).toBeHidden();
	await layers.tap();
	await expect(panel).toBeHidden();
	await expect(layers).toHaveAttribute("aria-pressed", "false");
	// In View too.
	await page.locator(".menu-button", { hasText: "View" }).tap();
	await page.locator('.menu-item[aria-label="Layers"]').tap();
	await expect(layers).toHaveAttribute("aria-pressed", "true");
});

test("Polygon: finished or thrown away with a button, or closed near its start", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	const { x, y, width, height } = await page.locator(".main-canvas").boundingBox();
	const row = page.locator(".just-phone-options");
	const start = async () => {
		await fingers.drag([0.2, 0.2], [0.7, 0.2]);
		await page.touchscreen.tap(x + width * 0.7, y + height * 0.6);
		await expect(row.getByLabel("Finish")).toBeVisible();
	};
	await pick(page, "Shapes", "Polygon");
	await start();
	await row.getByLabel("Cancel").tap();
	await expect(row.getByLabel("Finish")).toBeHidden();
	expect(await page.evaluate(() => [undos.length, selected_tool.points.length])).toEqual([0, 0]);
	await start();
	await row.getByLabel("Finish").tap();
	await expect(row.getByLabel("Finish")).toBeHidden();
	expect(await steps(page)).toBe(1);
	await page.keyboard.press("Enter").catch(() => {});
	await page.touchscreen.tap(x + 10, y + height - 10); // (puts it down)
	await start();
	await page.touchscreen.tap(x + width * 0.2 + 14, y + height * 0.2 + 10);
	await expect(row.getByLabel("Finish")).toBeHidden();
	expect(await page.evaluate(() => selected_tool.points.length)).toBe(0);
});

test("the button that stands for Shift: a line at 45 degrees", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await pick(page, "Shapes", "Line");
	await page.locator('.just-phone-options [aria-label="Straight lines, squares and circles"]').tap();
	await fingers.drag([0.2, 0.2], [0.6, 0.22]);
	const rows = await page.evaluate(() => {
		const { data } = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height);
		const rows = [];
		for (let y = 0; y < main_canvas.height; y++) {
			for (let x = 0; x < main_canvas.width; x++) {
				if (data[(y * main_canvas.width + x) * 4] < 128) { rows.push(y); break; }
			}
		}
		return rows.length;
	});
	expect(rows).toBeLessThan(8);
	// It is on for shapes alone: with Shift Fill changes the color in the whole picture.
	await pick(page, "Tools", "Fill");
	expect(await page.evaluate(() => shift_lock)).toBe(false);
	await pick(page, "Shapes", "Line");
	await expect(page.locator('.just-phone-options [aria-label="Straight lines, squares and circles"]')).toHaveAttribute("aria-pressed", "false");
});

test("pinching goes on with a finger that comes back, and nothing is drawn", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	const at = [[0.4, 0.5, 0], [0.6, 0.5, 1]];
	await fingers.down(at[0]);
	await fingers.down(...at);
	await fingers.move([0.3, 0.5, 0], [0.7, 0.5, 1]);
	await fingers.move([0.3, 0.5, 0]); // (the second one is lifted)
	await fingers.down([0.3, 0.5, 0], [0.7, 0.6, 1]);
	await fingers.move([0.3, 0.5, 0], [0.75, 0.7, 1]);
	await page.waitForTimeout(150);
	await fingers.move([0.3, 0.55, 0], [0.8, 0.8, 1]);
	await fingers.up();
	expect(await page.evaluate(() => [undos.length, redos.length, pointers.length, pointer_active])).toEqual([0, 0, 0, false]);
	expect(await ink(page)).toBe(0);
	await page.evaluate(async () => { (await import("/src/just/just-zoom.js")).reset_zoom(); });
	await fingers.drag([0.45, 0.45], [0.5, 0.45]);
	expect(await steps(page)).toBe(1);
});

test("two fingers move the picture slowly, too", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await fingers.pinch([0.5, 0.5], 0.1, 0.3);
	const left = () => page.evaluate(() => main_canvas.getBoundingClientRect().left);
	const before = await left();
	const cdp = await page.context().newCDPSession(page);
	const send = (type, shift) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x: 100 + shift, y: 300, id: 0 }, { x: 200 + shift, y: 300, id: 1 }] });
	await send("touchStart", 0);
	for (let shift = 0.25; shift <= 10; shift += 0.25) { // (each less than a pixel)
		await send("touchMove", shift);
	}
	await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await expect.poll(async () => Math.abs(await left() - before - 10)).toBeLessThan(1.6);
});

test("a polygon keeps its points when the picture is zoomed to set the next one", async ({ page }) => {
	await open(page);
	const fingers = await make_fingers(page);
	await pick(page, "Shapes", "Polygon");
	await fingers.drag([0.2, 0.2], [0.7, 0.2]);
	await fingers.drag([0.7, 0.3], [0.7, 0.6]);
	expect(await page.evaluate(() => selected_tool.points.length)).toBe(3);
	await fingers.down([0.4, 0.6, 0]); // (late: the first one has set a point already)
	await page.waitForTimeout(160);
	expect(await page.evaluate(() => selected_tool.points.length)).toBe(4);
	await fingers.down([0.4, 0.6, 0], [0.6, 0.7, 1]);
	await fingers.move([0.3, 0.5, 0], [0.7, 0.8, 1]);
	await fingers.up();
	expect(await page.evaluate(() => [selected_tool.points.length, pointer_active, undos.length])).toEqual([3, false, 0]);
	await page.locator('.just-phone-options [aria-label="Finish"]').tap();
	expect(await steps(page)).toBe(1);
});

test("in half of a screen the tools are still there; only the keyboard takes their place", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 400 });
	await open(page);
	await expect(page.locator(".just-toolbar")).toBeVisible();
	await pick(page, "Tools", "Text");
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.touchscreen.tap(x + 60, y + 60);
	await expect(page.locator("div.textbox-editor")).toBeFocused();
	await expect(page.locator(".just-toolbar")).toBeHidden();
	await expect(page.locator(".just-text-bar")).toBeVisible();
});

test("the Win98 UI has the handles it had, also for a finger", async ({ page }) => {
	await page.addInitScript(() => { localStorage["jspaint theme"] = "classic.css"; });
	await page.goto("/");
	await expect(page.locator(".tool.selected")).toBeVisible();
	const { width } = await page.locator(".canvas-area > .grab-region").nth(6).boundingBox(); // (the corner at the right and bottom)
	expect(width).toBe(32);
});

test("on its side: the toolbar at the edge, the picture keeps its height; a tablet has the layout of a computer", async ({ page }) => {
	await page.setViewportSize({ width: 780, height: 340 });
	await open(page);
	const [bar, area] = [await page.locator(".just-toolbar").boundingBox(), await page.locator(".canvas-area").boundingBox()];
	expect(bar.x + bar.width).toBe(780);
	expect(bar.height).toBe(340);
	expect(area.height).toBeGreaterThan(230);
	const opacity = await page.locator(".just-phone-options").getByLabel("Opacity", { exact: true }).boundingBox();
	expect(opacity.x + opacity.width).toBeGreaterThan(690);
	// No name is cut off, in Polish either.
	await page.evaluate(() => { localStorage["jspaint language"] = "pl"; });
	await page.reload();
	for (const size of [{ width: 780, height: 340 }, { width: 360, height: 640 }, { width: 393, height: 700 }, { width: 412, height: 700 }, { width: 420, height: 823 }]) {
		await page.setViewportSize(size);
		await expect(page.locator(".just-toolbar")).toContainText("Zaznaczenie");
		await expect(page.locator(".just-toolbar")).toContainText("Warstwy");
		// All seven groups are there, with room for a finger and, after they have glided there, side by side.
		const wrong = () => page.locator(".just-toolbar > .just-group").evaluateAll((groups) => {
			const boxes = groups.map((group) => group.getBoundingClientRect());
			return [groups.length, ...boxes.filter(({ width, height }) => width < 44 || height < 44), ...boxes.filter(({ left, right, top, bottom }) => left < 0 || top < 0 || right > innerWidth + 0.1 || bottom > innerHeight + 0.1)];
		});
		await expect.poll(wrong).toEqual([7]);
		expect(await page.locator(".just-toolbar .just-group-label").evaluateAll((all) => all.filter((label) => label.scrollWidth > label.clientWidth).map((label) => label.textContent))).toEqual([]);
	}
	await page.evaluate(() => { localStorage["jspaint language"] = "en"; });
	await page.reload();
	await page.setViewportSize({ width: 1000, height: 800 });
	await expect(page.locator("html.just-phone")).toHaveCount(0);
	await expect(page.locator(".just-top > .just-toolbar .just-group-tools .just-group-body")).toBeVisible();
	await expect(page.locator(".horizontal > .just-side")).toBeVisible();
	await expect(page.locator('.just-menu-row [data-tooltip="What\'s new"]')).toBeVisible();
	// And back, with everything in its place again.
	await page.setViewportSize({ width: 360, height: 640 });
	await expect(page.locator("html.just-phone .just-phone-options .just-side")).toBeVisible();
	await pick(page, "Tools", "Eraser");
});

test("a phone may choose the Win98 UI, and comes back", async ({ page }) => {
	await open(page);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("classic.css"); });
	await expect(page.locator(".tool.selected")).toBeVisible();
	await expect(page.locator("html.just-phone, .just-phone-options:visible, .just-toolbar:visible")).toHaveCount(0);
	await page.evaluate(async () => { (await import("/src/theme.js")).set_theme("just-dark.css"); });
	await expect(page.locator("html.just-phone .just-phone-options")).toBeVisible();
	await pick(page, "Colors", "Red");
	expect(await page.evaluate(() => root_history_node === current_history_node)).toBe(true);
});

test("a pasted screenshot, bigger than the picture, shows whole", async ({ page }) => {
	await open(page);
	await page.evaluate(async () => {
		const canvas = document.createElement("canvas");
		[canvas.width, canvas.height] = [1080, 2400];
		canvas.getContext("2d").fillRect(100, 100, 300, 300);
		const { paste } = await import("/src/functions.js");
		paste(canvas);
	});
	const yes = page.locator(".message-box button", { hasText: "Yes" });
	const box = await yes.boundingBox();
	expect(box.x).toBeGreaterThanOrEqual(0);
	await yes.tap();
	await expect.poll(() => page.evaluate(() => [main_canvas.width, main_canvas.height, selection?.width])).toEqual([1080, 2400, 1080]);
	const [picture, area] = [await page.locator(".main-canvas").boundingBox(), await page.locator(".canvas-area").boundingBox()];
	expect(picture.y).toBeGreaterThanOrEqual(area.y);
	expect(picture.y + picture.height).toBeLessThanOrEqual(area.y + area.height);
	expect(await page.evaluate(() => [selection.x, selection.y])).toEqual([0, 0]);
	await page.locator('.just-phone-actions [aria-label="Crop"]').tap();
	await expect.poll(() => page.evaluate(() => Boolean(selection))).toBe(false);
});

for (const [width, height] of [[360, 640], [780, 340]]) {
	test(`every window fits a screen of ${width}x${height}, with its buttons in sight`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await open(page, () => { localStorage["jspaint language"] = "pl"; }); // (its words are longer)
		for (const [name, show] of /** @type {const} */ ([
			["news", "show_news"], ["history", "show_document_history"], ["image properties", "image_attributes"], ["resize", "image_stretch_and_skew"],
			["flip and rotate", "image_flip_and_rotate"], ["save as", "file_save_as"],
		])) {
			await page.evaluate(async (show) => { (await import("/src/functions.js"))[show](); }, show);
			const w = page.locator(".window:visible, dialog[open]").last();
			await expect(w, name).toBeVisible();
			await page.waitForTimeout(350); // (it settles in)
			const box = await w.boundingBox();
			expect(box.x, name).toBeGreaterThanOrEqual(0);
			expect(box.y, name).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, name).toBeLessThanOrEqual(width);
			expect(box.y + box.height, name).toBeLessThanOrEqual(height);
			const last = w.locator(".button-group button:visible, .just-dialog-footer button, .window-close-button").last();
			const button = await last.boundingBox();
			expect(button.y + button.height, name).toBeLessThanOrEqual(height);
			expect(button.height, name).toBeGreaterThanOrEqual(38);
			// Its keyboard is not there at once.
			if (name !== "flip and rotate") { // (Custom rotation asks for a number, nothing else)
				expect(await page.evaluate(() => document.activeElement.matches("input:not([type=radio])")), name).toBe(false);
			}
			await page.evaluate(() => { document.querySelectorAll(".window").forEach((element) => { element.$window?.close(true); }); document.querySelector("dialog[open]")?.close(); });
			await expect(page.locator(".window:visible, dialog[open]"), name).toHaveCount(0);
		}
	});
}

test("the browser counts the height again once the keyboard of the address bar is gone, not while something is typed", async ({ page }) => {
	// (Brave on Android gives a page whose address was typed 15 px too many; only a real phone shows that.)
	await open(page, () => {
		window.counted = [];
		Object.defineProperty(navigator, "virtualKeyboard", { value: { set overlaysContent(on) { window.counted.push(on); } } });
	});
	const counted = () => page.evaluate(() => window.counted);
	await expect.poll(counted).toEqual([true, false]);
	await page.setViewportSize({ width: 360, height: 620 });
	await expect.poll(counted).toEqual([true, false, true, false]);
	// With a text box open the screen keyboard is there, and has its room.
	await pick(page, "Tools", "Text");
	const { x, y } = await page.locator(".main-canvas").boundingBox();
	await page.touchscreen.tap(x + 60, y + 60);
	await expect(page.locator(".textbox-editor")).toBeFocused();
	await page.setViewportSize({ width: 360, height: 400 });
	await page.waitForTimeout(500);
	expect(await counted()).toHaveLength(4);
});

test("printing shows the picture and nothing of the phone's toolbar", async ({ page }) => {
	await open(page);
	await page.emulateMedia({ media: "print" });
	expect(await page.evaluate(() => [...document.querySelectorAll("body *")].filter((element) => element.childElementCount === 0 && element.textContent.trim() && element.getClientRects().length).map((element) => element.textContent))).toEqual([]);
	await expect(page.locator(".main-canvas")).toBeVisible();
});
