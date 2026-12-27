// The Just UI's text editor (D-045): styles per selection, steps of undo,
// formatted pasting, and that the picture gets what the editor shows.
// App globals, read inside page.evaluate():
/* global current_history_node, main_canvas, main_ctx, redos, selected_colors, selected_tool, text_tool_font, textbox, undos */
import { test, expect } from "./fixtures.js";
import { canvasSample, clickOnCanvas, dragOnCanvas, maxDifference } from "./helpers.js";

const EDITOR = ".textbox-editor";
const bar = (page) => page.locator(".just-text-bar");
const styleButton = (page, style) => bar(page).locator(`[data-style='${style}']`);
const sizeField = (page) => bar(page).getByLabel("Font size", { exact: true });
const color = (page, name) => page.locator(`.just-toolbar .just-color[data-tooltip="${name}"]`);

/** The Just UI with the Text tool, its editor loaded, and an open text box. */
async function openText(page, { box = true } = {}) {
	await page.addInitScript(() => {
		localStorage["jspaint theme"] ??= "just-light.css";
		localStorage["jspaint just animations"] = "off";
	});
	await page.goto("/");
	await page.waitForFunction(() => document.readyState === "complete" &&
		typeof selected_tool !== "undefined" && document.querySelector(".just-toolbar"));
	const loaded = page.waitForResponse((response) => response.url().endsWith("/just-text-html.js"));
	await page.keyboard.press("t");
	await loaded;
	if (box) {
		await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
		await expect(page.locator(`div${EDITOR}`)).toBeFocused();
	}
}

/** The text with its styles, short: [["Hello ", ""], ["World", "bold 20 #ff0000"]]. */
const runs = (page) => page.evaluate(() => textbox.editor.runs.map((run) => [run.text, [
	...["bold", "italic", "underline", "strikethrough"].filter((style) => run[style]),
	...(run.size === 12 ? [] : [run.size]),
	...(run.color === "rgb(0, 0, 0)" ? [] : [run.color]),
].join(" ")]));
const text = (page) => page.evaluate(() => textbox.editor.text);
/** Selects characters as Shift and the arrows do. */
async function select(page, from, to) {
	await page.keyboard.press("Control+Home");
	for (let i = 0; i < from; i++) {
		await page.keyboard.press("ArrowRight");
	}
	for (let i = from; i < to; i++) {
		await page.keyboard.press("Shift+ArrowRight");
	}
}
/** A paste event with these formats, as Ctrl+V brings. */
const paste = (page, formats) => page.evaluate((formats) => {
	const clipboardData = new DataTransfer();
	for (const [type, value] of Object.entries(formats)) {
		clipboardData.setData(type, value);
	}
	document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
}, formats);
const setTheme = (page, theme) => page.evaluate((theme) => import("/src/theme.js").then((m) => m.set_theme(theme)), theme);

test("styles belong to the selected text; what is typed next goes on in them", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("Hello World");
	await select(page, 6, 11);
	await page.keyboard.press("Control+b");
	expect(await runs(page)).toEqual([["Hello ", ""], ["World", "bold"]]);
	await styleButton(page, "underline").click();
	await expect(page.locator(EDITOR)).toBeFocused();
	expect(await runs(page)).toEqual([["Hello ", ""], ["World", "bold underline"]]);
	// The bar follows the caret.
	await page.keyboard.press("ArrowRight");
	await expect(styleButton(page, "bold")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.type("!");
	await page.keyboard.press("Control+Home");
	await expect(styleButton(page, "bold")).toHaveAttribute("aria-pressed", "false");
	await page.keyboard.type("O ");
	expect(await runs(page)).toEqual([["O Hello ", ""], ["World!", "bold underline"]]);
	// Nothing selected: only for what is typed next, in one box with the rest.
	await page.keyboard.press("Control+i");
	expect(await runs(page)).toEqual([["O Hello ", ""], ["World!", "bold underline"]]);
	await page.keyboard.type("i");
	await page.keyboard.press("Control+i");
	await page.keyboard.type("n");
	expect(await runs(page)).toEqual([["O ", ""], ["i", "italic"], ["nHello ", ""], ["World!", "bold underline"]]);
	// A selection in two styles: not bold as a whole; the first click makes all of it bold, the next none.
	await page.keyboard.press("Control+a");
	await expect(styleButton(page, "bold")).toHaveAttribute("aria-pressed", "false");
	await page.keyboard.press("Control+b");
	await expect(styleButton(page, "bold")).toHaveAttribute("aria-pressed", "true");
	expect((await runs(page)).every(([, style]) => style.startsWith("bold"))).toBe(true);
	await page.keyboard.press("Control+b");
	expect((await runs(page)).some(([, style]) => style.includes("bold"))).toBe(false);
	// Typed over a selection: in the style of its first letter.
	await select(page, 0, 1);
	await styleButton(page, "strikethrough").click();
	await select(page, 0, 3);
	await page.keyboard.type("xy");
	expect((await runs(page))[0]).toEqual(["xy", "strikethrough"]);
	expect(await text(page)).toBe("xynHello World!");
});

