// @ts-check
/* global $canvas_area, current_history_node, main_ctx, selected_tool */
// eslint-disable-next-line no-unused-vars -- (set here, read by the engine)
/* global history_node_to_cancel_to:writable, pointer_active:writable, pointer_over_canvas:writable, pointers:writable, saved:writable */
// Fingers on the picture in the Just UI (D-093): one draws, two move and zoom the picture, never
// both. The first finger waits a moment for a second one; what it did meanwhile is played back, so
// the engine gets either a whole stroke or nothing at all. Loaded where there is a touch screen.
import { cancel, update_helper_layer } from "../functions.js";
import { $G } from "../helpers.js";
import { get_ui_family } from "../theme.js";
import { TOOL_MAGNIFIER, TOOL_PICK_COLOR, TOOL_TEXT } from "../tools.js";
import { end_pinch, pinch, start_pinch } from "./just-zoom.js";

/** How long (ms) and how far (px) a finger waits for a second one. */
const WAIT = 100;
const SLOP = 8;
/** A stroke shorter than this (ms) was the start of something else: Redo does not bring it back. */
const ACCIDENT = 500;
/** The same where a second finger comes and the first one has moved: that was drawn on purpose sooner. */
const ACCIDENT_MOVED = 250;
/** Tools that leave nothing on the picture: a second finger always takes them back. */
const DRAWS_NOTHING = [TOOL_TEXT, TOOL_MAGNIFIER, TOOL_PICK_COLOR];

/** The first finger's press and moves, kept from the engine, what it pressed, and the text selected by then. @type {{ events: PointerEvent[], target: Element, selected: string, timer: number } | null} */
let waiting = null;
/** The finger the engine knows of: it draws or drags, since that press (the time of the event: a slow phone gets to it late). @type {{ last: PointerEvent, press: PointerEvent, has_moved: boolean, was_saved: boolean } | null} */
let drawing = null;
/** Where the fingers are that move the picture; one alone does nothing. @type {Map<number, PointerEvent>} */
const fingers = new Map();
/** The palm beside a pen. @type {Set<number>} */
const ignored = new Set();
let pen_is_down = false;
let is_playing_back = false;

/** The middle of the fingers, and how far the first two are apart. */
const measure = () => {
	const points = [...fingers.values()];
	const middle = (/** @type {"clientX" | "clientY"} */ side) => points.reduce((sum, point) => sum + point[side], 0) / points.length;
	const [a, b] = points;
	return { x: middle("clientX"), y: middle("clientY"), distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) };
};

/** Whether a finger is further from where it was pressed than one that lies still. @param {PointerEvent} press @param {PointerEvent} event */
const is_far = (press, event) => Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) >= SLOP;

/**
 * What is really under a finger. WHY not event.target: Chromium gives a press up to 16 px beside a text field to
 * the field ("touch adjustment"). The frame and the handles of a text box lie there, and were hardly ever hit.
 * @param {PointerEvent | Touch} finger
 */
const under = ({ clientX, clientY, target }) => document.elementFromPoint(clientX, clientY) ?? /** @type {Element} */ (target);
/** The text of an open box, if that is what was pressed. @param {Element} target */
const text_of = (target) => target.closest(".textbox-editor");

/** The fingers move the picture no more. */
function let_go() {
	end_pinch(); // (else the next one would begin with how this one stood)
	fingers.clear();
}
/** The first finger does not draw. */
function stop_waiting() {
	clearTimeout(waiting.timer);
	waiting = null;
}
/** Gives the engine what the first finger did. */
function play_back() {
	const { events, target, selected } = waiting;
	stop_waiting();
	const [press, last] = [events[0], events.at(-1)];
	const text = text_of(target);
	// (A long press has selected a word: Android's own gesture, and the finger goes on with it.)
	const is_selecting = !getSelection().isCollapsed && String(getSelection()) !== selected;
	// In the text a tap sets the caret, but a drag moves the box, or resizes it: its handles reach in under the text.
	const dragged = text && is_far(press, last) && !is_selecting &&
		(document.elementsFromPoint(press.clientX, press.clientY).find((element) => element.matches(".grab-region")) ?? text.parentElement);
	drawing = { last, press, has_moved: is_far(press, last), was_saved: saved };
	is_playing_back = true;
	for (const event of events) {
		(dragged || target).dispatchEvent(new PointerEvent(event.type, /** @type {PointerEventInit} */ (event)));
	}
	is_playing_back = false;
}

/** @param {PointerEvent} event what ends the stroke */
const is_short = ({ timeStamp }) => timeStamp - drawing.press.timeStamp < ACCIDENT;
/** Whether a second finger makes the first one's stroke the start of a pinch. @param {PointerEvent} second */
const is_pinch = (second) => DRAWS_NOTHING.includes(selected_tool.id) ||
	(second.timeStamp - drawing.press.timeStamp < (drawing.has_moved ? ACCIDENT_MOVED : ACCIDENT) &&
		// (Not the second tap that has finished a polygon: all of it would go.)
		!(selected_tool.draw_points && history_node_to_cancel_to && history_node_to_cancel_to !== current_history_node));
