// The Just UI in Polish (D-068), and the setting that changes the language.
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test, expect } from "./fixtures.js";
import { openApp, openJust } from "./helpers.js";

/** Texts that are the same in both languages: names, numbers with units, keys, formats. */
const SAME = /^(OK|RGB|HSV|Marker|JuStPaint.*|\u{1F12F}.*|English|Polski|#.*|[\d.,×x %°:/-]*(px|DPI|B|KB)?|(Ctrl|Alt|Shift)\+.*|F\d+|Delete|[A-Za-z]|.*\.\w{3,4}\)?)$/u;
/** Labels for screen readers in the windowing library (vendor/os-gui), and of the canvas's invisible button. */
const LIBRARY = ["Close window", "Application Menu", "Canvas"];

/** All texts in an element, hidden ones too: shown, in a tooltip or for a screen reader. */
const texts_in = (page, selector) => page.evaluate((selector) => {
	const texts = [];
	for (const root of document.querySelectorAll(selector)) {
		for (const element of [root, ...root.querySelectorAll("*")]) {
			if (element.closest(".news-entry, .just-news-version, script, style")) {
				continue; // (Project News is in English only: D-068)
			}
			for (const node of element.childNodes) {
				texts.push(node.nodeType === Node.TEXT_NODE ? node.nodeValue : "");
			}
			texts.push(element.getAttribute("aria-label"), element.dataset?.tooltip, element.getAttribute("title"), element.getAttribute("placeholder"));
		}
	}
	return [...new Set(texts.map((text) => (text ?? "").trim()).filter(Boolean))];
}, selector);

/**
 * Goes through the whole interface.
 * @returns {Promise<Record<string, string[]>>} the texts of each place
 */
async function read_interface(page) {
	/** @type {Record<string, string[]>} */
	const places = {
		page: await texts_in(page, ".jspaint-just"),
		menus: await texts_in(page, ".menus, .menu-popup"),
	};
	// The lists under the buttons are put into the page when they open.
	const openers = page.locator(".just-toolbar [aria-haspopup='true'], .just-status-bar [aria-haspopup='true']");
	for (let i = 0; i < await openers.count(); i++) {
		const opener = openers.nth(i);
		if (await opener.isDisabled()) {
			await page.locator(".just-shape").nth(3).click(); // the shapes' lists wait for a shape
		}
		await opener.click();
		places[`list ${i}`] = await texts_in(page, ".just-flyout");
		await page.keyboard.press("Escape");
	}
	/** The app's windows, each opened by its own function (About Paint has the owner's own texts, D-038). @type {[string, string][]} */
	const windows = [
		["functions.js", "image_attributes"],
		["functions.js", "image_stretch_and_skew"],
		["functions.js", "image_flip_and_rotate"],
		["functions.js", "file_save_as"],
		["functions.js", "show_document_history"],
		["functions.js", "show_news"],
		["functions.js", "show_custom_zoom_window"],
		["manage-storage.js", "manage_storage"],
	];
	for (const [module, name] of windows) {
		await page.evaluate(async ([module, name]) => {
			const functions = await import(`/src/${module}`);
			void functions[name]();
		}, [module, name]);
		const window = page.locator("dialog[open], .window:visible").last();
		await expect(window, name).toBeVisible();
		await page.waitForTimeout(150);
		places[name] = await texts_in(page, "dialog[open], .window");
		await page.evaluate(() => {
			document.querySelector("dialog[open]")?.close();
			for (const button of document.querySelectorAll(".window .window-close-button")) {
				button.click();
			}
		});
		await expect(window, name).toBeHidden();
	}
	await page.locator(".just-edit-colors").click();
	places.colors = await texts_in(page, "dialog[open]");
	await page.locator("dialog[open] select").selectOption("HSV");
	places.hsv = await texts_in(page, "dialog[open]");
	await page.keyboard.press("Escape");
	// "Do you want to save your work?"
	await page.evaluate(async () => {
		const { are_you_sure, undoable } = await import("/src/functions.js");
		undoable({ name: "Test" }, () => { });
		are_you_sure(() => { });
	});
	await expect(page.locator(".window:visible")).toBeVisible();
	places.save = await texts_in(page, ".window");
	return places;
}

test("every text of the Just UI has a Polish translation (D-068)", async ({ page }) => {
	test.setTimeout(120_000);
	await openJust(page);
	const english = await read_interface(page);
	await page.evaluate(() => { localStorage["jspaint language"] = "pl"; });
	page.once("dialog", (dialog) => dialog.accept()); // (leave the page with unsaved changes)
	await openJust(page);
	const polish = await read_interface(page);
	expect(Object.keys(polish)).toEqual(Object.keys(english));
	const not_translated = Object.fromEntries(Object.entries(polish)
		.map(([place, texts]) => [place, texts.filter((text) => english[place].includes(text) && !SAME.test(text) && !LIBRARY.includes(text))])
		.filter(([, texts]) => texts.length));
	expect(not_translated).toEqual({});
});

test("Settings > Language asks before the reload; the Polish menus have Polish letters (D-068)", async ({ page }) => {
	await openJust(page);
	await page.locator('.just-menu-row [data-tooltip="Settings"]').click();
	const language = page.locator(".just-settings details", { hasText: "Language" });
	await language.locator("summary").click();
	await expect(language.getByLabel("English")).toBeChecked();
	const question = page.locator(".window:visible", { hasText: "The application needs to reload to change the language." });
	await language.getByText("Polski").click();
	await question.getByRole("button", { name: "Cancel" }).click();
	await expect(question).toBeHidden();
	await expect(language.getByLabel("English")).toBeChecked(); // canceled: the mark goes back
	await language.getByText("Polski").click();
	await Promise.all([page.waitForEvent("load"), question.getByRole("button", { name: "OK" }).click()]);
	await expect(page.locator("html")).toHaveAttribute("lang", "pl");
	await expect(page.locator(".menu-button", { hasText: "Plik" })).toBeVisible(); // (Just comes after the page's "load")
	for (const [letter, menu, item] of [["p", "Plik", "Zapisz"], ["e", "Edycja", "Wklej"], ["w", "Widok", "Linijki"]]) {
		await page.keyboard.press(`Alt+${letter}`);
		const button = page.locator(".menu-button[aria-expanded=true]");
		await expect(button).toHaveText(menu);
		await expect(page.locator(`[id="${await button.getAttribute("aria-controls")}"] .menu-item[aria-label="${item}"]`)).toBeVisible();
		await page.keyboard.press("Escape");
		await page.keyboard.press("Escape");
		await expect(button).toHaveCount(0);
	}
});

test("every text in the code that can be translated has a Polish translation", () => {
	const known = new Set();
	const polish = readFileSync("app/localization/pl/localizations.js", "utf8");
	runInNewContext(polish, { loaded_localizations: (_language, texts) => { for (const text of Object.keys(texts)) known.add(text.replaceAll("&", "")); } });
	const missing = [];
	for (const file of readdirSync("app/src", { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"))) {
		const code = readFileSync(`app/src/${file}`, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "");
		for (const [, text] of code.matchAll(/localize\(\s*("(?:[^"\\\n]|\\.)*")/g)) {
			const plain = JSON.parse(text).replaceAll("&", "");
			if (plain && !known.has(plain) && !["OK", "Cm", "Paint"].includes(plain)) missing.push(`${file}: ${plain}`);
		}
	}
	expect(missing).toEqual([]);
});

test("the code asks for every Polish text", () => {
	let polish = {};
	runInNewContext(readFileSync("app/localization/pl/localizations.js", "utf8"), { loaded_localizations: (_language, texts) => { polish = texts; } });
	const code = readdirSync("app/src", { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"))
		.map((name) => readFileSync(`app/src/${name}`, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "")).join("\n").replaceAll("&", "");
	const texts = Object.keys(polish);
	const built = ["Opacity: %1", "Tolerance: %1"]; // (just.js)
	expect(texts.filter((text) => !code.includes(JSON.stringify(text.replaceAll("&", ""))) && !built.includes(text))).toEqual([]);
	// localize() looks for the text without "&" first: one with it would be never read.
	expect(texts.filter((text) => text.includes("&") && text.replaceAll("&", "") in polish)).toEqual([]);
});

test("the question before a file is overwritten is in the chosen language", async ({ page }) => {
	await page.addInitScript(() => { localStorage["jspaint language"] = "pl"; });
	await openApp(page);
	await page.evaluate(async () => { void (await import("/src/functions.js")).confirm_overwrite_capability(); });
	const question = page.locator(".window:visible", { hasText: "Czy chcesz zastąpić plik?" });
	await expect(question).toContainText("JuStPaint może teraz zapisywać w istniejących plikach.");
	await expect(question.getByLabel("Nie pytaj ponownie")).not.toBeChecked();
	await question.getByRole("button", { name: "Anuluj" }).click();
	await expect(question).toHaveCount(0);
});
