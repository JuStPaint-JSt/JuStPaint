// Color 1 and Color 2 (D-064): in the Just UI the left button uses the color that is
// selected, the right button the other one, with every tool; in the Win98 UI the left
// button is always the foreground color and the right one the background color.
// App globals, read inside page.evaluate() (two are only written here):
// eslint-disable-next-line no-unused-vars
/* global current_history_node, main_canvas, main_ctx, selected_colors, selected_tool, selection:writable, textbox, tool_transparent_mode:writable, transparency:writable */
import { test, expect } from "./fixtures.js";
import { clickOnCanvas, selectTool } from "./helpers.js";

const RED = "#ff0000"; // Color 1, the foreground color
const BLUE = "#0000ff"; // Color 2, the background color

async function open(page, theme) {
	await page.addInitScript((theme) => {
		localStorage["jspaint theme"] = theme;
		localStorage["jspaint just animations"] = "off";
	}, theme);
	await page.goto("/");
	await page.waitForFunction((theme) => document.readyState === "complete" && typeof selected_tool !== "undefined" &&
		document.querySelector(theme.startsWith("just") ? ".just-toolbar" : ".tool.selected"), theme);
}

/** An empty white picture, Color 1 red and Color 2 blue. */
const reset = (page) => page.evaluate(async ([foreground, background]) => {
	(await import("/src/functions.js")).deselect(); // (a new shape is still open to changes, D-072)
	Object.assign(selected_colors, { foreground, background });
	main_ctx.fillStyle = "white";
	main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
}, [RED, BLUE]);

/**
 * The colors in the picture, or at one point of it: "red", "blue", "other"; white is left out.
 * @param {[number, number]} [at] in canvas fractions
 */
const colors = (page, at) => page.evaluate((at) => {
	const { width, height } = main_canvas;
	const { data } = at ? main_ctx.getImageData(Math.round(at[0] * width), Math.round(at[1] * height), 1, 1) : main_ctx.getImageData(0, 0, width, height);
	const found = new Set();
	for (let i = 0; i < data.length; i += 4) {
		// (Brave's noise in what is read from a canvas; a soft edge is mixed with the white, D-070.)
		const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
		if (Math.min(r, g, b) <= 250) {
			found.add(r > 250 && Math.abs(g - b) < 5 ? "red" : b > 250 && Math.abs(r - g) < 5 ? "blue" : "other");
		}
	}
	return [...found].sort().join(" ");
}, at);

/** What is at a point of the picture (canvas fractions): a color's name, "none" where it is transparent. */
const what_is_at = (page, [x, y]) => page.evaluate(([x, y]) => {
	const [r, g, b, a] = main_ctx.getImageData(Math.floor(x * main_canvas.width), Math.floor(y * main_canvas.height), 1, 1).data;
	const bits = [r, g, b].map((value) => (value > 250 ? 1 : value < 5 ? 0 : "?")).join("");
	return a < 5 ? "none" : { "100": "red", "010": "green", "001": "blue", "111": "white" }[bits] ?? `${r},${g},${b},${a}`;
}, [x, y]);

/** Drags with a mouse button; `held`: what to look at before it is released. */
async function drag(page, button, { from = [0.3, 0.3], to = [0.7, 0.7], held } = {}) {
	const box = await page.locator(".main-canvas").boundingBox();
	const at = ([x, y]) => /** @type {[number, number]} */ ([box.x + box.width * x, box.y + box.height * y]);
	await page.mouse.move(...at(from));
	await page.mouse.down({ button });
	await page.mouse.move(...at(to), { steps: 6 });
	const result = await held?.();
	await page.mouse.up({ button });
	return result;
}

const slot = (page, name) => page.locator(`.just-color-slot[data-tooltip="${name}"]`);
const shape = (page, name) => page.locator(`.just-shape[data-tooltip="${name}"]`);
async function choose_style(page, list, choice) {
	await page.locator(`.just-group-shapes .just-dropdown[data-tooltip="${list}"]`).click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: choice }).click();
}
async function brush(page, name) {
	await page.locator(".just-group-brushes .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item").getByText(name, { exact: true }).click();
}
const tool = (page, name) => page.locator(`.just-group-tools .just-button[aria-label="${name}"]`).click();

