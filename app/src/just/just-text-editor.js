// @ts-check
/* global $canvas_area, text_tool_font */
// The Just UI's text editor (D-045): what is typed in an open text box, with a
// style for every character, as in Windows 11 Paint. Loaded with the Text tool.
//
// The text is a list of runs: pieces of it, each in one style (TextRun). The
// page only shows them, one <span> per run. What the user does comes as
// "beforeinput" events, which tell what is about to happen to which part of the
// text: that is done here, to the runs, and never by the browser. So nothing
// but our own spans gets into the editor, and every step can be undone.
// Exception: text being composed (dead keys, phone keyboards, Chinese...). There
// the browser writes, and we read back what has changed.
import { to_markup } from "../OnCanvasTextBox.js";
import { runs_from_html } from "./just-text-html.js";

/** @typedef {Omit<TextRun, "text">} TextStyle */
/**
 * The runs, the selection (character numbers; the caret is at `focus`), and the
 * alignment. Never changed, only replaced: the steps of Undo keep the old ones.
 * @typedef {{ runs: TextRun[], anchor: number, focus: number, align: TextToolFontOptions["align"] }} State
 */

/** Of the selected text while the focus is elsewhere, e.g. in the size field (just.css). */
const HIGHLIGHT = "just-text-selection";

const STYLE_KEYS = /** @type {const} */ (["family", "size", "bold", "italic", "underline", "strikethrough", "color"]);

/** @param {TextStyle} a @param {TextStyle} b */
const same_style = (a, b) => STYLE_KEYS.every((key) => a[key] === b[key]);
/** @param {TextRun} run @returns {TextStyle} */
const style_of = ({ text: _text, ...style }) => style;
/** @param {TextRun[]} runs */
const text_of = (runs) => runs.map((run) => run.text).join("");

/**
 * @param {TextRun[]} runs
 * @param {number} start
 * @param {number} [end]
 */
function slice_runs(runs, start, end = Infinity) {
	const part = [];
	let at = 0;
	for (const run of runs) {
		const text = run.text.slice(Math.max(0, start - at), Math.max(0, end - at));
		if (text) {
			part.push(text === run.text ? run : { ...run, text }); // (the same one: nothing of it is made anew)
		}
		at += run.text.length;
	}
	return part;
}

/**
 * One list, without empty runs; neighbors in the same style are one run.
 * @param {TextRun[][]} lists
 */
function join_runs(...lists) {
	/** @type {TextRun[]} */
	const joined = [];
	for (const run of lists.flat()) {
		const last = joined.at(-1);
		if (last && same_style(last, run)) {
			joined[joined.length - 1] = { ...last, text: last.text + run.text };
		} else if (run.text) {
			joined.push(run);
		}
	}
	return joined;
}

/**
 * Without what an SVG cannot hold (the text is drawn as one): most control
 * characters, halves of characters.
 * @param {string} text
 */
