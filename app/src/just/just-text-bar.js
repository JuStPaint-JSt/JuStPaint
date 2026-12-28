// @ts-check
/* global localize, selected_colors, selected_tool, text_tool_font, textbox */
// The Just UI's text bar (D-044), as Windows 11 Paint's (`6-text-tool*`): a
// floating bar over the top of the canvas area while the Text tool is on.
// Font, size, Bold, Italic, Underline, Strikethrough, alignment and
// Background fill. It replaces the Win98 Fonts window through the engine's
// text bar hook (OnCanvasTextBox.js), and brings the editor with a style for
// every character (D-045, just-text-editor.js). `text_tool_font` is what the bar
// shows: the style at the caret, or of the next text box.
import { eachFont } from "../$FontBox.js";
import { set_text_bar_hook } from "../OnCanvasTextBox.js";
import { get_color_slots } from "../color-slots.js";
import { $G, get_rgba_from_color, make_canvas } from "../helpers.js";
import { deselect } from "../functions.js";
import { TOOL_TEXT } from "../tools.js";
import { make_text_turnable } from "./just-open-shape.js";
import { button, close_flyout, el, flyout_item, make_flyout, toggle_flyout } from "./just-ui.js";

/** Windows 11 Paint's size list (`fonts1-3.png`). */
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72, 96, 128, 172, 256];
/** The sizes it takes when typed (owner's check in the VM, D-044 Am. 2). */
const SIZE_MIN = 5;
const SIZE_MAX = 1638;
/** @param {number} size */
const fit_size = (size) => Math.min(SIZE_MAX, Math.max(SIZE_MIN, size));

/** @typedef {"bold" | "italic" | "underline" | "strikethrough"} TextStyle */
const STYLES = /** @type {TextStyle[]} */ (["bold", "italic", "underline", "strikethrough"]);
/** Ctrl+letter in the text box, as in Windows 11 Paint (D-097). @type {Record<string, TextToolFontOptions["align"]>} */
const ALIGN_KEYS = { L: "left", E: "center", R: "right" };
const STYLE_KEYS = /** @type {Record<string, TextStyle>} */ ({ B: "bold", I: "italic", U: "underline" });

/** @param {string} name */
const css_font = (name) => `"${name.replace(/[\\"]/g, "\\$&")}"`;
/**
 * Until the fonts are listed: a text in this font is not as wide as in the ones
 * that would stand in for it.
 * @param {string} name
 */
const is_installed = (name) => {
	const { ctx } = make_canvas(1, 1);
	return ["monospace", "serif"].every((other) => {
		const [width, other_width] = [`${css_font(name)}, ${other}`, other].map((font) => {
			ctx.font = `72px ${font}`;
			return ctx.measureText("mmMwWLliI0O&1").width;
		});
		return width !== other_width;
	});
};

/** @param {string | CanvasPattern} color a palette color */
const to_color = (color) => `rgb(${get_rgba_from_color(color).slice(0, 3).join(", ")})`;

/**
 * @param {() => void} on_steps the open text box has other steps to undo or redo
 * @returns {{
 *   element: HTMLElement,
 *   set_active: (active: boolean) => void,
 *   set_color: (color: string | CanvasPattern) => void,
 *   steps: () => { undo: () => boolean, redo: () => boolean, can_undo: () => boolean, can_redo: () => boolean } | null,
 * }} `set_color`: of the selected text, or of what is typed next; `steps`: of the open text box
 */