/** What was drawn stays, as a step of the history; what was dragged stays where it is. */
function finish_drawing() {
	drawing = null;
	$G.triggerHandler("pointerup");
	pointer_active = false;
	pointers = [];
}
/** Takes back the stroke, or ends what is being dragged. @param {PointerEvent} event */
function stop_drawing(event) {
	const is_accident = is_short(event) || DRAWS_NOTHING.includes(selected_tool.id);
	const { points, draw_points } = selected_tool;
	// (Only if this press set one: beside the picture, there is no state to go back to.)
	const has_points = Boolean(history_node_to_cancel_to && draw_points && points.length > 2);
	const { was_saved } = drawing;
	drawing = null;
	$G.triggerHandler("pointerup", ["canceling", is_accident || has_points]); // (cancel() alone knows only of strokes)
	if (has_points) {
		// Of a polygon or a curve only the point of this press goes: one zooms in to set the next one.
		points.pop();
		selected_tool.paint(main_ctx, points.at(-1).x, points.at(-1).y);
		history_node_to_cancel_to = null;
	} else {
		cancel(false, is_accident);
		saved ||= is_accident && was_saved; // (Fill has a step at once)
	}
	pointer_active = false;
	pointers = [];
}

/** @param {PointerEvent} event */
function on_down(event) {
	const { pointerId: id, pointerType: type } = event;
	if (is_playing_back || get_ui_family() !== "just") {
		return;
	}
	if (type === "touch" && event.isPrimary) {
		// No other finger is down, whatever became of its release.
		let_go();
		ignored.clear();
		if (drawing) {
			finish_drawing();
		}
	}
	if (!(event.target instanceof Node && $canvas_area[0].contains(event.target))) {
		return;
	}
	if (type === "pen") {
		// A palm that was there first.
		if (waiting) {
			ignored.add(waiting.events[0].pointerId);
			stop_waiting();
		} else if (drawing) {
			ignored.add(drawing.last.pointerId);
			stop_drawing(event);
		}
		fingers.forEach((_finger, finger) => { ignored.add(finger); });
		let_go();
		pen_is_down = true;
	}
	if (type !== "touch") {
		return;
	}
	event.stopPropagation();
	if (pen_is_down) {
		ignored.add(id);
		return;
	}
	if (document.querySelector(".menu-button[aria-expanded='true']")) {
		// It closes the menu, as beside a list, and draws nothing.
		document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		fingers.set(id, event);
		return;
	}
	const first = waiting?.events.at(-1) ?? drawing?.last;
	if (!first && !fingers.size) {
		const target = under(event);
		// (In the text only a move or the release tells what the finger wants.)
		waiting = { events: [event], target, selected: String(getSelection()), timer: text_of(target) ? 0 : window.setTimeout(play_back, WAIT) };
		return;
	}
	if (waiting) {
		stop_waiting();
	} else if (drawing && is_pinch(event)) {
		stop_drawing(event);
	} else if (drawing) {
		finish_drawing();
	}
	if (first) {
		fingers.set(first.pointerId, first);
	}
	fingers.set(id, event);
	start_pinch(measure());
	pointer_over_canvas = false; // (a brush would show itself under the fingers)
	update_helper_layer();
}

/** Another finger or a palm while something is drawn or dragged: the engine would take it for that one. @param {PointerEvent} event */
const is_beside = ({ pointerType, target }) => pointerType === "touch" && Boolean(drawing || pen_is_down) && !(target instanceof HTMLInputElement);

/** @param {PointerEvent} event */
function on_move(event) {
	const { pointerId: id } = event;
	if (is_playing_back) {
		return;
	}
	if (waiting?.events[0].pointerId === id) {
		event.stopPropagation();
		waiting.events.push(event);
		if (is_far(waiting.events[0], event)) {
			play_back();
		}
	} else if (fingers.has(id)) {
		event.stopPropagation();
		fingers.set(id, event);
		if (fingers.size > 1) {
			pinch(measure());
		}
	} else if (drawing?.last.pointerId === id) {
		drawing.last = event;
		drawing.has_moved ||= is_far(drawing.press, event);
	} else if (ignored.has(id) || is_beside(event)) {
		event.stopPropagation();
	}
}

/** @param {PointerEvent} event also a "pointercancel": the system has taken the touch */
function on_up(event) {
	const { pointerId: id, pointerType, type } = event;
	if (pointerType === "pen") {
		pen_is_down = false;
	} else if (waiting?.events[0].pointerId === id) {
		if (type === "pointercancel") {
			event.stopPropagation();
			stop_waiting();
		} else {
			play_back(); // (a tap; the release itself comes next)
			drawing = null;
		}
	} else if (fingers.delete(id)) {
		event.stopPropagation();
		if (fingers.size > 1) {
			start_pinch(measure());
		} else {
			end_pinch();
		}
	} else if (drawing?.last.pointerId === id) {
		if (type === "pointercancel" && is_short(event)) {
			event.stopPropagation();
			stop_drawing(event);
		}
		drawing = null;
	} else if (ignored.delete(id) || is_beside(event)) {
		event.stopPropagation();
	}
}

window.addEventListener("pointerdown", on_down, true);
window.addEventListener("pointermove", on_move, true);
window.addEventListener("pointerup", on_up, true);
window.addEventListener("pointercancel", on_up, true);
// WHY: the browser makes gestures of its own out of touches. After a quick stroke it waited for a "fling" to
// end and threw the next tap away, e.g. on the toolbar. (Text needs them: they set its caret.)
$canvas_area[0].addEventListener("touchstart", (event) => {
	if (event.cancelable && get_ui_family() === "just" && !text_of(under(event.changedTouches[0]))) {
		event.preventDefault();
	}
}, { passive: false });
$canvas_area[0].addEventListener("touchmove", (event) => {
	if (event.cancelable && (drawing || fingers.size)) { // (it began in the text and was no tap)
		event.preventDefault();
	}
}, { passive: false });