const clean = (text) => text.replace(/\r\n?/g, "\n").replace(/[^\t\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "");

/** @param {TextRun} run */
function make_span(run) {
	const span = document.createElement("span");
	const { style } = span;
	style.fontFamily = run.family;
	style.fontSize = `${run.size}pt`;
	style.fontWeight = run.bold ? "bold" : "normal";
	style.fontStyle = run.italic ? "italic" : "normal";
	style.textDecoration = [run.underline && "underline", run.strikethrough && "line-through"].filter(Boolean).join(" ") || "none";
	style.lineHeight = `${run.size * text_tool_font.line_scale}px`;
	style.color = run.color;
	span.textContent = run.text;
	return span;
}

/**
 * For other programs, and for another text box.
 * @param {DataTransfer} data
 * @param {TextRun[]} runs
 */
function put_runs(data, runs) {
	const box = document.createElement("span");
	box.style.whiteSpace = "pre-wrap";
	box.append(...runs.map(make_span));
	data.setData("text/plain", text_of(runs));
	data.setData("text/html", box.outerHTML.replaceAll("\n", "<br>"));
}

/**
 * @param {object} options
 * @param {TextRun[]} options.runs
 * @param {TextStyle} options.style of what is typed first, without any runs
 * @param {(style: TextStyle, mixed: string[], align: State["align"]) => void} options.on_caret
 * the style at the caret or of the selection, which has more than one value in
 * the `mixed` parts
 * @param {import("./just-text-html.js").Allowed} options.allowed in pasted text
 */
function make_text_editor({ runs, style: typing, on_caret, allowed }) {
	const element = document.createElement("div");
	// WHY not "plaintext-only": there the browser does not tell which letters a
	// key is about to delete (getTargetRanges() is empty).
	element.contentEditable = "true";
	element.setAttribute("role", "textbox");
	element.setAttribute("aria-multiline", "true");
	element.setAttribute("aria-label", "Text");

	/** @type {State} */
	let state = { runs: join_runs(runs), anchor: 0, focus: 0, align: text_tool_font.align };
	state.anchor = state.focus = text_of(runs).length;
	/** @typedef {{ state: State, typing: TextStyle }} Step (`typing`: the style of what is typed next) */
	/** @type {Step[]} */
	const undos = [];
	/** @type {Step[]} */
	const redos = [];
	/** Before the text that is being composed. @type {Step | null} */
	let composing = null;

	const start = () => Math.min(state.anchor, state.focus);
	const end = () => Math.max(state.anchor, state.focus);
	const selected = () => slice_runs(state.runs, start(), end());

	// #region Characters <-> places in the page
	/**
	 * @param {Node} node
	 * @param {number} offset
	 */
	const number_of = (node, offset) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		range.setEnd(node, offset);
		return range.toString().length;
	};
	/** @param {MouseEvent} event @returns {number | undefined} */
	const number_at = ({ clientX, clientY }) => {
		const place = document.caretPositionFromPoint(clientX, clientY);
		return place && element.contains(place.offsetNode) ? number_of(place.offsetNode, place.offset) : undefined;
	};
	/**
	 * @param {number} number
	 * @returns {[Node, number]}
	 */
	const place_of = (number) => {
		const spans = [...element.children];
		for (const span of spans) {
			const text = span.textContent;
			// (After a line break: where the next line begins, not where this ends.)
			if (number < text.length || span === spans.at(-1) || (number === text.length && !text.endsWith("\n"))) {
				return text ? [span.firstChild, Math.min(number, text.length)] : [span, 0];
			}
			number -= text.length;
		}
		return [element, 0];
	};
	// #endregion

	// #region Showing
	/** The runs whose spans are in the page; null: the browser has written there. @type {TextRun[] | null} */
	let shown = null;
	/** WHY not all of it (D-085): in a long text with many styles that took most of the time of a letter. */
	const show_text = () => {
		const runs = state.runs.length ? state.runs : [{ ...typing, text: "" }];
		if (!shown) {
			element.replaceChildren(...runs.map(make_span));
		} else {
			element.querySelector("br")?.remove();
			let head = 0;
			while (head < Math.min(runs.length, shown.length) && runs[head] === shown[head]) {
				head += 1;
			}
			let tail = 0;
			while (tail < Math.min(runs.length, shown.length) - head && runs.at(-1 - tail) === shown.at(-1 - tail)) {
				tail += 1;
			}
			const changed = runs.slice(head, runs.length - tail);
			const old = [...element.children].slice(head, shown.length - tail);
			const text = old[0]?.firstChild;
			if (changed.length === 1 && old.length === 1 && text instanceof Text && same_style(changed[0], shown[head])) {
				text.data = changed[0].text; // (the browser keeps the lines that stay)
			} else {
				const next = element.children[shown.length - tail] ?? null;
				old.forEach((span) => { span.remove(); });
				changed.forEach((run) => { element.insertBefore(make_span(run), next); });
			}
		}
		// WHY: a line break at the very end begins no line that shows, and with no
		// text there is no line at all; the caret needs one.
		if (runs.at(-1).text === "" || runs.at(-1).text.endsWith("\n")) {
			element.lastElementChild.append(document.createElement("br"));
		}
		shown = runs;
	};
	/** Of the runs as they were last drawn: only a changed one is made anew. @type {Map<TextRun, string>} */
	let markups = new Map();
	const get_content = () => {
		const parts = state.runs.map((run) => markups.get(run) ?? to_markup(make_span(run)));
		markups = new Map(state.runs.map((run, i) => [run, parts[i]]));
		return parts.join("");
	};
	const show_selection = () => {
		CSS.highlights?.delete(HIGHLIGHT);
		if (document.activeElement === element) {
			getSelection().setBaseAndExtent(...place_of(state.anchor), ...place_of(state.focus));
		} else if (state.anchor !== state.focus && element.isConnected) {
			// (Setting the real selection would take the focus.)
			const range = document.createRange();
			range.setStart(...place_of(start()));
			range.setEnd(...place_of(end()));
			CSS.highlights?.set(HIGHLIGHT, new Highlight(range));
		}
	};
	const draw = () => {
		show_text();
		show_selection();
	};
	/** Scrolls the picture when the caret has left the view, as the browser does for typing of its own. */
	const reveal_caret = () => {
		const [node, offset] = place_of(state.focus);
		const range = document.createRange();
		range.setStart(node, offset);
		// (No letter beside it, on an empty line: the <br> there.)
		const caret = range.getClientRects()[0] ?? element.querySelector("br")?.getBoundingClientRect();
		if (caret && document.activeElement === element) {
			const [area] = $canvas_area;
			const view = area.getBoundingClientRect();
			area.scrollBy(
				Math.max(0, caret.right + 2 - view.left - area.clientWidth) + Math.min(0, caret.left - 2 - view.left),
				Math.max(0, caret.bottom - view.top - area.clientHeight) + Math.min(0, caret.top - view.top),
			);
		}
	};
	const tell = () => {
		element.style.caretColor = typing.color; // as the letter typed next (D-045 Am. 3)
		const parts = selected();
		const style = parts.length ? style_of(parts[0]) : typing;
		on_caret(style, STYLE_KEYS.filter((key) => parts.some((part) => part[key] !== style[key])), state.align);
	};
	// #endregion

	// #region Changes
	/** Whose changes the last step holds, if more of them belong to it. @type {object | null} */
	let step_owner = null;
	const remember = (step = { state, typing }) => {
		undos.push(step);
		redos.length = 0;
		step_owner = null;
	};
	/**
	 * As the letter before it in the line, else as the one after it.
	 * @param {number} number
	 */
	const style_at = (number) => {
		const text = text_of(state.runs);
		const letter = (number > 0 && text[number - 1] !== "\n") || number === text.length ? number - 1 : number;
		const [run] = slice_runs(state.runs, letter, letter + 1);
		return run ? style_of(run) : typing;
	};
	/** After a change of the text by the user: the text box and the bar follow. */
	const changed = () => {
		show_text();
		tell();
		element.dispatchEvent(new Event("input", { bubbles: true }));
		show_selection(); // (after the box has its size: the browser lays out the page for it)
		reveal_caret(); // (the box has grown)
	};
	/**
	 * @param {number} from
	 * @param {number} to
	 * @param {TextRun[]} added
	 * @param {number} [caret] after them
	 */
	const replace = (from, to, added, caret = from + text_of(added).length) => {
		remember();
		state = { ...state, runs: join_runs(slice_runs(state.runs, 0, from), added, slice_runs(state.runs, to)), anchor: caret, focus: caret };
		typing = added.length ? style_of(added.at(-1)) : style_at(caret);
		changed();
	};
	/**
	 * @param {Step[]} from
	 * @param {Step[]} to
	 * @returns {boolean} there was a step
	 */
	const go = (from, to) => {
		const step = from.pop();
		step_owner = null;
		if (step) {
			to.push({ state, typing });
			({ state, typing } = step);
			changed();
		}
		return Boolean(step);
	};
	/** Before a change from outside of it: the page takes over the word being composed, as a step. */
	const end_composition = () => {
		if (composing) {
			element.blur(); // (nothing else ends it)
			element.focus({ preventScroll: true });
		}
	};
	const undo = () => {
		end_composition();
		return go(undos, redos);
	};
	const redo = () => {
		end_composition();
		return go(redos, undos);
	};
	/**
	 * Changes the selected text, or what is typed next. The caller triggers
	 * "option-changed", which draws the text box.
	 * @param {Partial<TextStyle> & { align?: State["align"] }} changes
	 * @param {object | null} [owner] all its changes in a row are one step: a size that is typed goes over
	 * 16 and 163 to 1638
	 */
	const apply = ({ align = state.align, ...changes }, owner = null) => {
		if (align !== state.align || state.anchor !== state.focus) {
			end_composition(); // (a style for what is typed next leaves it alone)
		}
		if (!composing && document.activeElement === element) {
			read_selection();
		}
		const from = start();
		const to = end();
		const keys = /** @type {(keyof TextStyle)[]} */ (Object.keys(changes));
		if (align !== state.align || selected().some((run) => keys.some((key) => run[key] !== changes[key]))) {
			if (!owner || owner !== step_owner) {
				remember();
				step_owner = owner;
			}
			state = {
				...state,
				align,
				runs: join_runs(slice_runs(state.runs, 0, from), selected().map((run) => ({ ...run, ...changes })), slice_runs(state.runs, to)),
			};
		}
		typing = { ...typing, ...changes };
		if (!composing) {
			draw();
		}
		tell();
	};
	// #endregion

	// #region What the browser tells
	/** @returns {boolean} the selection is another one than we knew */
	const read_selection = () => {
		const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection();
		if (!element.contains(anchorNode) || !element.contains(focusNode)) {
			return false;
		}
		const anchor = number_of(anchorNode, anchorOffset);
		const focus = number_of(focusNode, focusOffset);
		if (anchor === state.anchor && focus === state.focus) {
			return false; // (a style set for what is typed next stays)
		}
		state = { ...state, anchor, focus };
		typing = anchor === focus ? style_at(focus) : style_of(selected()[0]);
		return true;
	};
	const on_selection_change = () => {
		if (!composing && document.activeElement === element && read_selection()) {
			tell();
		}
	};
	document.addEventListener("selectionchange", on_selection_change);
	// WHY not after a press: the browser puts the caret there itself; a selection
	// brought back in between would count as pressed on, to be dragged.
	let pressed = false;
	element.addEventListener("mousedown", (event) => {
		pressed = true;
		setTimeout(() => {
			pressed = false;
			// A size typed in the bar without Enter counts as this press leaves its
			// field: the text is drawn anew, and the browser finds no place.
			if (document.activeElement === element && !element.contains(getSelection().anchorNode)) {
				const number = number_at(event) ?? state.focus;
				getSelection().collapse(...place_of(number));
			}
		});
	});
	element.addEventListener("focus", () => {
		if (pressed) {
			CSS.highlights?.delete(HIGHLIGHT);
		} else {
			show_selection();
		}
	});
	element.addEventListener("blur", () => {
		// ("selectionchange" comes too late for this. Composed text ends by itself.)
		if (!composing) {
			if (read_selection()) {
				tell();
			}
			show_selection();
		}
	});

	element.addEventListener("beforeinput", (event) => {
		if (composing || event.isComposing || !event.cancelable) {
			return; // read back below
		}
		event.preventDefault();
		read_selection(); // ("selectionchange" may still be on its way)
		const { inputType: type } = event;
		if (type === "historyUndo" || type === "historyRedo") {
			(type === "historyUndo" ? undo : redo)();
			return;
		}
		// What it is about: the selection, the letter or word to delete, the word
		// the spelling checker corrects.
		const [range] = event.getTargetRanges();
		const from = range ? number_of(range.startContainer, range.startOffset) : start();
		const to = range ? number_of(range.endContainer, range.endOffset) : end();
		if (type.startsWith("delete")) {
			if (from < to) {
				replace(from, to, []);
			}
		} else if (type.startsWith("insert")) {
			const text = type === "insertLineBreak" || type === "insertParagraph" ? "\n" :
				clean(event.data ?? event.dataTransfer?.getData("text/plain") ?? "");
			const [first] = slice_runs(state.runs, from, from + 1);
			if (text) {
				replace(from, to, [{ ...(from < to && first ? style_of(first) : typing), text }]);
			}
		}
	});

	element.addEventListener("compositionstart", () => {
		read_selection();
		composing = { state, typing };
	});
	element.addEventListener("compositionend", () => {
		const before = composing;
		composing = null;
		if (before && text_of(before.state.runs) !== text_of(state.runs)) {
			remember(before);
		}
		draw();
		tell();
	});
	/** The browser has written: finds the part that is new. */
	const read_back = () => {
		const before = text_of(state.runs);
		const after = element.textContent;
		const { focusNode, focusOffset } = getSelection();
		const caret = element.contains(focusNode) ? number_of(focusNode, focusOffset) : after.length;
		// The same at the end (never before the caret: "l" typed after "l"), and at the start.
		let tail = 0;
		while (tail < Math.min(after.length - caret, before.length) && before.at(-1 - tail) === after.at(-1 - tail)) {
			tail += 1;
		}
		let head = 0;
		while (head < Math.min(before.length, after.length) - tail && before[head] === after[head]) {
			head += 1;
		}
		// (Not in the middle of a character of two halves.)
		if (/[\ud800-\udbff]/.test(after[head - 1] ?? "")) {
			head -= 1;
		}
		if (/[\udc00-\udfff]/.test(after[after.length - tail] ?? "")) {
			tail -= 1;
		}
		const added = [{ ...typing, text: after.slice(head, after.length - tail) }];
		state = { ...state, runs: join_runs(slice_runs(state.runs, 0, head), added, slice_runs(state.runs, before.length - tail)), anchor: caret, focus: caret };
	};
	element.addEventListener("input", (event) => {
		if (event.isTrusted) {
			if (!composing) {
				remember();
			}
			shown = null;
			read_back();
			if (!composing) {
				draw();
			}
			tell();
		}
	});

	element.addEventListener("keydown", (event) => {
		const letter = event.key.toUpperCase();
		if ((event.ctrlKey || event.metaKey) && !event.altKey && (letter === "Z" || letter === "Y")) {
			event.preventDefault();
			if (!composing) {
				(letter === "Y" || event.shiftKey ? redo : undo)();
			}
		}
	});

	/** @param {DataTransfer} data @returns {TextRun[]} */
	const runs_in = (data) => {
		const html = data.getData("text/html");
		const formatted = html ? runs_from_html(html, typing, allowed) : [];
		return (formatted.length ? formatted : [{ ...typing, text: data.getData("text/plain") }])
			.map((run) => ({ ...run, text: clean(run.text) })).filter((run) => run.text);
	};
	/** @param {DataTransfer} data */
	const paste = (data) => {
		const added = runs_in(data);
		if (added.length && !composing) {
			replace(start(), end(), added);
		}
	};
	element.addEventListener("paste", (event) => {
		event.preventDefault();
		read_selection();
		paste(event.clipboardData);
	});
	/** @param {ClipboardEvent} event */
	const on_copy = (event) => {
		event.preventDefault();
		read_selection();
		if (state.anchor !== state.focus) {
			put_runs(event.clipboardData, selected());
			if (event.type === "cut" && !composing) {
				replace(start(), end(), []);
			}
		}
	};
	element.addEventListener("copy", on_copy);
	element.addEventListener("cut", on_copy);

	/** Text of this box is being dragged. */
	let dragging = false;
	element.addEventListener("dragstart", (event) => {
		dragging = true;
		read_selection();
		event.dataTransfer.clearData();
		put_runs(event.dataTransfer, selected());
	});
	element.addEventListener("dragend", () => { dragging = false; });
	element.addEventListener("drop", (event) => {
		if (event.dataTransfer.types.includes("Files")) {
			return; // the app opens it
		}
		event.preventDefault();
		const at = number_at(event);
		if (at === undefined || composing) {
			return;
		}
		const [from, to] = [start(), end()];
		const own = dragging;
		dragging = false; // ("dragend" does not come: what was dragged is drawn anew)
		if (!own || event.ctrlKey) {
			const added = runs_in(event.dataTransfer);
			if (added.length) {
				replace(at, at, added);
			}
		} else if (at < from || at > to) {
			// Moved: one step for Undo. The text between the two places changes sides.
			const moved = selected();
			const between = at < from ? slice_runs(state.runs, at, from) : slice_runs(state.runs, to, at);
			replace(Math.min(at, from), Math.max(at, to), at < from ? [...moved, ...between] : [...between, ...moved],
				at < from ? at + to - from : at);
		}
		element.focus({ preventScroll: true });
	});
	// #endregion

	typing = style_at(state.focus);
	draw();

	return {
		element,
		get text() {
			return text_of(state.runs);
		},
		get runs() {
			return state.runs;
		},
		get_css: () => ({
			whiteSpace: "pre-wrap",
			overflowWrap: "break-word",
			// WHY 0: every line is as high as the letters in it need; the box's own
			// font would be a lower limit.
			fontSize: "0",
			lineHeight: "0",
			minWidth: `${3 * Math.min(...state.runs.map((run) => run.size), state.runs.length ? Infinity : typing.size)}pt`,
		}),
		get_content,
		destroy() {
			document.removeEventListener("selectionchange", on_selection_change);
			CSS.highlights?.delete(HIGHLIGHT);
		},
		apply,
		paste,
		undo,
		redo,
		tell,
		can_undo: () => undos.length > 0 || composing !== null,
		can_redo: () => redos.length > 0,
	};
}

export { make_text_editor };