/** What each button draws with, for the selected color. @type {["Color 1" | "Color 2", "left" | "right", "red" | "blue", "red" | "blue"][]} */
const CASES = [
	["Color 1", "left", "red", "blue"],
	["Color 1", "right", "blue", "red"],
	["Color 2", "left", "blue", "red"],
	["Color 2", "right", "red", "blue"],
];

/** Tools that draw with one color: how to pick them, and how to draw. */
const ONE_COLOR = {
	"Pencil": [(page) => tool(page, "Pencil"), drag],
	"Brush": [(page) => brush(page, "Brush"), drag],
	"Calligraphy brush": [(page) => brush(page, "Calligraphy brush"), drag],
	"Calligraphy pen": [(page) => brush(page, "Calligraphy pen"), drag],
	"Airbrush": [(page) => brush(page, "Airbrush"), drag],
	"Fill": [(page) => tool(page, "Fill"), (page, button) => clickOnCanvas(page, [0.5, 0.5], { button })],
	"Fill with Shift (replace a color)": [(page) => tool(page, "Fill"), async (page, button) => {
		await page.keyboard.down("Shift");
		await clickOnCanvas(page, [0.5, 0.5], { button });
		await page.keyboard.up("Shift");
	}],
	"Line": [(page) => shape(page, "Line").click(), drag],
	"Curve": [(page) => shape(page, "Curve").click(), async (page, button) => {
		await drag(page, button);
		await drag(page, button, { from: [0.5, 0.2], to: [0.6, 0.3] });
		await drag(page, button, { from: [0.4, 0.8], to: [0.5, 0.7] });
	}],
};
for (const [name, [pick, draw]] of Object.entries(ONE_COLOR)) {
	test(`${name}: the left button has the selected color, the right one the other`, async ({ page }) => {
		await open(page, "just-light.css");
		for (const [selected, button, main] of CASES) {
			await reset(page);
			await slot(page, selected).click();
			await pick(page);
			await draw(page, button);
			expect(await colors(page), `${selected}, ${button} button`).toBe(main);
			// The other button, Undo and the drawing change no colors.
			expect(await page.evaluate(() => [selected_colors.foreground, selected_colors.background])).toEqual([RED, BLUE]);
		}
	});
}

const drag_polygon = async (page, button) => {
	await drag(page, button, { from: [0.2, 0.2], to: [0.8, 0.2] });
	await drag(page, button, { from: [0.8, 0.8], to: [0.8, 0.8] });
	await drag(page, button, { from: [0.2, 0.8], to: [0.2, 0.8] });
	await clickOnCanvas(page, [0.2, 0.2], { button });
};
/** [how to draw, a point in the outline] */
const SHAPES = {
	"Rectangle": [(page, button) => drag(page, button, { from: [0.2, 0.2], to: [0.8, 0.8] }), [0.5, 0.2]],
	"Rounded rectangle": [(page, button) => drag(page, button, { from: [0.2, 0.2], to: [0.8, 0.8] }), [0.5, 0.2]],
	"Oval": [(page, button) => drag(page, button, { from: [0.2, 0.2], to: [0.8, 0.8] }), [0.5, 0.2]],
	"Polygon": [drag_polygon, [0.5, 0.2]],
};
for (const [name, [draw, outline]] of Object.entries(SHAPES)) {
	test(`${name}: outline in the button's color, fill in the other`, async ({ page }) => {
		await open(page, "just-light.css");
		await shape(page, name).click();
		await choose_style(page, "Size", "8px");
		await choose_style(page, "Fill", "Solid fill");
		for (const [selected, button, main, other] of CASES) {
			await reset(page);
			await slot(page, selected).click();
			await draw(page, button);
			const where = `${selected}, ${button} button`;
			expect(await colors(page, outline), `${where}: outline`).toBe(main);
			expect(await colors(page, [0.5, 0.5]), `${where}: fill`).toBe(other);
		}
		// Only an outline: the button's color. Only a fill: the other one, as in Windows 11 Paint (D-080).
		for (const [stroke, fill, at] of [["No outline", "Solid fill", [0.5, 0.5]], ["Solid outline", "No fill", outline]]) {
			await choose_style(page, "Outline", stroke);
			await choose_style(page, "Fill", fill);
			for (const [selected, button, main, other] of CASES) {
				const expected = stroke === "No outline" ? other : main;
				await reset(page);
				await slot(page, selected).click();
				await draw(page, button);
				expect(await colors(page, at), `${stroke}, ${fill}, ${selected}, ${button} button`).toBe(expected);
				expect(await colors(page)).toBe(expected);
			}
		}
	});
}

