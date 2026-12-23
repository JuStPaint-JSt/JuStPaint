// @ts-check
// Which color a mouse button has: the one place that decides (D-064).
//
// The engine keeps two colors, "foreground" and "background": Color 1 and
// Color 2 in the Just UI. In the Win98 UI the left button always has the
// foreground color, the right one the background color. In the Just UI one of
// them is selected, as in Windows 11 Paint: the left button has that one, the
// right button the other.
//
// What has Color 2 whichever is selected (the eraser, what a moved selection
// leaves, a bigger canvas) does not ask here: `selected_colors.background`.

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

/** Ctrl draws with a third color, which only the Win98 UI has and shows. */
const has_third_color = () => !can_select;

export { get_color_slots, has_third_color, select_color_slot, set_color_slots_selectable };
