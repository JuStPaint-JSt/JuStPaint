// D-047: the undo history keeps only what each step changed. Every state of
// a session must come back exactly as it was.
/* global $G, current_history_node, get_tool_by_id, main_canvas, main_ctx, selected_colors, selection, undos */
/* exported stroke_size, transparency */
/* global stroke_size:writable, transparency:writable */
import { test, expect } from "./fixtures.js";
import { clickOnCanvas, dragOnCanvas, openApp, openJust } from "./helpers.js";

/** Keeps a whole copy of the picture next to every state, as the truth. */
const keepTruth = (page) => page.evaluate(() => {
	window.truth = new Map();
	const keep = () => {
		const copy = document.createElement("canvas");
		copy.width = main_canvas.width;
		copy.height = main_canvas.height;
		copy.getContext("2d").drawImage(main_canvas, 0, 0);
		window.truth.set(current_history_node, copy);
	};
	keep();
	$G.on("history-update", keep);
});

/**
 * Restores every state and compares it with its copy.
 * @returns {Promise<{ states: number, parts: number, wrong: string[] }>}
 */
const checkTruth = (page) => page.evaluate(async () => {
	const { draw_snapshot } = await import("/src/picture-snapshots.js");
	const { make_canvas } = await import("/src/helpers.js");
	const restored = make_canvas(1, 1);
	const pixels = (canvas) => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
	const wrong = [];
	let parts = 0;
	for (const [node, copy] of window.truth) {
		draw_snapshot(restored.ctx, node.picture);
		parts += node.picture.base ? 1 : 0;
		if (restored.width !== copy.width || restored.height !== copy.height) {
			wrong.push(`${node.name}: size`);
			continue;
		}
		const a = pixels(restored);
		const b = pixels(copy);
		// (Within Brave's noise on reads, D-035.)
		const at = a.findIndex((value, i) => Math.abs(value - b[i]) > 6);
		if (at >= 0) {
			wrong.push(`${node.name}: pixel ${(at >> 2) % copy.width},${Math.floor((at >> 2) / copy.width)}`);
		}
	}
	return { states: window.truth.size, parts, wrong };
});

const tool = (page, id) => page.evaluate(async (id) => {
	const { select_tool } = await import("/src/functions.js");
	select_tool(get_tool_by_id(id));
}, id);