const set_theme = async (page, theme) => {
	await page.evaluate((theme) => import("./src/theme.js").then((m) => { m.set_theme(theme); }), theme);
	await expect(page.locator(theme.startsWith("just") ? ".just-toolbar" : ".tool.selected")).toBeVisible();
};
const pressed = (page) => page.locator('.just-color-slot[aria-pressed="true"]').getAttribute("data-tooltip");

test("Color picker: the left button sets the selected color, the right one the other; Ctrl changes nothing", async ({ page }) => {
	await open(page, "just-light.css");
	for (const held of ["", "Control"]) {
		for (const [selected, button, main] of CASES) {
			await reset(page);
			await page.evaluate(() => { main_ctx.fillStyle = "black"; main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height); });
			await slot(page, selected).click();
			await tool(page, "Color picker");
			if (held) { await page.keyboard.down(held); }
			await clickOnCanvas(page, [0.5, 0.5], { button });
			if (held) { await page.keyboard.up(held); }
			const [set, kept] = main === "red" ? ["foreground", "background"] : ["background", "foreground"];
			const where = `${held} ${selected}, ${button} button`;
			// (Brave's noise: black may be read as 0,1,0.)
			expect(await page.evaluate((set) => selected_colors[set], set), where).toMatch(/^rgba\([01],[01],[01],1\)$/);
			expect(await page.evaluate((kept) => selected_colors[kept], kept), where).toBe(kept === "foreground" ? RED : BLUE);
			expect(await page.evaluate(() => selected_colors.ternary), where).toBe("");
		}
	}
});

test("Ctrl draws with the button's color in Just, also when the Win98 UI has set its third color", async ({ page }) => {
	await open(page, "just-light.css");
	for (const [selected, button, main] of CASES) {
		await reset(page);
		await page.evaluate(() => { selected_colors.ternary = "#00ff00"; });
		await slot(page, selected).click();
		await tool(page, "Pencil");
		await page.keyboard.down("Control");
		await drag(page, button);
		await page.keyboard.up("Control");
		expect(await colors(page), `${selected}, ${button} button`).toBe(main);
	}
});

test("Text: the selected color, the background in the other, whichever button drew the box", async ({ page }) => {
	await open(page, "just-light.css");
	const loaded = page.waitForResponse((response) => response.url().endsWith("/just-text-html.js"));
	await tool(page, "Text");
	await loaded;
	await page.locator(".just-text-bar").getByLabel("Background fill").check();
	const text_color = () => page.evaluate(() => textbox.editor.runs.map((run) => run.color));
	const names = { red: "rgb(255, 0, 0)", blue: "rgb(0, 0, 255)" };
	for (const [selected, main, other] of [["Color 1", "red", "blue"], ["Color 2", "blue", "red"]]) {
		for (const button of ["left", "right"]) {
			await reset(page);
			await slot(page, selected).click();
			await drag(page, button, { from: [0.4, 0.4], to: [0.8, 0.8] });
			await expect(page.locator("div.textbox-editor")).toBeFocused();
			await page.keyboard.type("Hi");
			const where = `${selected}, ${button} button`;
			expect(await text_color(), where).toEqual([names[main]]);
			await expect.poll(() => page.evaluate(() => textbox.canvas.ctx.getImageData(textbox.canvas.width - 5, textbox.canvas.height - 5, 1, 1).data[3])).toBe(255);
			await tool(page, "Pencil");
			expect(await colors(page, [0.79, 0.78]), `${where}: background`).toBe(other);
			await tool(page, "Text");
		}
	}
});