test("text has the selected color, Color 1 or Color 2, and the caret too (D-045 Am. 4)", async ({ page }) => {
	await openText(page, { box: false });
	const slot = (name) => page.getByRole("button", { name, exact: true });
	const caret = () => page.locator(EDITOR).evaluate((editor) => getComputedStyle(editor.querySelector("span")).caretColor);
	const colors = () => page.evaluate(() => [selected_colors.foreground, selected_colors.background]);
	const [red, green, blue] = ["rgb(237, 28, 36)", "rgb(34, 177, 76)", "rgb(63, 72, 204)"];
	await color(page, "Red").click();
	await slot("Color 2").click();
	await color(page, "Green").click();
	expect(await colors()).toEqual(["#ed1c24", "#22b14c"]);
	// A new text box, with Color 2 selected before it.
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await expect(page.locator(`div${EDITOR}`)).toBeFocused();
	expect(await caret()).toBe(green);
	await page.keyboard.type("ab");
	expect(await runs(page)).toEqual([["ab", green]]);
	// Selecting the other color is enough: for what is typed next...
	await slot("Color 1").click();
	await expect(page.locator(EDITOR)).toBeFocused();
	expect(await caret()).toBe(red);
	expect(await runs(page)).toEqual([["ab", green]]);
	await page.keyboard.type("cd");
	expect(await runs(page)).toEqual([["ab", green], ["cd", red]]);
	// ... and for the selected text, as one step of Undo.
	await page.keyboard.press("Control+a");
	await slot("Color 2").click();
	expect(await runs(page)).toEqual([["abcd", green]]);
	await page.keyboard.press("Control+z");
	expect(await runs(page)).toEqual([["ab", green], ["cd", red]]);
	// A color of the palette, with Color 2 selected; the right button sets the
	// other color, and leaves the text alone.
	await color(page, "Indigo").click();
	expect(await runs(page)).toEqual([["abcd", blue]]);
	expect(await caret()).toBe(blue);
	await color(page, "Black").click({ button: "right" });
	expect(await runs(page)).toEqual([["abcd", blue]]);
	expect(await colors()).toEqual(["#000000", "#3f48cc"]);
	// Background fill: the other color, or the text could not be seen.
	const background = () => page.evaluate(() => {
		const { canvas } = textbox;
		return [...canvas.ctx.getImageData(canvas.width - 5, canvas.height - 5, 1, 1).data];
	});
	// (Brave's noise in what is read from a canvas.)
	const is_near = (expected) => expect.poll(async () => Math.max(...(await background()).map((value, i) => Math.abs(value - expected[i])))).toBeLessThanOrEqual(2);
	await is_near([0, 0, 0, 0]);
	await bar(page).getByLabel("Background fill").check();
	await is_near([0, 0, 0, 255]);
	await slot("Color 1").click();
	expect(await runs(page)).toEqual([["abcd", ""]]);
	await is_near([63, 72, 204, 255]);
	// Another color for the next word: the background stays, or the words before
	// would vanish in it. Once no letter has that color, it follows.
	await page.keyboard.press("Control+End");
	await slot("Color 2").click();
	await page.keyboard.type("e");
	expect(await runs(page)).toEqual([["abcd", ""], ["e", blue]]);
	await is_near([63, 72, 204, 255]);
	await slot("Color 1").click();
	await is_near([63, 72, 204, 255]);
	await page.keyboard.press("Control+a");
	await slot("Color 2").click();
	await is_near([0, 0, 0, 255]);
	// Edit colors sets the selected color, so the text's.
	await page.locator(".just-edit-colors").click();
	const dialog = page.locator("dialog[open]");
	await dialog.getByLabel("Hex color", { exact: true }).fill("#010203");
	await dialog.getByRole("button", { name: "OK" }).click();
	expect(await runs(page)).toEqual([["abcde", "rgb(1, 2, 3)"]]);
	expect((await colors())[1]).toBe("#010203");
});

test("size, font and color of the selected text; a field is empty where it has several", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("small big");
	await select(page, 6, 9);
	// The field takes the focus; the selection stays, and stays visible.
	await sizeField(page).click();
	expect(await page.evaluate(() => [...CSS.highlights.get("just-text-selection")].map(String))).toEqual(["big"]);
	await page.keyboard.type("40");
	await page.keyboard.press("Enter");
	await expect(page.locator(EDITOR)).toBeFocused();
	expect(await page.evaluate(() => CSS.highlights.has("just-text-selection"))).toBe(false);
	expect(await runs(page)).toEqual([["small ", ""], ["big", "40"]]);
	expect(await page.evaluate(() => getSelection().toString())).toBe("big");
	// A click in the palette colors the selection; the focus and the selection stay.
	await color(page, "Red").click();
	await expect(page.locator(EDITOR)).toBeFocused();
	expect(await runs(page)).toEqual([["small ", ""], ["big", "40 rgb(237, 28, 36)"]]);
	await page.keyboard.press("Control+a");
	await expect(sizeField(page)).toHaveValue("");
	await expect(bar(page).getByLabel("Font", { exact: true })).not.toHaveValue("");
	// The caret in black text: typing goes on in black; Color 1 stays red. The
	// caret has the color of what is typed next, as in Windows 11.
	const caret = () => page.locator(EDITOR).evaluate((editor) => getComputedStyle(editor.querySelector("span")).caretColor);
	await page.keyboard.press("Control+End");
	await expect.poll(caret).toBe("rgb(237, 28, 36)");
	await page.keyboard.press("Control+Home");
	await expect.poll(caret).toBe("rgb(0, 0, 0)");
	await color(page, "Green").click();
	expect(await caret()).toBe("rgb(34, 177, 76)");
	await color(page, "Red").click();
	await page.keyboard.press("ArrowRight"); // (elsewhere, a color for what is typed next is forgotten)
	await expect.poll(caret).toBe("rgb(0, 0, 0)");
	await page.keyboard.press("Control+Home");
	await expect(sizeField(page)).toHaveValue("12");
	await page.keyboard.type("a ");
	expect((await runs(page))[0]).toEqual(["a small ", ""]);
	expect(await page.evaluate(() => selected_colors.foreground)).toBe("#ed1c24");
	// The same color again, for text of another: it counts too.
	await select(page, 0, 1);
	await color(page, "Red").click();
	expect((await runs(page))[0]).toEqual(["a", "rgb(237, 28, 36)"]);
	// From the lists.
	await page.keyboard.press("Control+a");
	await bar(page).locator(".just-size .just-combo-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: /^20$/ }).click();
	expect((await runs(page)).map(([part, style]) => [part, style.startsWith("20")])).toEqual([["a", true], [" small ", true], ["big", true]]);
	await bar(page).locator(".just-font .just-combo-more").click();
	const items = page.locator(".just-font-flyout:visible .just-flyout-item");
	const name = await items.nth(1).textContent();
	await items.nth(1).click();
	await expect(bar(page).getByLabel("Font", { exact: true })).toHaveValue(name);
	expect(await page.evaluate(() => new Set(textbox.editor.runs.map((run) => run.family)).size)).toBe(1);
	// The highest letters of a line make it higher, not the others.
	await page.keyboard.press("Control+End");
	await page.keyboard.press("Enter");
	await page.keyboard.type("second");
	await select(page, 0, 1);
	await sizeField(page).fill("60");
	await page.keyboard.press("Enter");
	const heights = await page.evaluate(() => [...document.querySelectorAll(".textbox-editor span")].map((span) => span.getClientRects()).flatMap((rects) => [...rects].map((rect) => rect.top)));
	expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(60);
});

