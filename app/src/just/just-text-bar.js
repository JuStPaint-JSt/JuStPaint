// @ts-check
/* global selected_tool, text_tool_font */
// The Just UI's text bar (D-044), as Windows 11 Paint's (`6-text-tool*`): a
// floating bar over the top of the canvas area while the Text tool is on.
// Font, size, Bold, Italic, Underline, Strikethrough, alignment and
// Background fill. It replaces the Win98 Fonts window through the engine's
// text bar hook (OnCanvasTextBox.js).
import { eachFont } from "../$FontBox.js";
import { set_text_bar_hook } from "../OnCanvasTextBox.js";
import { $G } from "../helpers.js";
import { TOOL_TEXT } from "../tools.js";
import { button, close_flyout, el, flyout_item, make_flyout, toggle_flyout } from "./just-ui.js";

/** Windows 11 Paint's size list (`fonts1-3.png`). */
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72, 96, 128, 172, 256];
/** The sizes it takes when typed (owner's check in the VM, D-044 Am. 2). */
const SIZE_MIN = 5;
const SIZE_MAX = 1638;

/** @typedef {"bold" | "italic" | "underline" | "strikethrough"} TextStyle */
/** Ctrl+letter in the text box, as in Windows 11 Paint. */
const STYLE_KEYS = /** @type {Record<string, TextStyle>} */ ({ B: "bold", I: "italic", U: "underline" });

/**
 * @returns {{ element: HTMLElement, set_active: (active: boolean) => void }}
 */