// `SEEDS=24 npx playwright test tests/history.spec.js` for a longer run.
for (let seed = 1; seed <= Number(process.env.SEEDS ?? 4); seed++) {
	const transparent = seed % 2 === 0;
	test(`every state of a random session comes back exactly (seed ${seed}${transparent ? ", transparent" : ""})`, async ({ page }) => {
		await openApp(page);
		let state = seed * 7919;
		const random = () => {
			state = (state * 1103515245 + 12345) & 0x7fffffff;
			return state / 0x7fffffff;
		};
		const pick = (list) => list[Math.floor(random() * list.length)];
		// (Also at and past the picture's edges.)
		const point = () => [random() * 1.1 - 0.05, random() * 1.1 - 0.05].map((n) => Math.min(1.02, Math.max(-0.02, n)));
		await page.evaluate((transparent) => { transparency = transparent; }, transparent);
		await keepTruth(page);

		const STROKES = ["TOOL_PENCIL", "TOOL_BRUSH", "TOOL_AIRBRUSH", "TOOL_ERASER"];
		const SHAPES = ["TOOL_LINE", "TOOL_RECTANGLE", "TOOL_ELLIPSE", "TOOL_ROUNDED_RECTANGLE"];
		const ACTIONS = {
			stroke: async () => { await tool(page, pick(STROKES)); await dragOnCanvas(page, point(), point()); },
			shape: async () => { await tool(page, pick(SHAPES)); await dragOnCanvas(page, point(), point()); },
			curve: async () => {
				await tool(page, "TOOL_CURVE");
				for (let i = 0; i < 3; i++) await dragOnCanvas(page, point(), point());
			},
			polygon: async () => {
				await tool(page, "TOOL_POLYGON");
				await dragOnCanvas(page, point(), point());
				await clickOnCanvas(page, point());
				await tool(page, "TOOL_PENCIL"); // completes it
			},
			unfinished: async () => {
				await tool(page, pick(["TOOL_POLYGON", "TOOL_CURVE"]));
				await dragOnCanvas(page, point(), point());
				await clickOnCanvas(page, point());
				await clickOnCanvas(page, point());
				await page.keyboard.press(pick(["Control+Z", "Control+Y", "Escape"]));
			},
			"undo during a stroke": async () => {
				await tool(page, pick([...STROKES, ...SHAPES, "TOOL_SELECT"]));
				const box = await page.locator(".main-canvas").boundingBox();
				await page.mouse.move(box.x + box.width * random(), box.y + box.height * random());
				await page.mouse.down();
				await page.mouse.move(box.x + box.width * random(), box.y + box.height * random(), { steps: 4 });
				await page.keyboard.press("Control+Z");
				await page.mouse.up();
			},
			"undo with a selection": async () => {
				await tool(page, "TOOL_SELECT");
				await dragOnCanvas(page, [0.1, 0.1], [0.5, 0.5]);
				await dragOnCanvas(page, [0.3, 0.3], [random(), random()]);
				await page.keyboard.press("Control+Z");
			},
			fill: async () => { await tool(page, "TOOL_FILL"); await clickOnCanvas(page, [random() * 0.9 + 0.05, random() * 0.9 + 0.05]); },
			select: async () => {
				await tool(page, pick(["TOOL_SELECT", "TOOL_FREE_FORM_SELECT"]));
				const from = [random() * 0.4 + 0.05, random() * 0.4 + 0.05];
				const to = [from[0] + 0.3, from[1] + 0.3];
				await dragOnCanvas(page, from, to);
				const inside = [from[0] + 0.13, from[1] + 0.15];
				const key = pick([null, "Shift", "Control"]); // move, smear, stamp
				if (key) await page.keyboard.down(key);
				await dragOnCanvas(page, inside, [random(), random()]);
				if (key) await page.keyboard.up(key);
				await page.keyboard.press(pick(["Delete", "Escape", "Control+I", "ArrowRight"]));
			},
			text: async () => {
				await tool(page, "TOOL_TEXT");
				const from = [random() * 0.5, random() * 0.5];
				await dragOnCanvas(page, from, [from[0] + 0.4, from[1] + 0.3]);
				await page.keyboard.type("Hey");
				await page.waitForTimeout(80); // (drawn asynchronously)
				await tool(page, "TOOL_PENCIL");
			},
			undo: async () => { for (let i = 0; i < 3; i++) await page.keyboard.press("Control+Z"); },
			redo: async () => { await page.keyboard.press("Control+Y"); },
			image: async () => { await page.evaluate(async (name) => { (await import("/src/image-manipulation.js"))[name](); }, pick(["flip_horizontal", "flip_vertical"])); },
			resize: async () => {
				await page.evaluate(async ([w, h]) => {
					const { resize_canvas_and_save_dimensions } = await import("/src/functions.js");
					resize_canvas_and_save_dimensions(w, h);
				}, [300 + Math.floor(random() * 200), 200 + Math.floor(random() * 150)]);
			},
		};
		const names = ["stroke", "stroke", "stroke", "stroke", "shape", "shape", "shape", "curve", "polygon", "select", "select", "select", "text", "fill", "undo", "undo", "redo", "image", "resize", "unfinished", "unfinished", "undo during a stroke", "undo with a selection"];
		for (let step = 0; step < 45; step++) {
			const name = pick(names);
			await page.evaluate(([colors, size]) => {
				[selected_colors.foreground, selected_colors.background] = colors;
				stroke_size = size;
			}, [[`hsl(${Math.floor(random() * 360)}, 90%, 40%)`, random() < 0.2 ? "rgba(0, 0, 255, 0.4)" : "#ffee55"], pick([1, 3, 8, 21])]);
			await test.step(name, ACTIONS[name]);
		}
		const result = await checkTruth(page);
		expect(result.wrong).toEqual([]);
		// What is on the canvas now is the current state (with no selection on it).
		await page.keyboard.press("Escape");
		expect(await page.evaluate(() => {
			const a = main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data;
			const copy = window.truth.get(current_history_node);
			const b = copy.getContext("2d").getImageData(0, 0, copy.width, copy.height).data;
			return a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) <= 6);
		}), "the current state is what the canvas shows").toBe(true);
		expect(result.states).toBeGreaterThan(30);
		expect(result.parts, "states kept as parts").toBeGreaterThan(result.states / 4);
	});
}