test("History brings a text box back with the color that was selected", async ({ page }) => {
	await open(page, "just-light.css");
	const loaded = page.waitForResponse((response) => response.url().endsWith("/just-text-html.js"));
	await tool(page, "Text");
	await loaded;
	await reset(page);
	await slot(page, "Color 2").click();
	await drag(page, "left", { from: [0.4, 0.4], to: [0.8, 0.8] });
	await page.keyboard.type("Hi");
	await tool(page, "Pencil"); // the text is on the picture now
	await slot(page, "Color 1").click();
	await page.evaluate(async () => { // (as a click in the History window; Undo skips this state)
		(await import("./src/functions.js")).go_to_history_node(current_history_node.parent);
	});
	await expect(page.locator("div.textbox-editor")).toBeVisible();
	expect(await pressed(page)).toBe("Color 2");
	expect(await page.evaluate(() => textbox.editor.runs)).toMatchObject([{ text: "Hi", color: "rgb(0, 0, 255)" }]);
});

test("a text box and History in a Win98 theme leave the color selected in Just", async ({ page }) => {
	await open(page, "just-light.css");
	const loaded = page.waitForResponse((response) => response.url().endsWith("/just-text-html.js"));
	await tool(page, "Text");
	await loaded;
	await reset(page);
	await slot(page, "Color 2").click();
	await set_theme(page, "classic.css");
	await selectTool(page, "Text");
	const draw_box = () => drag(page, "left", { from: [0.4, 0.4], to: [0.8, 0.8] });
	await draw_box();
	await page.keyboard.type("Hi");
	await selectTool(page, "Pencil");
	await page.evaluate(async () => {
		(await import("./src/functions.js")).go_to_history_node(current_history_node.parent);
	});
	await expect(page.locator("textarea.textbox-editor")).toBeVisible();
	// Back in Just with the box open: what is in it stays red, and typing goes on
	// as the letter before the caret (D-045 Am. 2).
	await set_theme(page, "just-light.css");
	expect(await pressed(page)).toBe("Color 2");
	const editor = page.locator("div.textbox-editor");
	const typed = () => page.evaluate(() => textbox.editor.runs.map((run) => [run.text, run.color]));
	await expect(editor).toBeVisible();
	expect(await typed()).toEqual([["Hi", "rgb(255, 0, 0)"]]);
	await editor.focus();
	await page.keyboard.type("!");
	expect(await typed()).toEqual([["Hi!", "rgb(255, 0, 0)"]]);
	// An empty box: the selected color.
	await tool(page, "Pencil");
	await set_theme(page, "classic.css");
	await selectTool(page, "Text");
	await draw_box();
	await set_theme(page, "just-light.css");
	await editor.focus();
	await page.keyboard.type("Yo");
	expect(await typed()).toEqual([["Yo", "rgb(0, 0, 255)"]]);
});

test("the previews of the brush and of its size have the selected color", async ({ page }) => {
	await open(page, "just-light.css");
	/** The color in the middle of a preview's canvas. */
	const middle = (selector) => page.evaluate((selector) => {
		const canvas = document.querySelector(selector);
		const { data } = canvas.getContext("2d").getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1);
		return data[0] > 250 && data[2] < 5 ? "red" : data[2] > 250 && data[0] < 5 ? "blue" : data.every((value) => value > 250) ? "white" : `${[...data]}`;
	}, selector);
	/** The color of the preview under the pointer, on the layer over the picture. */
	const pointer_color = () => page.evaluate(() => {
		const canvas = document.querySelector(".helper-layer canvas");
		const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
		const found = { red: 0, blue: 0 };
		for (let i = 0; i < data.length; i += 4) {
			if (data[i + 3] > 250) {
				found.red += Number(data[i] > 250 && data[i + 2] < 5);
				found.blue += Number(data[i + 2] > 250 && data[i] < 5);
			}
		}
		return found.red && !found.blue ? "red" : found.blue && !found.red ? "blue" : JSON.stringify(found);
	});
	await reset(page);
	await brush(page, "Brush");
	const slider = page.locator(".just-side .just-slider").first();
	for (const [selected, main] of [["Color 1", "red"], ["Color 2", "blue"]]) {
		await slot(page, selected).click();
		await slider.focus();
		await page.keyboard.press("ArrowRight");
		await expect(page.locator(".just-size-preview")).toBeVisible();
		expect(await middle(".just-size-preview"), `${selected}: size`).toBe(main);
		// Under the pointer, before a button is pressed: the left button's color.
		const box = await page.locator(".main-canvas").boundingBox();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
		await expect.poll(() => pointer_color(), `${selected}: pointer`).toBe(main);
	}
	// The eraser: white, whichever is selected (D-065); with the right button what it leaves.
	await tool(page, "Eraser");
	await slider.focus();
	await page.keyboard.press("ArrowRight");
	await expect(page.locator(".just-size-preview")).toBeVisible();
	expect(await middle(".just-size-preview")).toBe("white");
	await drag(page, "left");
	await expect.poll(() => pointer_color()).toBe('{"red":0,"blue":0}');
	await page.evaluate((color) => { main_ctx.fillStyle = color; main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height); }, BLUE);
	expect(await drag(page, "right", { held: () => expect.poll(() => pointer_color()).toBe("red") })).toBeUndefined();
	await expect.poll(() => pointer_color()).toBe('{"red":0,"blue":0}');
});

