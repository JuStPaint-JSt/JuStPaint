// @ts-check
// Formatted text from other programs, for the text editor (D-045): the HTML of the
// clipboard or of a drop becomes runs. It is only read, never shown: what is in a
// <template> belongs to no page, so it runs and loads nothing, and only the text
// and the styles below are taken from it. Elements, classes, style sheets,
// pictures and links stay behind.
// (WHY not DOMParser: its documents still act on <base>, which our CSP reports.)
import { get_rgba_from_color } from "../helpers.js";

/** @typedef {import("./just-text-editor.js").TextStyle} TextStyle */
/**
 * What a text may have here.
 * @typedef {object} Allowed
 * @property {(names: string[]) => string | undefined} font the first installed one
 * @property {(pt: number) => number} size the nearest possible
 */

const names = (/** @type {string} */ list) => new Set(list.split(" "));
/** Their text is not the page's. */
const SKIPPED = names("audio button canvas datalist iframe math noscript object script select style svg template textarea title video");
/** Begin and end a line. */
const BLOCKS = names("address article aside blockquote center dd div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tr ul");
/** @type {[Set<string>, Partial<TextStyle>][]} */
const TAGS = [
	[names("b strong th h1 h2 h3 h4 h5 h6"), { bold: true }],
	[names("i em cite dfn var"), { italic: true }],
	[names("u ins"), { underline: true }],
	[names("s strike del"), { strikethrough: true }],
];
/** In pt. @type {Record<string, number>} */
const UNITS = { pt: 1, px: 0.75, pc: 12, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, rem: 12 };
/** @type {Record<string, number>} */
const SIZES = { "xx-small": 7, "x-small": 7.5, "small": 10, "medium": 12, "large": 13.5, "x-large": 18, "xx-large": 24, "xxx-large": 36 };

/**
 * The styles an element sets.
 * @param {HTMLElement} element
 * @param {TextStyle} style around it
 * @param {Allowed} allowed
 * @returns {TextStyle}
 */
function style_in(element, style, allowed) {
	const result = { ...style };
	for (const [tags, change] of TAGS) {
		if (tags.has(element.localName)) {
			Object.assign(result, change);
		}
	}
	const { style: css } = element;
	if (element.localName === "font") { // (LibreOffice still writes it)
		css.color ||= element.getAttribute("color") ?? "";
		css.fontFamily ||= element.getAttribute("face") ?? "";
		css.fontSize ||= Object.keys(SIZES)[Number(element.getAttribute("size"))] ?? "";
	}
	if (css.fontWeight) {
		result.bold = /^bold/.test(css.fontWeight) || Number(css.fontWeight) >= 600;
	}
	if (css.fontStyle) {
		result.italic = /^(italic|oblique)/.test(css.fontStyle);
	}
	// (A line around everything shows under this element too: "none" ends nothing.)
	result.underline ||= css.textDecorationLine.includes("underline");
	result.strikethrough ||= css.textDecorationLine.includes("line-through");
	if (css.color && !/^(inherit|unset|revert|currentcolor)|var\(/i.test(css.color)) {
		const [r, g, b, a] = get_rgba_from_color(css.color);
		if (a) {
			result.color = `rgb(${r}, ${g}, ${b})`;
		}
	}
	if (css.fontFamily) {
		const families = css.fontFamily.match(/"(?:[^"\\]|\\.)*"|[^",]+/g) ?? [];
		result.family = allowed.font(families.map((name) => name.trim().replace(/^"(.*)"$/, "$1"))) ?? style.family;
	}
	const [, number, unit] = /^([\d.]+)([a-z%]+)$/.exec(css.fontSize) ?? [];
	const pt = SIZES[css.fontSize] ?? Number(number) * (unit === "em" ? style.size : unit === "%" ? style.size / 100 : UNITS[unit]);
	if (pt > 0) {
		result.size = allowed.size(Math.round(pt * 2) / 2);
	}
	return result;
}

/**
 * @param {string} html
 * @param {TextStyle} style of text that has none of its own
 * @param {Allowed} allowed
 * @returns {TextRun[]}
 */
function runs_from_html(html, style, allowed) {
	/** @type {TextRun[]} */
	const runs = [];
	/** The letter before; the text begins like a line. */
	let last = "\n";
	/** A line has ended: a line break comes, if anything follows. */
	let line_ended = false;
	/**
	 * @param {string} text
	 * @param {TextStyle} style
	 */
	const add = (text, style) => {
		runs.push({ ...style, text: (line_ended ? "\n" : "") + text.replaceAll("\xa0", " ") });
		last = text.at(-1);
		line_ended = false;
	};
	/**
	 * @param {Node} parent
	 * @param {TextStyle} style
	 * @param {boolean} preformatted spaces and line breaks count
	 */
	const read = (parent, style, preformatted) => {
		for (const node of parent.childNodes) {
			if (node instanceof Text) {
				let text = node.data;
				if (!preformatted) {
					text = text.replace(/[ \t\n\r\f]+/g, " ");
					if (line_ended || last === " " || last === "\n") {
						text = text.replace(/^ /, "");
					}
				}
				if (text) {
					add(text, style);
				}
			} else if (node instanceof HTMLBRElement) {
				if (node.className !== "Apple-interchange-newline") { // (browsers mark the end with it)
					add("\n", style);
				}
			} else if (node instanceof HTMLElement && !SKIPPED.has(node.localName) && !node.hidden && node.style.display !== "none") {
				const { whiteSpace } = node.style;
				const is_block = BLOCKS.has(node.localName);
				if (is_block) {
					line_ended ||= last !== "\n";
				} else if (/^t[dh]$/.test(node.localName) && node.previousElementSibling) {
					add("\t", style);
				}
				read(node, style_in(node, style, allowed), whiteSpace ? /pre|break-spaces/.test(whiteSpace) : preformatted || node.localName === "pre");
				if (is_block) {
					line_ended ||= last !== "\n";
				}
			}
		}
	};
	const template = document.createElement("template");
	template.innerHTML = html;
	read(template.content, style, false);
	return runs;
}

export { runs_from_html };