test("undo and redo go letter by letter, over deletions, styles and alignment", async ({ page }) => {
	await openText(page);
	const undo = page.locator('.just-menu-row [data-tooltip^="Undo"]');
	const redo = page.locator('.just-menu-row [data-tooltip^="Redo"]');
	await expect(undo).toBeDisabled();
	/** What there is to see after each step. */
	const states = [[]];
	const step = async (action) => {
		await action();
		states.push(await runs(page));
	};
	for (const letter of "abc d") {
		await step(() => page.keyboard.type(letter));
	}
	await step(() => page.keyboard.press("Enter"));
	await step(() => page.keyboard.type("e"));
	await step(() => page.keyboard.press("Backspace"));
	await select(page, 0, 3);
	await step(() => page.keyboard.press("Control+b"));
	await step(() => color(page, "Red").click());
	await step(() => page.keyboard.press("Delete"));
	await page.keyboard.press("Control+End");
	await step(() => page.keyboard.press("Control+Backspace"));
	expect(new Set(states.map((state) => JSON.stringify(state))).size).toBeGreaterThan(states.length - 3);
	for (let i = states.length - 2; i >= 0; i--) {
		await page.keyboard.press("Control+z");
		expect(await runs(page), `after undo to ${i}`).toEqual(states[i]);
	}
	await page.keyboard.press("Control+z"); // nothing left: the box stays
	expect(await text(page)).toBe("");
	for (let i = 1; i < states.length; i++) {
		await page.keyboard.press(i % 2 ? "Control+y" : "Control+Shift+z");
		expect(await runs(page), `after redo to ${i}`).toEqual(states[i]);
	}
	// The buttons do the same, and leave the focus in the text.
	await undo.click();
	expect(await runs(page)).toEqual(states.at(-2));
	await expect(page.locator(EDITOR)).toBeFocused();
	await redo.click();
	expect(await runs(page)).toEqual(states.at(-1));
	await expect(redo).toBeDisabled();
	// Alignment is a step too.
	await bar(page).locator("[data-align='right']").click();
	expect(await page.evaluate(() => [text_tool_font.align, textbox.$editor.css("text-align")])).toEqual(["right", "right"]);
	await page.keyboard.press("Control+z");
	expect(await page.evaluate(() => [text_tool_font.align, textbox.$editor.css("text-align")])).toEqual(["left", "left"]);
	// Something new: no way forward any more.
	await page.keyboard.press("Control+z");
	await page.keyboard.type("z");
	await expect(redo).toBeDisabled();
});

test("text being composed is one step, in the style at the caret", async ({ page, context }) => {
	await openText(page);
	await page.keyboard.type("abba");
	await select(page, 1, 2);
	await page.keyboard.press("Control+b");
	await page.keyboard.press("ArrowRight");
	const ime = await context.newCDPSession(page);
	const compose = (typed) => ime.send("Input.imeSetComposition", { text: typed, selectionStart: typed.length, selectionEnd: typed.length });
	// "b" after a "b" and before a "b": it is the bold one's neighbor.
	await compose("b");
	expect(await runs(page)).toEqual([["a", ""], ["bb", "bold"], ["ba", ""]]);
	await compose("bé");
	await ime.send("Input.insertText", { text: "bé" });
	expect(await runs(page)).toEqual([["a", ""], ["bbé", "bold"], ["ba", ""]]);
	await page.keyboard.type("!");
	expect(await runs(page)).toEqual([["a", ""], ["bbé!", "bold"], ["ba", ""]]);
	await page.keyboard.press("Control+z");
	await page.keyboard.press("Control+z");
	expect(await runs(page)).toEqual([["a", ""], ["b", "bold"], ["ba", ""]]);
	// Emoji share a half of their character: it is never cut.
	await page.keyboard.insertText("😀");
	await page.keyboard.press("Shift+ArrowLeft");
	await compose("😁");
	await ime.send("Input.insertText", { text: "😁" });
	expect(await text(page)).toBe("ab😁ba");
	expect(await page.evaluate(() => textbox.editor.runs.every((run) => run.text.isWellFormed()))).toBe(true);
});

test("formatted text is pasted with its styles, and with nothing else", async ({ page }) => {
	await openText(page);
	// (Once the fonts are listed: the mark is set when the list opens.)
	const checked = page.locator(".just-font-flyout .just-flyout-item[aria-checked='true']");
	const more = bar(page).locator(".just-font .just-combo-more");
	await expect(async () => {
		await more.click();
		const listed = await checked.count();
		await more.click(); // (closes it)
		expect(listed).toBe(1);
	}).toPass();
	const font = await checked.textContent();
	await page.locator(EDITOR).focus();
	await page.keyboard.type("[]");
	await page.keyboard.press("ArrowLeft");
	await paste(page, { "text/plain": "x",
		"text/html": `<html><head><title>No</title><style>b { color: red }</style></head><body>
		<!--StartFragment--><h2 class="a">Title</h2>
		<p style="color: #00f">one  <b>two</b> <i>three</i><br>four <u>five <s>six</s></u></p>
		<p><font color="#ff0000" face="No Such Font, ${font}" size="5">red</font>&nbsp;&nbsp;<span style="font-weight: 700; font-size: 32px">32px</span></p>
		<pre>  a
b</pre><script>document.title = "ran"</script><span hidden>hidden</span><!--EndFragment--></body></html>` });
	expect(await text(page)).toBe("[Title\none two three\nfour five six\nred  32px\n  a\nb]");
	expect((await runs(page)).map(([part, style]) => [part.trim(), style]).filter(([part]) => part)).toEqual([
		["[", ""], ["Title", "bold"], ["one", "rgb(0, 0, 255)"], ["two", "bold rgb(0, 0, 255)"], ["three", "italic rgb(0, 0, 255)"],
		["four", "rgb(0, 0, 255)"], ["five", "underline rgb(0, 0, 255)"], ["six", "underline strikethrough rgb(0, 0, 255)"],
		["red", "18 rgb(255, 0, 0)"], ["32px", "bold 24"], ["a\nb]", ""],
	]);
	expect(await page.evaluate(() => new Set(textbox.editor.runs.map((run) => run.family)).size)).toBe(1);
	await page.keyboard.press("Control+z"); // one step
	expect(await text(page)).toBe("[]");
	// Sizes stay within Windows 11 Paint's; no HTML: the style at the caret.
	await paste(page, { "text/html": "<b style='font-size: 1pt'>tiny</b><b style='font-size: 9999pt'>huge</b>" });
	expect((await runs(page)).map(([, style]) => style)).toEqual(["", "bold 5", "bold 1638", ""]);
	await page.keyboard.press("Control+z");
	await page.keyboard.press("Control+b");
	await paste(page, { "text/plain": "plain\r\ntext\u0000\u001b" });
	expect(await runs(page)).toEqual([["[", ""], ["plain\ntext", "bold"], ["]", ""]]);
});