function build_text_bar(on_steps) {
	const bar = el("div", "jspaint-just just-text-bar");
	bar.hidden = true;
	bar.setAttribute("role", "toolbar");
	bar.setAttribute("aria-label", localize("Text"));

	/** Windows 11 Paint starts with it off; for the session, as there. */
	let background_fill = false;
	/** Whose color Background fill has. @type {"foreground" | "background"} */
	let background_slot = "background";
	/** The open text box's editor: the element. @type {HTMLElement | null} */
	let editor = null;
	/** The same with a style for every character, once its code has loaded. @type {ReturnType<typeof import("./just-text-editor.js").make_text_editor> | null} */
	let rich = null;
	/** @type {typeof import("./just-text-editor.js").make_text_editor | null} */
	let make_rich = null;
	/** What the selected text has more than one of: "size", "bold"... @type {string[]} */
	let mixed = [];
	/** The Just UI is on. */
	let active = false;

	const changed = () => { $G.trigger("option-changed"); };
	/**
	 * Of the selected text, of what is typed next, or of the next text box.
	 * @param {Partial<TextToolFontOptions>} style
	 * @param {object} [visit] to a field it is typed in: one step of Undo
	 */
	const set_style = (style, visit) => {
		Object.assign(text_tool_font, style);
		rich?.apply(style, visit);
		changed();
	};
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
	 * @param {() => string} get_value of the list's current item; "": none
	 * @param {(typed: string, visit: object) => void} on_typed `visit`: the same one as long as the focus stays
	 * @param {(typed: string) => boolean} is_whole whether it can be used while it is still
	 * typed. WHY: a click on the picture or on a tool ends the text before "change" fires.
	 */
	const combo = (label, class_name, get_value, on_typed, is_whole) => {
		const input = el("input", "just-combo-input");
		input.setAttribute("aria-label", localize(label));
		input.spellcheck = false;
		input.inputMode = class_name === "just-size" ? "numeric" : "text";
		let visit = {};
		input.addEventListener("focus", () => {
			visit = {};
			input.select();
		});
		input.addEventListener("input", () => {
			if (is_whole(input.value.trim())) {
				on_typed(input.value.trim(), visit);
			}
		});
		input.addEventListener("change", () => {
			on_typed(input.value.trim(), visit);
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
		more.setAttribute("aria-label", localize("%1 list", localize(label)));
		const box = el("span", `just-combo ${class_name}`, [input, more]);
		more.setAttribute("aria-haspopup", "true");
		// WHY the box as the anchor: the list opens under the whole field, at
		// least as wide, as in Windows 11 Paint (attach_flyout would anchor it
		// to the arrow).
		more.addEventListener("click", (event) => {
			flyout.style.minWidth = `${box.offsetWidth}px`;
			// (Here, not with every letter typed: the fonts are many.)
			const value = get_value();
			for (const item of /** @type {NodeListOf<HTMLElement>} */ (flyout.querySelectorAll(".just-flyout-item"))) {
				item.setAttribute("aria-checked", String(item.dataset.value === value));
			}
			toggle_flyout(box, flyout, undefined, event.detail === 0);
			if (!flyout.hidden) {
				flyout.querySelector("[aria-checked='true']")?.scrollIntoView({ block: "center" });
			}
		});
		return { box, input, flyout };
	};

	// #region Font
	/** @type {{ name: string, value: string }[]} */
	const fonts = [];
	let fonts_asked = false;
	let fonts_listed = false;
	/** @param {string} value @param {object} [visit] */
	const set_family = (value, visit) => { set_style({ family: value }, visit); };
	/** @param {string} name of an installed font */
	const find_font = (name) => {
		const found = fonts.find((font) => font.name.toLowerCase() === name.toLowerCase())?.value;
		return found ?? (!fonts_listed && is_installed(name) ? css_font(name) : undefined);
	};
	/** @param {string} value e.g. '"Arial"' (the CSS value the engine keeps) */
	const name_of = (value) => fonts.find((font) => font.value === value)?.name ?? value.replace(/^"(.*)"$/, "$1");
	const get_family = () => (mixed.includes("family") ? "" : text_tool_font.family);
	const font = combo("Font", "just-font", get_family, (typed, visit) => {
		const match = find_font(typed) ?? fonts.find((f) => f.name.toLowerCase().startsWith(typed.toLowerCase()))?.value;
		if (typed && match) {
			set_family(match, visit);
		}
	}, (typed) => Boolean(find_font(typed)));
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
			fonts_listed = true;
			fonts.sort((a, b) => a.name.localeCompare(b.name));
			for (const { name, value } of fonts) {
				const item = flyout_item({ name, action: () => { set_family(value); back_to_text(); } });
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
	const get_size = () => (mixed.includes("size") ? "" : String(text_tool_font.size));
	const size = combo("Font size", "just-size", get_size, (typed, visit) => {
		const value = Math.round(parseFloat(typed.replace(",", ".")));
		if (isFinite(value)) {
			set_style({ size: fit_size(value) }, visit);
		}
	}, (typed) => /^\d+$/.test(typed) && fit_size(Number(typed)) === Number(typed));
	size.box.addEventListener("click", () => { // (on its way down to the arrow, which opens the list, D-048)
		for (const value of SIZES) {
			const item = flyout_item({ label: String(value), action: () => { set_style({ size: value }); back_to_text(); } });
			item.dataset.value = String(value);
			size.flyout.append(item);
		}
	}, { capture: true, once: true });
	// #endregion

	// #region Styles and alignment
	/** @param {TextStyle} style */
	const toggle_style = (style) => { set_style({ [style]: !text_tool_font[style] }); };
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
		const shortcut = `Ctrl+${Object.keys(ALIGN_KEYS).find((key) => ALIGN_KEYS[key] === align)}`;
		const b = button({ icon: `align-${align}`, tooltip: label, shortcut, action: () => { set_style({ align }); back_to_text(); } });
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
	const fill_label = el("label", "just-check-label", [fill_check, el("span", "", [localize("Background fill")])]);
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

	/** Shows the text font's state in the bar; a field is empty where the selected text has several. */
	const show = () => {
		if (bar.hidden) {
			return;
		}
		if (document.activeElement !== font.input) {
			font.input.value = name_of(get_family());
		}
		if (document.activeElement !== size.input) {
			size.input.value = get_size();
		}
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
		if (visible) {
			load_editor();
		}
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

	let editor_asked = false;
	/** With the Text tool, not at the start (D-048). A box open already gets the editor then. */
	const load_editor = () => {
		if (editor_asked) {
			return;
		}
		editor_asked = true;
		import("./just-text-editor.js").then((module) => {
			make_rich = module.make_text_editor;
			if (active && textbox) {
				textbox.renew_editor();
				hook.show(textbox);
			}
		}, (error) => {
			editor_asked = false; // (until then: one style for the whole box)
			console.log("Failed to load the text editor:", error);
		});
	};

	/** @param {KeyboardEvent} event */
	const on_key = (event) => {
		if (!(event.ctrlKey || event.metaKey) || event.altKey) {
			return;
		}
		const letter = event.key.toUpperCase();
		const [style, align] = event.shiftKey ? [] : [STYLE_KEYS[letter], ALIGN_KEYS[letter]];
		if (style || align) {
			// (Also keeps Ctrl+U, view source, from the browser.)
			event.preventDefault();
			if (!event.repeat) {
				if (style) {
					toggle_style(style);
				} else {
					set_style({ align });
				}
			}
		} else if (event.shiftKey && (event.key === ">" || event.key === "<")) {
			// To the next size of the list.
			event.preventDefault();
			const { size } = text_tool_font;
			const next = event.key === ">" ? SIZES.find((other) => other > size) : [...SIZES].reverse().find((other) => other < size);
			if (next) {
				set_style({ size: next });
			}
		} else if (event.key === " " && !event.shiftKey) {
			event.preventDefault();
			deselect(); // (the text is put down)
		}
	};

	/** @type {import("../OnCanvasTextBox.js").TextBarHook} */
	const hook = {
		show(textbox) {
			editor?.removeEventListener("keydown", on_key);
			make_text_turnable(textbox);
			editor = textbox.$editor[0];
			editor.addEventListener("keydown", on_key);
			refresh();
			if (rich) {
				rich.tell();
			} else {
				show();
			}
		},
		hide() {
			editor?.removeEventListener("keydown", on_key);
			editor = null;
			rich = null;
			mixed = [];
			refresh();
			show();
			on_steps();
		},
		colors() {
			const slots = get_color_slots();
			// WHY not always the other color: selecting Color 2 for the next word would
			// put the color of the words before behind them, and they would vanish.
			const other = to_color(selected_colors[slots.other]);
			if (!rich?.runs.some((run) => run.color === other)) {
				background_slot = slots.other;
			}
			return { text: selected_colors[slots.main], background: background_fill ? selected_colors[background_slot] : null };
		},
		make_editor(text, runs) {
			const { family, size, bold, italic, underline, strikethrough } = text_tool_font;
			const style = { family, size, bold, italic, underline, strikethrough, color: to_color(selected_colors[get_color_slots().main]) };
			// (Letters typed before, in a Win98 theme, keep the color they had.)
			const typed = text ? [{ ...style, text, color: to_color(text_tool_font.color) }] : [];
			rich = make_rich?.({
				runs: runs ?? typed,
				style,
				allowed: { font: (names) => names.map(find_font).find(Boolean), size: fit_size },
				on_caret(at_caret, now_mixed, align) {
					mixed = now_mixed;
					const { family, size } = at_caret; // (Color 1 and 2 stay as they are)
					Object.assign(text_tool_font, { family, size, align });
					for (const part of STYLES) {
						text_tool_font[part] = at_caret[part] && !mixed.includes(part); // on: all of it
					}
					show();
					on_steps();
				},
			}) ?? null;
			return rich;
		},
	};

	return {
		element: bar,
		set_active(on) {
			active = on;
			set_text_bar_hook(on ? hook : null);
			refresh();
		},
		set_color(color) { rich?.apply({ color: to_color(color) }); },
		steps: () => rich,
	};
}

export { build_text_bar };