for (const transparent of [false, true]) {
	test(`the eraser on ${transparent ? "a transparent" : "an opaque"} picture: left nothing, right the selected color into the other (D-065)`, async ({ page }) => {
		await open(page, "just-light.css");
		for (const [selected, right] of /** @type {const} */ ([["Color 1", ["blue", "green", "blue"]], ["Color 2", ["red", "green", "red"]]])) {
			await reset(page);
			await page.evaluate(([colors, transparent]) => {
				transparency = transparent;
				const { width, height } = main_canvas;
				main_ctx.clearRect(0, 0, width, height);
				colors.forEach((color, i) => {
					main_ctx.fillStyle = color;
					main_ctx.fillRect(Math.round(i * width / 3), 0, Math.round(width / 3), height);
				});
			}, /** @type {const} */ ([[RED, "#00ff00", BLUE], transparent]));
			await slot(page, selected).click();
			await tool(page, "Eraser");
			await drag(page, "left", { from: [0.1, 0.3], to: [0.9, 0.3] });
			await drag(page, "right", { from: [0.1, 0.7], to: [0.9, 0.7] });
			const row = async (y) => [await what_is_at(page, [0.2, y]), await what_is_at(page, [0.5, y]), await what_is_at(page, [0.8, y])];
			expect(await row(0.3), `${selected}, left button`).toEqual(Array(3).fill(transparent ? "none" : "white"));
			expect(await row(0.7), `${selected}, right button`).toEqual(right);
			expect(await row(0.5), "between the two strokes").toEqual(["red", "green", "blue"]);
			expect(await page.evaluate(() => [selected_colors.foreground, selected_colors.background])).toEqual([RED, BLUE]);
		}
	});
}

/** Calls a function of the engine. */
const engine = (page, module, name, ...args) => page.evaluate(async ([module, name, args]) => {
	(await import(`./src/${module}.js`))[name](...args);
}, /** @type {const} */ ([module, name, args]));
/**
 * Everything that leaves an empty place in the picture, done to a red one of 200x100, and
 * where to look then (canvas fractions).
 * @type {Record<string, [(page: import("@playwright/test").Page) => Promise<void>, [number, number]]>}
 */