function build_text_bar() {
	const bar = el("div", "jspaint-just just-text-bar");
	bar.hidden = true;
	bar.setAttribute("role", "toolbar");
	bar.setAttribute("aria-label", "Text");

	/** Windows 11 Paint starts with it off; for the session, as there. */
	let background_fill = false;
	/** The open text box's editor. @type {HTMLTextAreaElement | null} */
	let editor = null;
	/** The Just UI is on. */
	let active = false;

	const changed = () => { $G.trigger("option-changed"); };
	// WHY: after a click on the bar the typing goes on in the text box
	// (keyboard use; the mouse never takes the focus, below).
	const back_to_text = () => { editor?.focus({ preventScroll: true }); };
	// WHY (owner's QA Q73): a mouse press on a button or Background fill
	// would move the focus out of the text box; the bar keeps it there, as
	// Windows 11 Paint and text editors' bars do. The font and size fields
	// still take it, to be typed in.
	bar.addEventListener("mousedown", (event) => {
		const target = /** @type {HTMLElement} */ (event.target);
		if (!(target instanceof HTMLInputElement && target.type !== "checkbox")) {
			event.preventDefault();
		}
	});

	/**
	 * An editable field with a dropdown list, like the status bar's zoom box.
	 * @param {string} label
	 * @param {string} class_name
	 * @param {(typed: string) => void} on_typed
	 */
	const combo = (label, class_name, on_typed) => {
		const input = el("input", "just-combo-input");
		input.setAttribute("aria-label", label);
		input.spellcheck = false;
		input.addEventListener("focus", () => { input.select(); });
		input.addEventListener("change", () => {
			on_typed(input.value.trim());
			show();
		});
		input.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				// WHY preventDefault: the focus moves during the keydown, so the
				// Enter would type a new line in the text. Leaving the field
				// still fires "change" with the typed value.
				event.preventDefault();
				back_to_text();
			}
		});
		// (show() skips the focused field; leaving it shows the real value.)
		input.addEventListener("blur", () => { show(); });
		const flyout = make_flyout(`just-combo-flyout ${class_name}-flyout`);
		const more = button({ icon: "chevron-down", class_name: "just-combo-more" });
		more.setAttribute("aria-label", `${label} list`);
		const box = el("span", `just-combo ${class_name}`, [input, more]);
		more.setAttribute("aria-haspopup", "true");
		// WHY the box as the anchor: the list opens under the whole field, at
		// least as wide, as in Windows 11 Paint (attach_flyout would anchor it
		// to the arrow).
		more.addEventListener("click", (event) => {
			flyout.style.minWidth = `${box.offsetWidth}px`;
			toggle_flyout(box, flyout, undefined, event.detail === 0);
			if (!flyout.hidden) {
				flyout.querySelector("[aria-checked='true']")?.scrollIntoView({ block: "center" });
			}
		});
		return { box, input, flyout };
	};

	/**
	 * @param {HTMLElement} flyout
	 * @param {string} value
	 */
	const mark_current = (flyout, value) => {
		for (const item of /** @type {NodeListOf<HTMLElement>} */ (flyout.querySelectorAll(".just-flyout-item"))) {
			item.setAttribute("aria-checked", String(item.dataset.value === value));
		}
	};

	// #region Font
	/** @type {{ name: string, value: string }[]} */
	const fonts = [];
	let fonts_asked = false;
	/** @param {string} value */
	const set_family = (value) => {
		text_tool_font.family = value;
		changed();
	};
	/** @param {string} value e.g. '"Arial"' (the CSS value the engine keeps) */
	const name_of = (value) => fonts.find((font) => font.value === value)?.name ?? value.replace(/^"(.*)"$/, "$1");
	const font = combo("Font", "just-font", (typed) => {
		const lower = typed.toLowerCase();
		const match = fonts.find((f) => f.name.toLowerCase() === lower) ??
			fonts.find((f) => f.name.toLowerCase().startsWith(lower));
		if (typed && match) {
			set_family(match.value);
		}
	});
	// WHY on the first text box, not at start: listing the fonts costs time
	// (and may load lib/font-detective.js); the Win98 Fonts window does the
	// same when it opens.
	const list_fonts = () => {
		if (fonts_asked) {
			return;
		}
		fonts_asked = true;
		/** @type {Set<string>} */
		const seen = new Set();
		eachFont((found) => {
			if (!seen.has(found.name)) {
				seen.add(found.name);
				fonts.push({ name: found.name, value: String(found) });
			}
		}, () => {
			fonts.sort((a, b) => a.name.localeCompare(b.name));
			for (const { name, value } of fonts) {
				const item = flyout_item({ label: name, action: () => { set_family(value); back_to_text(); } });
				item.dataset.value = value;
				font.flyout.append(item);
			}
			// As the Win98 Fonts window: keep the font if it is installed,
			// else Liberation Sans (metrically compatible with Arial), else the first.
			const has = (value) => fonts.some((f) => f.value === value);
			if (fonts.length && !has(text_tool_font.family)) {
				set_family(has('"Liberation Sans"') ? '"Liberation Sans"' : fonts[0].value);
			}
			show();
		});
	};
	// #endregion

	// #region Size
	const size = combo("Font size", "just-size", (typed) => {
		const value = Math.round(parseFloat(typed));
		if (isFinite(value)) {
			text_tool_font.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, value));
			changed();
		}
	});
	for (const value of SIZES) {
		const item = flyout_item({ label: String(value), action: () => { text_tool_font.size = value; changed(); back_to_text(); } });
		item.dataset.value = String(value);
		size.flyout.append(item);
	}
	// #endregion

	// #region Styles and alignment
	/** @param {TextStyle} style */
	const toggle_style = (style) => {
		text_tool_font[style] = !text_tool_font[style];
		changed();
	};
	/**
	 * @param {TextStyle} style
	 * @param {string} label
	 * @param {string} [shortcut]
	 */
	const style_button = (style, label, shortcut) => {
		const b = button({ icon: style, tooltip: label, shortcut, action: () => { toggle_style(style); back_to_text(); } });
		b.dataset.style = style;
		return b;
	};
	const style_buttons = [
		style_button("bold", "Bold", "Ctrl+B"),
		style_button("italic", "Italic", "Ctrl+I"),
		style_button("underline", "Underline", "Ctrl+U"),
		style_button("strikethrough", "Strikethrough"),
	];
	/** @type {[TextToolFontOptions["align"], string][]} */
	const ALIGNS = [["left", "Align left"], ["center", "Align center"], ["right", "Align right"]];
	const align_buttons = ALIGNS.map(([align, label]) => {
		const b = button({ icon: `align-${align}`, tooltip: label, action: () => { text_tool_font.align = align; changed(); back_to_text(); } });
		b.dataset.align = align;
		return b;
	});
	// #endregion

	// #region Background fill
	const fill_check = el("input", "just-check");
	fill_check.type = "checkbox";
	fill_check.addEventListener("change", () => {
		background_fill = fill_check.checked;
		changed();
		back_to_text();
	});
	const fill_label = el("label", "just-check-label", [fill_check, el("span", "", ["Background fill"])]);
	// #endregion

	bar.append(
		font.box,
		size.box,
		el("span", "just-text-bar-divider"),
		el("span", "just-text-bar-group", style_buttons),
		el("span", "just-text-bar-divider"),
		el("span", "just-text-bar-group", align_buttons),
		el("span", "just-text-bar-divider"),
		fill_label,
	);

	/** Shows the text font's state in the bar. */
	const show = () => {
		if (bar.hidden) {
			return;
		}
		if (document.activeElement !== font.input) {
			font.input.value = name_of(text_tool_font.family);
		}
		if (document.activeElement !== size.input) {
			size.input.value = String(text_tool_font.size);
		}
		mark_current(font.flyout, text_tool_font.family);
		mark_current(size.flyout, String(text_tool_font.size));
		for (const b of style_buttons) {
			b.setAttribute("aria-pressed", String(Boolean(text_tool_font[/** @type {TextStyle} */ (b.dataset.style)])));
		}
		for (const b of align_buttons) {
			b.setAttribute("aria-pressed", String(b.dataset.align === (text_tool_font.align ?? "left")));
		}
		fill_check.checked = background_fill;
	};
	$G.on("option-changed", show);

	/**
	 * As Windows 11 Paint: the bar shows as soon as the Text tool is picked
	 * (its options then set the next text box), and while a text box is open.
	 */
	const refresh = () => {
		const visible = active && (editor !== null || selected_tool?.id === TOOL_TEXT);
		if (visible === !bar.hidden) {
			return;
		}
		bar.hidden = !visible;
		if (visible) {
			list_fonts();
			show();
		} else if (!font.flyout.hidden || !size.flyout.hidden) {
			close_flyout();
		}
	};
	$G.on("selected-tools-changed", refresh);

	/** @param {KeyboardEvent} event */
	const on_key = (event) => {
		const ctrl = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
		const style = ctrl ? STYLE_KEYS[event.key.toUpperCase()] : undefined;
		if (style) {
			// (Also keeps Ctrl+U, view source, from the browser.)
			event.preventDefault();
			if (!event.repeat) {
				toggle_style(style);
			}
		}
	};

	/** @type {import("../OnCanvasTextBox.js").TextBarHook} */
	const hook = {
		show(textbox) {
			editor?.removeEventListener("keydown", on_key);
			editor = /** @type {HTMLTextAreaElement} */ (textbox.$editor[0]);
			editor.addEventListener("keydown", on_key);
			refresh();
			show();
		},
		hide() {
			editor?.removeEventListener("keydown", on_key);
			editor = null;
			refresh();
		},
		background_fill: () => background_fill,
		make_editor: () => null,
	};

	return {
		element: bar,
		set_active(on) {
			active = on;
			set_text_bar_hook(on ? hook : null);
			refresh();
		},
	};
}

export { build_text_bar };