test("undo and redo go through more states than one row of parts holds", async ({ page }) => {
	await openApp(page);
	await keepTruth(page);
	await page.evaluate(async () => {
		const { undoable } = await import("/src/functions.js");
		for (let i = 0; i < 230; i++) {
			undoable({ name: `Dot ${i}` }, () => {
				main_ctx.fillStyle = `hsl(${i * 7}, 90%, 45%)`;
				main_ctx.fillRect((i * 13) % 600, (i * 29) % 350, 20, 20);
			}, () => ({ x1: (i * 13) % 600, y1: (i * 29) % 350, x2: (i * 13) % 600 + 20, y2: (i * 29) % 350 + 20 }));
		}
	});
	const { wrong, parts } = await checkTruth(page);
	expect(wrong).toEqual([]);
	expect(parts).toBeGreaterThan(220);
	expect(await page.evaluate(() => {
		let deepest = 0;
		for (let node = current_history_node; node; node = node.parent) deepest = Math.max(deepest, node.picture.depth);
		return deepest;
	})).toBe(100);
	await page.evaluate(async () => {
		const { redo, undo } = await import("/src/functions.js");
		while (undos.length) undo();
		for (let i = 0; i < 230; i++) redo();
	});
	expect((await checkTruth(page)).wrong).toEqual([]);
});

test("moving a selection copies neither the picture nor its pixels", async ({ page }) => {
	await openApp(page);
	await tool(page, "TOOL_SELECT");
	await dragOnCanvas(page, [0.2, 0.2], [0.5, 0.5]);
	const before = await page.evaluate(() => {
		window.before = current_history_node;
		return Boolean(selection);
	});
	expect(before).toBe(true);
	await dragOnCanvas(page, [0.35, 0.35], [0.6, 0.6]);
	expect(await page.evaluate(() => [
		current_history_node.name,
		current_history_node.picture === window.before.picture,
		current_history_node.selection_image === window.before.selection_image,
	])).toEqual(["Move Selection", true, true]);
});

test("undo with an unfinished polygon goes to the state before, and later states stay exact", async ({ page }) => {
	await openApp(page);
	await keepTruth(page);
	await page.evaluate(() => { stroke_size = 5; });
	await tool(page, "TOOL_BRUSH");
	await dragOnCanvas(page, [0.1, 0.5], [0.9, 0.5]); // a stroke right across
	await tool(page, "TOOL_POLYGON");
	await dragOnCanvas(page, [0.3, 0.3], [0.6, 0.35]);
	await clickOnCanvas(page, [0.5, 0.8]);
	await clickOnCanvas(page, [0.4, 0.7]);
	await page.keyboard.press("Control+Z");
	const blank = () => page.evaluate(() => main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data.every((value) => value > 245));
	expect(await blank()).toBe(true);
	expect(await page.evaluate(() => undos.length)).toBe(0);
	await tool(page, "TOOL_PENCIL");
	await dragOnCanvas(page, [0.1, 0.1], [0.2, 0.15]);
	const drawn = await page.evaluate(() => main_canvas.toDataURL().length);
	await page.keyboard.press("Control+Z");
	expect(await blank()).toBe(true);
	await page.keyboard.press("Control+Y");
	expect((await checkTruth(page)).wrong).toEqual([]);
	expect(await page.evaluate(() => main_ctx.getImageData(main_canvas.width / 2, main_canvas.height / 2, 1, 1).data[0])).toBeGreaterThan(245);
	expect(drawn).toBeGreaterThan(0);
});

test("a step from before the picture was made transparent is an opaque one again (found by the monkey)", async ({ page }) => {
	await openJust(page);
	const result = await page.evaluate(async () => {
		const f = await import("/src/functions.js");
		f.undoable({ name: "Rectangle" }, () => { main_ctx.fillRect(10, 10, 50, 50); });
		transparency = true;
		f.apply_transparency();
		f.undoable({ name: "Rectangle" }, () => { main_ctx.clearRect(100, 10, 50, 50); });
		const now = transparency;
		f.undo();
		f.undo();
		return [now, transparency];
	});
	expect(result).toEqual([true, false]);
});