const LEAVES_EMPTY = {
	"a selection moved away": [(page) => page.evaluate(async () => {
		const { OnCanvasSelection } = await import("./src/OnCanvasSelection.js");
		selection = new OnCanvasSelection(20, 20, 60, 60);
		selection.cut_out_background();
		selection.x = 120;
		(await import("./src/functions.js")).deselect();
	}), [0.2, 0.5]],
	"a bigger canvas": [(page) => engine(page, "functions", "resize_canvas_and_save_dimensions", 300, 200), [0.9, 0.9]],
	"a canvas bigger on the left": [(page) => engine(page, "functions", "resize_canvas_from_sides", { x: -50, y: 0, width: 250, height: 100 }), [0.1, 0.5]],
	"skewed": [(page) => engine(page, "image-manipulation", "stretch_and_skew", 1, 1, Math.PI / 9, 0), [0.99, 0.05]],
	"rotated freely": [(page) => engine(page, "image-manipulation", "rotate", Math.PI / 4), [0.02, 0.02]],
	"cleared": [(page) => engine(page, "functions", "clear"), [0.5, 0.5]],
	"made opaque": [async (page) => {
		await page.evaluate(() => { main_ctx.clearRect(0, 0, 100, 100); });
		await engine(page, "functions", "make_opaque");
	}, [0.2, 0.5]],
};
for (const [theme, choices, empty] of /** @type {const} */ ([["just-light.css", ["Color 1", "Color 2"], "white"], ["classic.css", [null], "blue"]])) {
	test(`an empty place in the picture: ${empty} in ${theme} (D-065)`, async ({ page }) => {
		await open(page, theme);
		for (const selected of choices) {
			if (selected) {
				await slot(page, selected).click();
			}
			for (const [name, [action, point]] of Object.entries(LEAVES_EMPTY)) {
				await page.evaluate(([foreground, background]) => {
					Object.assign(selected_colors, { foreground, background });
					main_canvas.width = 200;
					main_canvas.height = 100;
					main_ctx.fillStyle = foreground;
					main_ctx.fillRect(0, 0, 200, 100);
				}, [RED, BLUE]);
				await action(page);
				expect(await what_is_at(page, point), `${selected ?? "Win98"}, ${name}`).toBe(empty);
			}
		}
	});

	test(`a selection's empty places in ${theme} (D-065)`, async ({ page }) => {
		await open(page, theme);
		/** A selection of 60x60 in a red picture; then `after`, and it is put down. */
		const select = (options) => page.evaluate(async ([{ transparent, option, skew }, colors]) => {
			const { deselect } = await import("./src/functions.js");
			const { stretch_and_skew } = await import("./src/image-manipulation.js");
			const { OnCanvasSelection } = await import("./src/OnCanvasSelection.js");
			Object.assign(selected_colors, colors);
			main_canvas.width = main_canvas.height = 200;
			main_ctx.fillStyle = colors.foreground;
			main_ctx.fillRect(0, 0, 200, 200);
			transparency = transparent;
			tool_transparent_mode = option;
			selection = new OnCanvasSelection(50, 50, 60, 60);
			selection.cut_out_background();
			if (skew) {
				stretch_and_skew(1, 1, Math.PI / 4, 0);
			} else {
				selection.x = 130;
			}
			deselect();
			tool_transparent_mode = transparency = false;
		}, /** @type {const} */ ([options, { foreground: RED, background: BLUE }]));
		// Skewed, it is 120 wide, from x = 20: its corners lie on the red around the hole.
		await select({ transparent: false, option: false, skew: true });
		expect(await what_is_at(page, [0.67, 0.27]), "the corner of a skewed selection").toBe(empty === "white" ? "red" : "blue");
		// A transparent picture, with Transparent selection on: upstream paints there.
		await select({ transparent: true, option: true, skew: false });
		expect(await what_is_at(page, [0.4, 0.4]), "a transparent picture").toBe(empty === "white" ? "none" : "blue");
	});
}

test("File > New: black and white again, the selected color stays selected (D-064 Am. 1)", async ({ page }) => {
	await open(page, "just-light.css");
	for (const selected of ["Color 2", "Color 1"]) {
		await page.evaluate(([foreground, background]) => { Object.assign(selected_colors, { foreground, background }); }, [RED, BLUE]);
		await slot(page, selected).click();
		await page.evaluate(async () => { (await import("./src/functions.js")).file_new(); });
		await expect.poll(() => page.evaluate(() => [selected_colors.foreground, selected_colors.background])).toEqual(["#000000", "#ffffff"]);
		expect(await pressed(page)).toBe(selected);
	}
});

