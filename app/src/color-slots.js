// @ts-check
/* global selected_colors */
// Which color a mouse button has: the one place that decides (D-064).
//
// The engine keeps two colors, "foreground" and "background": Color 1 and
// Color 2 in the Just UI. In the Win98 UI the left button always has the
// foreground color, the right one the background color. In the Just UI one of
// them is selected, as in Windows 11 Paint: the left button has that one, the
// right button the other.
//
// An empty place (erased, left by a moved selection, new on a bigger canvas) has
// neither in the Just UI: see get_empty_color().

/** @typedef {"foreground" | "background"} MainColorSlot */

/** The one selected in the Just UI; kept while a Win98 theme is on. @type {MainColorSlot} */
let selected_slot = "foreground";
/** Whether the UI in use lets the user select one: only Just. */
let can_select = false;

/**
 * @param {boolean} [right_button] of the mouse; without it: the left one, typing, a key
 * @returns {{ main: MainColorSlot, other: MainColorSlot }} `main`: what it draws with and what it sets;
 * `other`: the second color of what is drawn (a shape's fill, the background of text)
 */
function get_color_slots(right_button = false) {
	const selected = can_select ? selected_slot : "foreground";
	const unselected = selected === "foreground" ? "background" : "foreground";
	return right_button ? { main: unselected, other: selected } : { main: selected, other: unselected };
}

/** @param {MainColorSlot} slot */
function select_color_slot(slot) {
	selected_slot = slot;
}

/** @param {boolean} on the Just UI comes or goes */
function set_color_slots_selectable(on) {
	can_select = on;
}

/**
 * What an opaque picture has where nothing is: what was there is erased or moved away, the
 * canvas got bigger, the picture slanted. The Win98 UI: the background color. The Just UI:
 * white, whichever color is selected, as in Windows 11 Paint, where the picture lies on a
 * white canvas and that shows (D-065). We have no layers yet, so the white is painted.
 * @returns {string | CanvasPattern}
 */
const get_empty_color = () => (can_select ? "#ffffff" : selected_colors.background);

/** Ctrl draws with a third color, which only the Win98 UI has and shows. */
const has_third_color = () => !can_select;

export { get_color_slots, get_empty_color, has_third_color, select_color_slot, set_color_slots_selectable };
