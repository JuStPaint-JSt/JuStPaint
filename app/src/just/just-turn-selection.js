// @ts-check
// The round handle over a selection turns it, as in Windows 11 Paint (D-081): its frame turns too,
// and its handles work in that.
// WHY the selection itself stays upright: moving, copying, cropping, saving and the history all take
// `selection.canvas` at x, y. So what is turned is drawn into a new canvas around it, always from
// the pixels as they were before (turning twice must not blur them twice), and only the frame that is shown is turned.
import { Handles } from "../Handles.js";
import { get_tool_by_id, make_or_update_undoable } from "../functions.js";
import { free_canvas, get_icon_for_tool, make_canvas, turn } from "../helpers.js";
import { TOOL_SELECT } from "../tools.js";
import { follow_turning, make_turning_handle } from "./just-open-shape.js";
import { el } from "./just-ui.js";

/** @typedef {import("../OnCanvasSelection.js").OnCanvasSelection} OnCanvasSelection */
/**
 * @typedef {object} Turned
 * @property {PixelCanvas} upright its pixels before
 * @property {SelectionOutline | null} outline of a free-form selection, before
 * @property {number} width as it is shown, in its own direction
 * @property {number} height
 * @property {number} angle radians, clockwise
 * @property {{ x: number, y: number }} middle exactly, when the selection was drawn at `at`
 * @property {{ x: number, y: number }} at
 * @property {HTMLElement} frame
 * @property {Handles} handles
 */
/** @type {WeakMap<OnCanvasSelection, Turned>} */
const turned_selections = new WeakMap();

/**
 * WHY not always from its box: that one is at whole pixels, and a selection that is turned
 * again and again would wander off.
 * @param {OnCanvasSelection} selection
 */
function middle_of(selection) {
	const { x, y, width, height } = selection;
	const turned = turned_selections.get(selection);
	return turned ?
		{ x: turned.middle.x + x - turned.at.x, y: turned.middle.y + y - turned.at.y } :
		{ x: x + width / 2, y: y + height / 2 };
}

/**
 * Draws the selection anew, as `turned` says, around a point.
 * @param {OnCanvasSelection} selection
 * @param {Turned} turned
 * @param {{ x: number, y: number }} middle
 */
function draw_turned(selection, turned, middle) {
	const { upright, outline, width, height, angle } = turned;
	const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
	const canvas = make_canvas(Math.max(1, Math.round(width * cos + height * sin)), Math.max(1, Math.round(width * sin + height * cos)));
	const { ctx } = canvas;
	ctx.imageSmoothingEnabled = false; // (no half covered pixels, as in Paint)
	ctx.translate(canvas.width / 2, canvas.height / 2);
	ctx.rotate(angle);
	ctx.drawImage(upright, -width / 2, -height / 2, width, height);
	turned_selections.delete(selection);
	// (Given back at once: turning a big selection makes two of them for every frame.)
	const replaced = [selection.source_canvas, selection.canvas];
	selection.replace_source_canvas(canvas);
	replaced.forEach(free_canvas);
	turned_selections.set(selection, turned);
	selection.x = Math.round(middle.x - canvas.width / 2);
	selection.y = Math.round(middle.y - canvas.height / 2);
	turned.middle = middle;
	turned.at = { x: selection.x, y: selection.y };
	selection.set_outline(outline && {
		width: canvas.width,
		height: canvas.height,
		points: outline.points.map(({ x, y }) => turn({
			x: (canvas.width - width) / 2 + x / outline.width * width,
			y: (canvas.height - height) / 2 + y / outline.height * height,
		}, { x: canvas.width / 2, y: canvas.height / 2 }, angle)),
	});
	selection.position();
	const { style } = turned.frame;
	style.width = `${width / canvas.width * 100}%`;
	style.height = `${height / canvas.height * 100}%`;
	style.rotate = `${angle}rad`;
	$(turned.frame).triggerHandler("update");
}

/**
 * One step of the history for all of it, as moving a selection has.
 * @param {() => void} change
 */
function change_selection(change) {
	make_or_update_undoable({
		match: ({ name }) => name === "Turn Selection",
		name: "Turn Selection",
		update_name: true,
		icon: get_icon_for_tool(get_tool_by_id(TOOL_SELECT)),
		soft: true,
	}, change, () => null);
}

/** @param {OnCanvasSelection} selection */
function start_turning(selection) {
	const frame = el("div", "turned-frame");
	/** @type {Turned} */
	const turned = {
		upright: make_canvas(selection.source_canvas),
		outline: selection.outline,
		width: selection.width,
		height: selection.height,
		angle: 0,
		middle: middle_of(selection),
		at: { x: selection.x, y: selection.y },
		frame,
		handles: new Handles({
			$handles_container: $(frame),
			outset: 2,
			get_angle: () => turned.angle,
			get_rect: () => {
				const { x, y } = middle_of(selection);
				return { x: x - turned.width / 2, y: y - turned.height / 2, width: turned.width, height: turned.height };
			},
			set_rect: ({ x, y, width, height }) => {
				change_selection(() => {
					Object.assign(turned, { width, height });
					draw_turned(selection, turned, { x: x + width / 2, y: y + height / 2 });
				});
			},
		}),
	};
	frame.append(make_handle(selection));
	selection.$el.addClass("turned").append(frame);
	return turned;
}

/** @param {OnCanvasSelection} selection */
function make_handle(selection) {
	const handle = make_turning_handle();
	handle.addEventListener("pointerdown", (event) => {
		if (event.button !== 0) { return; }
		event.preventDefault();
		event.stopPropagation(); // (else a new selection begins)
		selection.$el.addClass("turning");
		const middle = middle_of(selection);
		let has_turned = false;
		follow_turning(selection.$el[0], (angle) => {
			if (!selection.$el[0].isConnected) { return; } // (Delete, Escape or Ctrl+Z meanwhile)
			const turned = turned_selections.get(selection) ?? start_turning(selection);
			turned.angle = angle;
			draw_turned(selection, turned, middle);
			has_turned = true;
		}, () => {
			selection.$el.removeClass("turning");
			// (The history copies the pixels: once, not for every move.)
			if (has_turned && selection.$el[0].isConnected) {
				change_selection(() => { });
			}
		});
	});
	return handle;
}

/**
 * Every selection gets the round handle, also one that comes back with Undo (upright then, as it is stored).
 * @param {OnCanvasSelection} selection
 */
const make_turnable = (selection) => { selection.$el.append(make_handle(selection)); };

/**
 * Its pixels were changed by something else (Flip, Resize, Invert): from now on these are the upright ones.
 * @param {OnCanvasSelection} selection
 */
function forget_turned(selection) {
	const turned = turned_selections.get(selection);
	if (turned) {
		turned_selections.delete(selection);
		turned.handles.destroy();
		turned.frame.remove();
		selection.$el.removeClass("turned");
	}
}

/** For the Win98 UI, which has no such handle. @param {OnCanvasSelection} selection */
function make_not_turnable(selection) {
	forget_turned(selection);
	selection.$el.children(".turning-handle").remove();
}

export { forget_turned, make_not_turnable, make_turnable };