test("Win98: left the foreground color, right the background color, also after Color 2 in Just", async ({ page }) => {
	await open(page, "just-light.css");
	await slot(page, "Color 2").click();
	await shape(page, "Rectangle").click();
	await choose_style(page, "Size", "8px"); // (kept in the Win98 UI, whose list ends at 5 px)
	await set_theme(page, "classic.css");
	const BUTTONS = [["left", "red", "blue"], ["right", "blue", "red"]];
	const click = (page, button) => clickOnCanvas(page, [0.5, 0.5], { button });
	const TOOLS = { "Pencil": drag, "Brush": drag, "Airbrush": drag, "Fill With Color": click, "Line": drag, "Curve": ONE_COLOR.Curve[1] };
	for (const [name, draw] of Object.entries(TOOLS)) {
		await selectTool(page, name);
		for (const [button, main] of BUTTONS) {
			await reset(page);
			await draw(page, button);
			expect(await colors(page), `${name}, ${button} button`).toBe(main);
		}
	}
	for (const name of ["Rectangle", "Rounded Rectangle", "Ellipse", "Polygon"]) {
		await selectTool(page, name);
		await page.evaluate(() => { Object.assign(selected_tool.$options, { stroke: true, fill: true }); });
		for (const [button, main, other] of BUTTONS) {
			await reset(page);
			await (name === "Polygon" ? drag_polygon(page, button) : drag(page, button, { from: [0.2, 0.2], to: [0.8, 0.8] }));
			expect(await colors(page, [0.5, name === "Polygon" ? 0.2 : 0.21]), `${name}, ${button} button: outline`).toBe(main);
			expect(await colors(page, [0.5, 0.5]), `${name}, ${button} button: fill`).toBe(other);
		}
	}
	// The Color picker, and the third color with Ctrl.
	for (const [button, held, set] of [["left", "", "foreground"], ["right", "", "background"], ["left", "Control", "ternary"]]) {
		await reset(page);
		await page.evaluate(() => { main_ctx.fillStyle = "black"; main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height); });
		await selectTool(page, "Pick Color");
		if (held) { await page.keyboard.down(held); }
		await clickOnCanvas(page, [0.5, 0.5], { button });
		if (held) { await page.keyboard.up(held); }
		expect(await page.evaluate((set) => selected_colors[set], set)).toMatch(/^rgba\([01],[01],[01],1\)$/);
	}
	// Back in Just Color 2 is still selected.
	await set_theme(page, "just-light.css");
	expect(await pressed(page)).toBe("Color 2");
	await reset(page);
	await tool(page, "Pencil");
	await drag(page, "left");
	expect(await colors(page)).toBe("blue");
});

test("a polygon keeps the colors of its button when another tool finishes it", async ({ page }) => {
	await open(page, "just-light.css");
	await shape(page, "Polygon").click();
	await choose_style(page, "Size", "8px");
	await choose_style(page, "Fill", "Solid fill");
	for (const [selected, button, main, other] of CASES) {
		await reset(page);
		await slot(page, selected).click();
		await shape(page, "Polygon").click();
		await drag(page, button, { from: [0.2, 0.2], to: [0.8, 0.2] });
		await drag(page, button, { from: [0.8, 0.8], to: [0.8, 0.8] });
		await drag(page, button, { from: [0.2, 0.8], to: [0.2, 0.8] });
		await page.waitForTimeout(100);
		await tool(page, "Pencil");
		const where = `${selected}, ${button} button`;
		expect.soft(await colors(page, [0.5, 0.2]), `${where}: outline`).toBe(main);
		expect.soft(await colors(page, [0.5, 0.5]), `${where}: fill`).toBe(other);
	}
});

// What a transparent selection leaves out (Q106, the owner's VM): in Just the color that is not
// selected, in the Win98 UI always the background color.
for (const theme of ["just-light.css", "classic.css"]) {
	test(`Transparent selection leaves out the color that is not selected, ${theme}`, async ({ page }) => {
		await open(page, theme);
		await reset(page); // Color 1 red, Color 2 blue
		/** The colors the selection shows of a red, a blue and a white part. */
		const shown = () => page.evaluate(() => {
			const { data } = selection.canvas.ctx.getImageData(0, 0, selection.width, selection.height);
			return ["red", "blue", "white"].filter((_name, i) => data[(i * 20 + 10 + 5 * selection.width) * 4 + 3] > 250);
		});
		await page.evaluate(async () => {
			const { OnCanvasSelection } = await import("/src/OnCanvasSelection.js");
			main_ctx.fillStyle = "#ff0000";
			main_ctx.fillRect(100, 100, 20, 20);
			main_ctx.fillStyle = "#0000ff";
			main_ctx.fillRect(120, 100, 20, 20);
			tool_transparent_mode = true;
			selection = new OnCanvasSelection(100, 100, 60, 20);
		});
		expect(await shown()).toEqual(["red", "white"]);
		if (theme === "classic.css") {
			return;
		}
		await slot(page, "Color 2").click();
		expect(await shown()).toEqual(["blue", "white"]);
		await slot(page, "Color 1").click();
		expect(await shown()).toEqual(["red", "white"]);
	});
}