test("nothing in pasted HTML runs or loads", async ({ page }) => {
	await openText(page);
	const requests = [];
	page.on("request", (request) => { requests.push(request.url()); });
	const reports = await page.evaluateHandle(() => {
		const reports = [];
		document.addEventListener("securitypolicyviolation", (event) => { reports.push(event.violatedDirective); });
		return reports;
	});
	await paste(page, { "text/html": `
		<img src="/tracker.png" onerror="window.hacked = 1"><img src="https://example.com/a.png">
		<link rel="stylesheet" href="/evil.css"><style>@import "/evil2.css"; * { background: url(/evil3.png) }</style>
		<b style="background: url(/evil4.png); background-image: url(https://example.com/b.png); font-family: 'x', url(/evil5.woff)" onclick="window.hacked = 1">safe</b>
		<script>window.hacked = 1</script><svg onload="window.hacked = 1"><text>svg</text><image href="/evil6.png"/></svg>
		<iframe src="/evil.html"></iframe><video src="/evil.mp4" poster="/evil7.png"></video><object data="/evil.swf"></object>
		<a href="javascript:window.hacked = 1" ping="/evil8">link</a><math><mi href="/evil9">m</mi></math>
		<meta http-equiv="refresh" content="0; url=/evil10"><base href="https://example.com/">` });
	await page.waitForTimeout(500);
	expect(await text(page)).toMatch(/^safe\s*link\s*$/);
	expect(await page.evaluate(() => window.hacked)).toBe(undefined);
	const elements = await page.evaluate(() => [...document.querySelectorAll(".textbox-editor *")].map((element) => `${element.localName} ${element.getAttributeNames()} ${/url|evil/.test(element.outerHTML)}`));
	expect(new Set(elements)).toEqual(new Set(["span style false"]));
	expect(await reports.jsonValue()).toEqual([]);
	expect(requests.filter((url) => !url.startsWith("data:") && !url.endsWith("/src/autosave-worker.js"))).toEqual([]);
});

test("copy, cut and paste between text boxes keep the styles; so does Edit > Paste", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openText(page);
	await page.keyboard.type("one  two\nthree");
	await select(page, 5, 11);
	await page.keyboard.press("Control+b");
	await page.keyboard.press("Control+x");
	expect(await runs(page)).toEqual([["one  ree", ""]]);
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("two\nth");
	await page.keyboard.press("Control+End");
	await page.keyboard.press("Control+v");
	expect(await runs(page)).toEqual([["one  ree", ""], ["two\nth", "bold"]]);
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Control+c");
	// Another box.
	await clickOnCanvas(page, [0.9, 0.9]);
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	expect(await text(page)).toBe("");
	await page.locator(".just-menu-row .menu-button", { hasText: "Edit" }).click();
	await page.locator(".menu-popup:visible .menu-item[aria-label='Paste']").click();
	await expect.poll(() => runs(page)).toEqual([["one  ree", ""], ["two\nth", "bold"]]);
});

test("selected text can be dragged to another place", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("one two three ");
	await select(page, 4, 8);
	await page.keyboard.press("Control+b");
	/** The middle of a letter, on the screen. */
	const at = (number) => page.evaluate((number) => {
		for (const span of document.querySelectorAll(".textbox-editor span")) {
			if (number < span.textContent.length) {
				const range = document.createRange();
				range.setStart(span.firstChild, number);
				range.setEnd(span.firstChild, number + 1);
				const { left, top, height } = range.getBoundingClientRect();
				return { x: left + 1, y: top + height / 2 };
			}
			number -= span.textContent.length;
		}
	}, number);
	const drag = async (from, to) => {
		await page.mouse.move(from.x + 3, from.y);
		await page.mouse.down();
		await page.mouse.move((from.x + to.x) / 2, to.y, { steps: 5 });
		await page.mouse.move(to.x, to.y, { steps: 5 });
		await page.mouse.up();
	};
	await drag(await at(5), await at(0));
	expect(await runs(page)).toEqual([["two ", "bold"], ["one three ", ""]]);
	await page.keyboard.press("Control+z");
	expect(await runs(page)).toEqual([["one ", ""], ["two ", "bold"], ["three ", ""]]);
	await drag(await at(5), await at(13));
	expect(await runs(page)).toEqual([["one three", ""], ["two ", "bold"], [" ", ""]]);
});

for (const [zoom, scale] of [[1, 1], [1.3, 1], [1, 1.25]]) {
	test.describe(`at ${zoom * 100} %, a screen of ${scale * 100} %`, () => {
		test.use({ deviceScaleFactor: scale });
		test("the picture gets what the editor shows", async ({ page }) => {
			await openText(page, { box: false });
			await page.evaluate(async (zoom) => { (await import("/src/functions.js")).set_magnification(zoom); }, zoom);
			await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
			await page.keyboard.type("Mixed sizes and a word that has to go to the next line, wrapped\n\nlast");
			for (const [from, to, size, style] of [[0, 5, 30, "bold"], [6, 11, 9, "underline"], [16, 22, 44, "italic"], [30, 38, 20, "strikethrough"]]) {
				await select(page, from, to);
				await sizeField(page).fill(String(size));
				await page.keyboard.press("Enter");
				await styleButton(page, style).click();
			}
			await color(page, "Red").click();
			await page.keyboard.press("Control+Home");
			await page.waitForTimeout(300);
			/** The pieces of the lines, by their place. */
			const places = await page.evaluate(() => {
				/** @param {HTMLElement} root */
				const measure = (root) => {
					const { left, top } = root.getBoundingClientRect();
					const [scale] = [root.getBoundingClientRect().width / root.offsetWidth];
					return [...root.querySelectorAll("span")].flatMap((span) => [...span.getClientRects()]
						.map((rect) => [rect.left - left, rect.top - top, rect.width, rect.height].map((value) => Math.round(value / scale * 10) / 10)));
				};
				return measure(textbox.$editor[0]);
			});
			expect(places.length).toBeGreaterThan(8);
			// Every line of the editor has ink where the drawn text has it.
			const differences = await page.evaluate(async () => {
				const editor = textbox.$editor[0];
				const { width, height } = textbox.canvas;
				// The editor itself, drawn: its own HTML, without what makes it invisible.
				const copy = editor.cloneNode(true);
				copy.style.transform = "none";
				copy.removeAttribute("class");
				copy.removeAttribute("contenteditable");
				const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="${width}" height="${height}">${new XMLSerializer().serializeToString(copy)}</foreignObject></svg>`;
				const image = new Image();
				image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
				await image.decode();
				const canvas = new OffscreenCanvas(width, height);
				const ctx = canvas.getContext("2d");
				ctx.drawImage(image, 0, 0);
				const a = ctx.getImageData(0, 0, width, height).data;
				const b = textbox.canvas.getContext("2d").getImageData(0, 0, width, height).data;
				let ink = 0;
				let different = 0;
				for (let i = 3; i < a.length; i += 4) {
					ink += a[i] > 128 ? 1 : 0;
					different += Math.abs(a[i] - b[i]) > 8 ? 1 : 0;
				}
				return { ink: ink > 500, different };
			});
			expect(differences).toEqual({ ink: true, different: 0 });
			// The letters under the pointer are the letters on the canvas: the boxes the page
			// lays out, against the drawn ink (nothing outside of them).
			const outside = await page.evaluate(() => {
				const { canvas } = textbox;
				const editor = textbox.$editor[0].getBoundingClientRect();
				const zoom = editor.width / canvas.width;
				const boxes = [...textbox.$editor[0].querySelectorAll("span")].flatMap((span) => [...span.getClientRects()])
					.map((rect) => [(rect.left - editor.left) / zoom - 3, (rect.top - editor.top) / zoom - 3, (rect.right - editor.left) / zoom + 6, (rect.bottom - editor.top) / zoom + 3]);
				const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
				let count = 0;
				for (let i = 3; i < data.length; i += 4) {
					const x = (i >> 2) % canvas.width;
					const y = (i >> 2) / canvas.width | 0;
					if (data[i] > 128 && !boxes.some(([x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2)) {
						count++;
					}
				}
				return count;
			});
			expect(outside).toBe(0);
			// And the picture gets it, at the same place.
			const drawn = await page.evaluate(() => {
				window.box = { x: textbox.x, y: textbox.y, width: textbox.canvas.width, height: textbox.canvas.height };
				window.drawn = textbox.canvas.getContext("2d").getImageData(0, 0, window.box.width, window.box.height).data;
				return window.box;
			});
			expect(drawn.width).toBeGreaterThan(100);
			await page.keyboard.press("Control+Space");
			await expect.poll(() => page.evaluate(() => textbox === null)).toBe(true);
			expect(await page.evaluate(() => {
				const { x, y, width, height } = window.box;
				const picture = main_canvas.getContext("2d").getImageData(x, y, width, height).data;
				let wrong = 0;
				for (let i = 0; i < picture.length; i += 4) {
					const alpha = window.drawn[i + 3] / 255;
					if (Math.abs(picture[i + 1] - (window.drawn[i + 1] * alpha + 255 * (1 - alpha))) > 4) {
						wrong++;
					}
				}
				return wrong;
			})).toBe(0);
		});
	});
}

test("the mouse selects; typing keeps the caret in view", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("one two three");
	await page.keyboard.press("Enter");
	await page.keyboard.type("four");
	const line = await page.locator(`${EDITOR} span`).first().boundingBox();
	await page.mouse.dblclick(line.x + 35, line.y + 10);
	expect(await page.evaluate(() => getSelection().toString())).toBe("two");
	await styleButton(page, "bold").click();
	expect(await runs(page)).toEqual([["one ", ""], ["two", "bold"], [" three\nfour", ""]]);
	await page.mouse.move(line.x + 1, line.y + 10);
	await page.mouse.down();
	await page.mouse.move(line.x + 200, line.y + 30, { steps: 4 });
	await page.mouse.up();
	await styleButton(page, "italic").click();
	expect((await runs(page)).every(([, style]) => style.includes("italic"))).toBe(true);
	// A click: the caret, where the pointer is, also from the size field.
	await sizeField(page).click();
	await page.mouse.click(line.x + 1, line.y + 10);
	await page.keyboard.type("0");
	expect(await text(page)).toBe("0one two three\nfour");
	// 800 %: the text goes on beyond the view, line by line.
	await page.evaluate(async () => { (await import("/src/functions.js")).set_magnification(8); });
	await page.keyboard.press("Control+End");
	for (let i = 0; i < 6; i++) {
		await page.keyboard.press("Enter");
		await page.keyboard.type(i % 2 ? "" : "a line");
		const caret = await page.evaluate(() => {
			const range = getSelection().getRangeAt(0);
			const { left, right, top, bottom } = range.getClientRects()[0] ?? document.querySelector(".textbox-editor br").getBoundingClientRect();
			const view = document.querySelector(".canvas-area").getBoundingClientRect();
			return left >= view.left && right <= view.right && top >= view.top && bottom <= view.bottom;
		});
		expect(caret, `line ${i}`).toBe(true);
	}
});

test("a finished text comes back by undo with its styles; it can be changed on", async ({ page }) => {
	await openText(page);
	const blank = await canvasSample(page);
	await page.keyboard.type("Hello World");
	await select(page, 0, 5);
	await page.keyboard.press("Control+b");
	await page.waitForTimeout(200);
	await clickOnCanvas(page, [0.9, 0.9]);
	expect(await page.evaluate(() => textbox)).toBe(null);
	// WHY through the history: undo skips the step with the open box ("soft").
	await page.evaluate(async () => {
		const { go_to_history_node } = await import("/src/functions.js");
		go_to_history_node(undos.findLast((node) => node.textbox_text));
	});
	expect(await runs(page)).toEqual([["Hello", "bold"], [" World", ""]]);
	expect(maxDifference(await canvasSample(page), blank)).toBeLessThanOrEqual(2);
	// The caret is at its end: typing goes on as the text there.
	await expect(page.locator(EDITOR)).toBeFocused();
	await page.keyboard.type("!");
	expect(await runs(page)).toEqual([["Hello", "bold"], [" World!", ""]]);
});

test("a change to a Win98 theme puts the text on the picture; from there it comes with its text", async ({ page }) => {
	await openText(page);
	const blank = await canvasSample(page);
	await page.keyboard.type("Hello World");
	await page.keyboard.press("Control+a");
	await sizeField(page).fill("40");
	await page.keyboard.press("Enter");
	await page.waitForTimeout(200);
	await setTheme(page, "classic.css");
	await expect(page.locator(".tool.selected")).toBeVisible();
	expect(await page.evaluate(() => textbox)).toBe(null);
	expect(maxDifference(await canvasSample(page), blank)).toBeGreaterThan(100);
	await page.evaluate(async () => { (await import("/src/functions.js")).undo(); });
	expect(maxDifference(await canvasSample(page), blank)).toBeLessThanOrEqual(2);
	// The Win98 UI types in a textarea, in one style.
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await expect(page.locator(`textarea${EDITOR}`)).toBeFocused();
	await page.keyboard.type("Win98");
	expect(await page.locator("[contenteditable]").count()).toBe(0);
	await setTheme(page, "just-light.css");
	await expect(page.locator(`div${EDITOR}`)).toHaveCount(1);
	expect(await runs(page)).toEqual([["Win98", "40"]]);
	await page.locator(EDITOR).focus();
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Control+u");
	expect(await runs(page)).toEqual([["Win98", "underline 40"]]);
});

test("a box opened before the editor has loaded gets it in place", async ({ page }) => {
	let release;
	const held = new Promise((resolve) => { release = resolve; });
	await page.route("**/just-text-editor.js", async (route) => {
		await held;
		await route.continue();
	});
	await page.addInitScript(() => {
		localStorage["jspaint theme"] = "just-light.css";
		localStorage["jspaint just animations"] = "off";
	});
	await page.goto("/");
	await page.waitForFunction(() => document.readyState === "complete" && document.querySelector(".just-toolbar"));
	await page.keyboard.press("t");
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await expect(page.locator(`textarea${EDITOR}`)).toBeFocused();
	await page.keyboard.type("early");
	release();
	await expect(page.locator(`div${EDITOR}`)).toBeFocused();
	await page.keyboard.type(" bird");
	expect(await runs(page)).toEqual([["early bird", ""]]);
	await expect(page.locator(EDITOR)).toHaveCount(1);
	await page.keyboard.press("Escape");
	expect(await page.evaluate(() => textbox)).toBe(null);
});

// Found in the code review of E7.
test("undo and alignment while a word is being composed", async ({ page, context }) => {
	await openText(page);
	const ime = await context.newCDPSession(page);
	const compose = (typed) => ime.send("Input.imeSetComposition", { text: typed, selectionStart: typed.length, selectionEnd: typed.length });
	const undo = page.locator('.just-menu-row [data-tooltip^="Undo"]');
	// (Something on the picture to undo: it must not be what goes.)
	await page.keyboard.press("Escape");
	await page.keyboard.press("p");
	await dragOnCanvas(page, [0.1, 0.8], [0.3, 0.9]);
	const steps = await page.evaluate(() => undos.length);
	await page.keyboard.press("t");
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await compose("hello");
	await undo.click();
	expect(await text(page)).toBe("");
	expect(await page.evaluate(() => undos.length)).toBe(steps);
	await expect(page.locator(EDITOR)).toBeFocused();
	await page.keyboard.type("a");
	await compose("bc");
	await bar(page).locator("[data-align='right']").click();
	expect([await text(page), await page.evaluate(() => text_tool_font.align)]).toEqual(["abc", "right"]);
	await page.keyboard.press("Control+z");
	expect([await text(page), await page.evaluate(() => text_tool_font.align)]).toEqual(["abc", "left"]);
	await page.keyboard.press("Control+z");
	expect(await text(page)).toBe("a");
	await page.keyboard.press("Control+z");
	expect(await text(page)).toBe("");
});

test("text dragged in from elsewhere, after text was moved in the box", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("one two three");
	await select(page, 4, 7);
	const word = await page.evaluate(() => {
		const { left, top, width, height } = getSelection().getRangeAt(0).getBoundingClientRect();
		return { x: left + width / 2, y: top + height / 2, left: left - 20 };
	});
	await page.mouse.move(word.x, word.y);
	await page.mouse.down();
	await page.mouse.move(word.x - 10, word.y, { steps: 3 });
	await page.mouse.move(word.left + 5, word.y, { steps: 5 });
	await page.mouse.up();
	const moved = await text(page);
	expect(moved).not.toBe("one two three");
	await page.evaluate(({ x, y }) => {
		const dataTransfer = new DataTransfer();
		dataTransfer.setData("text/plain", "NEW");
		document.querySelector(".textbox-editor").dispatchEvent(new DragEvent("drop", { dataTransfer, clientX: x, clientY: y, bubbles: true, cancelable: true }));
	}, word);
	const after = await text(page);
	expect(after).toContain("NEW");
	expect(after.replace("NEW", "")).toBe(moved);
});

test("pasted: a font tag without a size, plain text in underlined, tables, a font not listed yet", async ({ page }) => {
	await openText(page);
	await paste(page, { "text/html": '<font color="#ff0000">red</font>' });
	expect(await runs(page)).toEqual([["red", "rgb(255, 0, 0)"]]);
	await page.keyboard.press("Control+a");
	await page.keyboard.press("Control+u");
	await page.keyboard.press("Control+b");
	await page.keyboard.press("End");
	await paste(page, { "text/html": '<span style="text-decoration: none">plain</span>' });
	expect((await runs(page)).map(([part, style]) => [part, style.replace(/ ?rgb.*/, "")])).toEqual([["red", "bold underline"], ["plain", ""]]);
	await page.keyboard.press("Control+a");
	await paste(page, { "text/html": `<table>
		<tr> <td><p>a</p></td> <td><p>b</p><p>c</p></td> </tr>
		<tr> <td>d</td> <td></td> </tr>
		<tr><td> e </td><td>f</td></tr></table>after` });
	expect((await text(page)).split("\n").map((line) => line.trimEnd())).toEqual(["a\tb", "c", "d", "e \tf", "after"]);
});

test("a font pasted before the fonts are listed", async ({ page }) => {
	// WHY held: the list takes a moment, or waits for a permission.
	await page.addInitScript(() => { window.queryLocalFonts = () => new Promise(() => { }); });
	await openText(page);
	await paste(page, { "text/html": '<span style="font-family: \'No Such Font\', \'Liberation Mono\', monospace">mono</span><span style="font-family: \'No Such Font\'">none</span>' });
	expect(await page.evaluate(() => textbox.editor.runs.map((run) => [run.text, run.family]))).toEqual([["mono", '"Liberation Mono"'], ["none", '"Arial"']]);
});

test("a color from the folded Colors group leaves the focus in the text", async ({ page }) => {
	await page.setViewportSize({ width: 740, height: 700 });
	await openText(page);
	await page.keyboard.type("abc");
	await page.keyboard.press("Control+a");
	await page.locator(".just-group-colors .just-group-collapsed").click();
	await page.locator('.just-group-flyout .just-color[data-tooltip="Red"]').click();
	expect(await runs(page)).toEqual([["abc", "rgb(237, 28, 36)"]]);
	await expect(page.locator(EDITOR)).toBeFocused();
	await page.keyboard.press("End");
	await page.keyboard.type("d");
	expect(await text(page)).toBe("abcd");
});

test("a click into the text with a new size still in the field", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("one two three");
	await select(page, 4, 7);
	const line = await page.locator(`${EDITOR} span`).first().boundingBox();
	await sizeField(page).click();
	await page.keyboard.type("16");
	await page.mouse.click(line.x + 1, line.y + 12);
	expect(await runs(page)).toEqual([["one ", ""], ["two", "16"], [" three", ""]]);
	// (The caret is put there right after the press; no hand types faster.)
	await page.waitForFunction((editor) => document.querySelector(editor).contains(getSelection().anchorNode), EDITOR);
	await page.keyboard.type("0");
	expect(await text(page)).toBe("0one two three");
});

// Code review before 2.0.0: ways to lose the caret, or a size that was typed.
test("typing goes on after a zoom button, and after the box is moved or resized", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("abc");
	await page.locator('.just-status-bar [data-tooltip^="Zoom in"]').click();
	await page.keyboard.type("def");
	expect(await text(page)).toBe("abcdef");
	const box = await page.locator(".textbox").boundingBox();
	await page.mouse.move(box.x + box.width / 2, box.y + 1);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 20, box.y + 21, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.type("better");
	expect(await text(page)).toBe("abcdefbetter");
	const handle = await page.locator(".textbox .handle").last().boundingBox();
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
	await page.mouse.down();
	await page.mouse.move(handle.x + 30, handle.y + 30, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.type("!");
	expect(await text(page)).toBe("abcdefbetter!");
});

test("a size that was typed counts also without Enter, before a click on the picture", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("Hello");
	await page.keyboard.press("Control+a");
	await sizeField(page).click();
	await page.keyboard.type("4");
	expect((await runs(page))[0][1]).toBe(""); // (too small: not yet)
	await page.keyboard.type("0");
	expect(await runs(page)).toEqual([["Hello", "40"]]);
});

test("vertical writing of the Win98 Fonts window is not used in Just, which cannot turn it off", async ({ page }) => {
	await openText(page, { box: false });
	await page.evaluate(() => { text_tool_font.vertical = true; });
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	expect(await page.evaluate(() => textbox.$editor.css("writing-mode"))).toBe("horizontal-tb");
});

/** Whether anything is drawn on the picture itself. */
const has_ink = (page) => page.evaluate(() => main_ctx.getImageData(0, 0, main_canvas.width, main_canvas.height).data.some((value, i) => i % 4 < 3 && value < 128));

test("the text in an open box is in the autosave: a reload keeps it, and it does not count as saved", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("Hello");
	// (Not the blank one from the start.)
	await expect.poll(() => page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const { make_canvas } = await import("/src/helpers.js");
		const blob = (await autosave_store.get(location.hash.replace("#local:", "image#")))?.image;
		const { ctx, width, height } = make_canvas(blob ? await createImageBitmap(blob) : main_canvas);
		return ctx.getImageData(0, 0, width, height).data.some((value, i) => i % 4 < 3 && value < 128);
	}), { timeout: 15000 }).toBe(true);
	await page.reload();
	await expect.poll(() => has_ink(page)).toBe(true);
	// Typed again, now File > New asks.
	await page.keyboard.press("t");
	await dragOnCanvas(page, [0.1, 0.6], [0.7, 0.9]);
	await page.keyboard.type("again");
	await page.evaluate(() => { document.activeElement.blur(); });
	await page.evaluate(async () => { (await import("/src/functions.js")).are_you_sure(() => { }); });
	await expect(page.locator(".window, dialog[open]")).toHaveCount(1);
});

test("Redo and History do not throw typed text away", async ({ page }) => {
	await openText(page, { box: false });
	await page.evaluate(async () => {
		const { undo, undoable } = await import("/src/functions.js");
		undoable({ name: "Line" }, () => { main_ctx.fillRect(400, 300, 30, 5); });
		undo();
	});
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await page.keyboard.type("abc");
	await expect(page.locator('.just-menu-row [data-tooltip^="Redo"]')).toBeDisabled();
	// A step in the History window: the text becomes a step of its own first.
	await page.evaluate(async () => {
		const { go_to_history_node } = await import("/src/functions.js");
		go_to_history_node(redos[0]);
	});
	await expect(page.locator(".textbox")).toHaveCount(0);
	expect(await page.evaluate(() => [current_history_node.name, current_history_node.parent.futures.map(({ name }) => name)])).toEqual(["Line", ["Line", "Text"]]);
});

test("letters go on with the text when the focus went to the gray area", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("al");
	await page.evaluate(() => { document.activeElement.blur(); });
	await page.keyboard.type("phabet");
	expect(await text(page)).toBe("alphabet");
	expect(await page.evaluate(() => selected_tool.id)).toBe("TOOL_TEXT");
});

test("a pasted table keeps its rows where cells are empty", async ({ page }) => {
	await openText(page);
	const tables = [[["a", "", "1"], ["", "b", "2"], ["", "", "3"], ["c", "d", ""]], [["a"], [""], ["b"]]];
	for (const [rows, empty] of tables.flatMap((rows) => [[rows, ""], [rows, "<br>"]])) {
		await page.keyboard.press("Control+a");
		await page.keyboard.press("Delete");
		await paste(page, { "text/html": `<table>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell || empty}</td>`).join("")}</tr>`).join("\n")}</table>` });
		expect(await text(page), empty).toBe(rows.map((row) => row.join("\t")).join("\n"));
	}
});

test("Win98: a control character in pasted text does not take the whole text away", async ({ page }) => {
	await openText(page, { box: false });
	await setTheme(page, "classic.css");
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await expect(page.locator(`textarea${EDITOR}`)).toBeFocused();
	await page.evaluate(() => { document.execCommand("insertText", false, "Page one\fPage two"); });
	await page.waitForTimeout(300);
	await page.keyboard.press("Escape");
	await expect.poll(() => has_ink(page)).toBe(true);
});

test("Space presses the button that Tab reached, also with an open text box", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("ab");
	await styleButton(page, "bold").focus();
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.press("Tab");
	await expect(styleButton(page, "bold")).toBeFocused();
	await page.keyboard.press("Space");
	await expect(styleButton(page, "bold")).toHaveAttribute("aria-pressed", "true");
	expect(await text(page)).toBe("ab");
});

test("Win98: another font size alone is in the autosave; Edit > Undo takes the text and leaves the stroke before it", async ({ page }) => {
	await openText(page, { box: false });
	await setTheme(page, "classic.css");
	await page.evaluate(async () => {
		(await import("/src/functions.js")).undoable({ name: "Line" }, () => {
			main_ctx.fillStyle = "black";
			main_ctx.fillRect(5, 5, 30, 5); // (in the corner: the box covers what is under it, and stands elsewhere while the theme settles)
		});
	});
	await dragOnCanvas(page, [0.1, 0.1], [0.7, 0.5]);
	await page.keyboard.type("Hello");
	const stored_ink = () => page.evaluate(async () => {
		const { autosave_store } = await import("/src/storage.js");
		const { make_canvas } = await import("/src/helpers.js");
		const blob = (await autosave_store.get(location.hash.replace("#local:", "image#")))?.image;
		const { ctx, width, height } = make_canvas(blob ? await createImageBitmap(blob) : main_canvas);
		return ctx.getImageData(0, 0, width, height).data.filter((value, i) => i % 4 === 0 && value < 128).length;
	});
	await expect.poll(stored_ink, { timeout: 15000 }).toBeGreaterThan(170);
	const small = await stored_ink();
	await page.evaluate(() => {
		text_tool_font.size = 40;
		$(window).trigger("option-changed");
		document.dispatchEvent(new Event("visibilitychange")); // (as when the window is left)
		$(window).trigger("pointerup");
	});
	await expect.poll(stored_ink, { timeout: 15000 }).toBeGreaterThan(small * 1.5);
	await page.evaluate(async () => { (await import("/src/functions.js")).undo(); });
	expect(await page.evaluate(() => [textbox, undos.length, main_ctx.getImageData(15, 7, 1, 1).data[0] < 9])).toEqual([null, 1, true]);
});

// #region Quick and small (D-085)
/** Letters faster than any keyboard: all in one go, as the browser tells about them. */
const type_at_once = (page, text) => page.evaluate((text) => {
	for (const data of text) {
		textbox.$editor[0].dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data, bubbles: true, cancelable: true }));
	}
}, text);

test("a size that is typed is one step of undo, also over the sizes on the way", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("Hello");
	await page.keyboard.press("Control+a");
	await sizeField(page).click();
	await page.keyboard.type("163"); // (16, then 163)
	await page.keyboard.press("Enter");
	expect(await runs(page)).toEqual([["Hello", "163"]]);
	// Another visit to the field, and a button between: steps of their own.
	await sizeField(page).click();
	await page.keyboard.type("20");
	await styleButton(page, "bold").click();
	await sizeField(page).click();
	await page.keyboard.type("36");
	await page.keyboard.press("Enter");
	const sizes = [];
	for (let i = 0; i < 4; i++) {
		sizes.push((await runs(page))[0][1]);
		await page.keyboard.press("Control+z");
	}
	expect(sizes).toEqual(["bold 36", "bold 20", "20", "163"]);
	expect(await runs(page)).toEqual([["Hello", ""]]);
	await page.keyboard.press("Control+y");
	expect(await runs(page)).toEqual([["Hello", "163"]]);
});

test("giant letters: the canvas is no bigger than the picture, which gets what is over it", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("Big");
	await page.keyboard.press("Control+a");
	await sizeField(page).fill("1638");
	await page.keyboard.press("Enter");
	const box = () => page.evaluate(() => ({ late: Boolean(textbox.late_image), height: textbox.height, pixels: textbox.canvas.width * textbox.canvas.height }));
	await expect.poll(async () => (await box()).late).toBe(false);
	await page.waitForTimeout(100);
	const { height, pixels } = await box();
	expect(height).toBeGreaterThan(2000);
	expect(pixels).toBeLessThanOrEqual(await page.evaluate(() => main_canvas.width * main_canvas.height));
	// Moved over the left and the top edge: the part that is there now, against the whole text drawn at once.
	const wrong = await page.evaluate(async () => {
		const { deselect } = await import("/src/functions.js");
		Object.assign(textbox, { x: -150, y: -900 });
		textbox.position();
		const expected = new OffscreenCanvas(main_canvas.width, main_canvas.height).getContext("2d");
		expected.drawImage(main_canvas, 0, 0);
		expected.drawImage(textbox.image, -150, -900);
		deselect();
		const { width, height } = main_canvas;
		const a = main_canvas.getContext("2d").getImageData(0, 0, width, height).data;
		const b = expected.getImageData(0, 0, width, height).data;
		let dark = 0;
		let different = 0;
		for (let i = 0; i < a.length; i += 4) {
			dark += a[i] < 128 ? 1 : 0;
			different += Math.abs(a[i] - b[i]) > 8 ? 1 : 0;
		}
		return { dark: dark > 1000, different };
	});
	expect(wrong).toEqual({ dark: true, different: 0 });
});

test("a text higher than a canvas can be (65535 px) gets on the picture", async ({ page }) => {
	await openText(page);
	await page.evaluate(() => { text_tool_font.size = 72; });
	await page.evaluate(() => { document.execCommand("insertText", false, "Wide words ".repeat(700)); });
	await page.evaluate(() => { textbox.editor.apply({ size: 72 }); });
	await page.keyboard.press("Control+a");
	await sizeField(page).fill("172");
	await page.keyboard.press("Enter");
	await expect.poll(() => page.evaluate(() => textbox.height > 65535 && !textbox.late_image), { timeout: 15_000 }).toBe(true);
	await page.keyboard.press("Control+Space");
	expect(await page.evaluate(() => main_canvas.getContext("2d").getImageData(0, 0, main_canvas.width, main_canvas.height).data.filter((value, i) => i % 4 === 0 && value < 128).length)).toBeGreaterThan(1000);
});

test("letters that come at once are drawn together, all of them; pieces that stay are not made anew", async ({ page }) => {
	await openText(page);
	await page.keyboard.type("one two");
	await select(page, 0, 3);
	await styleButton(page, "bold").click();
	await page.keyboard.press("Control+End");
	await expect.poll(() => page.evaluate(() => !textbox.late_image)).toBe(true);
	await page.evaluate(() => {
		[window.first] = textbox.$editor[0].children;
		window.images = 0;
		const { set } = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
		Object.defineProperty(HTMLImageElement.prototype, "src", {
			set(value) {
				window.images += value.startsWith("data:image/svg") ? 1 : 0;
				set.call(this, value);
			},
		});
	});
	await type_at_once(page, "three four five six");
	await expect.poll(() => page.evaluate(() => !textbox.late_image)).toBe(true);
	const { images, same } = await page.evaluate(() => ({ images: window.images, same: textbox.$editor[0].children[0] === window.first }));
	expect(await text(page)).toBe("one twothree four five six");
	expect(images).toBeLessThanOrEqual(3);
	expect(same).toBe(true);
	// What is drawn is the whole text.
	const drawn = await page.evaluate(() => decodeURIComponent(textbox.image.src).replace(/<[^>]*>/g, "").replace(/^data:[^,]*,/, ""));
	expect(drawn).toBe("one twothree four five six");
});

test("put down at once after the last letter: all letters are on the picture", async ({ page }) => {
	await openText(page);
	const missing = await page.evaluate(async () => {
		const { deselect } = await import("/src/functions.js");
		for (const data of "MMMMMMMMMM") {
			textbox.$editor[0].dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data, bubbles: true, cancelable: true }));
		}
		const { x, y, width, height } = textbox;
		const [last] = [...textbox.$editor[0].children].at(-1).getClientRects();
		const right = Math.round(last.right - textbox.$editor[0].getBoundingClientRect().left);
		deselect();
		await new Promise((done) => { setTimeout(done, 500); });
		const { data } = main_ctx.getImageData(x, y, width, Math.min(height, 40));
		let ink = 0;
		for (let i = 0; i < data.length; i += 4) {
			ink = data[i] < 128 ? Math.max(ink, (i / 4) % width) : ink;
		}
		return right - ink;
	});
	expect(missing).toBeLessThan(6);
	expect(await page.evaluate(() => undos.length)).toBe(2);
});
// #endregion
