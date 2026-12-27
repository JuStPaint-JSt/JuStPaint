// @ts-check
// A selection as in Windows 11 Paint (D-081): the round handle over it turns it, its frame turns too, and a
// dragged handle resizes it at once, in the direction of the frame.
// WHY the selection itself stays upright: moving, copying, cropping, saving and the history all take
// `selection.canvas` at x, y. So what is turned is drawn into a new canvas around it, and only the frame that
// is shown is turned. Always from the pixels as they were at first: turned twice, or made small and
// big again, nothing of them is lost.
import { Handles } from "../Handles.js";
import { get_tool_by_id, make_or_update_undoable } from "../functions.js";
import { free_canvas, get_icon_for_tool, make_canvas, turn } from "../helpers.js";
import { TOOL_SELECT } from "../tools.js";
import { ARROWS, follow_turning, make_turning_handle, stretch } from "./just-open-shape.js";
import { el } from "./just-ui.js";

/** @typedef {import("../OnCanvasSelection.js").OnCanvasSelection} OnCanvasSelection */
/**
 * What a selection was before it was turned or resized, and what became of it.
 * @typedef {object} Original
 * @property {PixelCanvas} pixels
 * @property {SelectionOutline | null} outline of a free-form selection
 * @property {number} width as it is shown, in its own direction
 * @property {number} height
 * @property {number} angle radians, clockwise
 * @property {{ x: number, y: number }} middle exactly, when the selection was drawn at `at`
 * @property {{ x: number, y: number }} at
 * @property {{ element: HTMLElement, handles: Handles } | null} frame once it was turned
 */
/** @type {WeakMap<OnCanvasSelection, Original>} */
const originals = new WeakMap();

/** @param {OnCanvasSelection} selection @returns {Original} */
function get_original(selection) {
	const { x, y, width, height, source_canvas, outline } = selection;
	return originals.get(selection) ?? {
		pixels: make_canvas(source_canvas),
		outline,
		width,
		height,
		angle: 0,
		middle: { x: x + width / 2, y: y + height / 2 },
		at: { x, y },
		frame: null,
	};
}

/**
 * WHY not from its box: that one is at whole pixels, and a selection that is turned
 * again and again would wander off.
 * @param {OnCanvasSelection} selection
 * @param {Original} original
 */
const middle_of = ({ x, y }, { middle, at }) => ({ x: middle.x + x - at.x, y: middle.y + y - at.y });

/**
 * Draws the selection anew, as `original` says, around a point.
 * @param {OnCanvasSelection} selection
 * @param {Original} original
 * @param {{ x: number, y: number }} middle
 */
function draw(selection, original, middle) {
	const { pixels, outline, width, height, angle } = original;
	const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
	const canvas = make_canvas(Math.max(1, Math.round(width * cos + height * sin)), Math.max(1, Math.round(width * sin + height * cos)));
	selection.lift();
	const { ctx } = canvas;
	ctx.imageSmoothingEnabled = false; // (no half covered pixels, as in Paint)
	ctx.translate(canvas.width / 2, canvas.height / 2);
	ctx.rotate(angle);
	ctx.scale(width / pixels.width, height / pixels.height);
	ctx.translate(-pixels.width / 2, -pixels.height / 2);
	// WHY a pattern, not drawImage(): that one softens the edges of a turned picture all the same.
	ctx.fillStyle = ctx.createPattern(pixels, "no-repeat");
	const [margin_x, margin_y] = [2 * pixels.width / width, 2 * pixels.height / height];
	ctx.fillRect(-margin_x, -margin_y, pixels.width + 2 * margin_x, pixels.height + 2 * margin_y);
	originals.delete(selection); // (or it would be forgotten: these are other pixels)
	// (Given back at once: a big selection makes two of them for every frame.)
	const replaced = [selection.source_canvas, selection.canvas];
	selection.replace_source_canvas(canvas);
	replaced.forEach(free_canvas);
	originals.set(selection, original);
	selection.x = Math.round(middle.x - canvas.width / 2);
	selection.y = Math.round(middle.y - canvas.height / 2);
	original.middle = middle;
	original.at = { x: selection.x, y: selection.y };
	selection.set_outline(outline && {
		width: canvas.width,
		height: canvas.height,
		points: outline.points.map(({ x, y }) => turn({
			x: (canvas.width - width) / 2 + x / outline.width * width,
			y: (canvas.height - height) / 2 + y / outline.height * height,
		}, { x: canvas.width / 2, y: canvas.height / 2 }, angle)),
	});
	selection.shown_size = { width: Math.round(width), height: Math.round(height) }; // (its own, not the upright box's)
	selection.position();
	if (original.frame) {
		const { style } = original.frame.element;
		style.width = `${width / canvas.width * 100}%`;
		style.height = `${height / canvas.height * 100}%`;
		style.rotate = `${angle}rad`;
		$(original.frame.element).triggerHandler("update");
	}
	selection.$el.triggerHandler("update");
}

/**
 * One step of the history for all of it, as moving a selection has. (The history copies the pixels: when
 * the button is released, not for every move.)
 * @param {"Turn Selection" | "Resize Selection"} step
 */
function add_to_history(step) {
	make_or_update_undoable({
		match: ({ name }) => name === step,
		name: step,
		update_name: true,
		icon: get_icon_for_tool(get_tool_by_id(TOOL_SELECT)),
		soft: true,
	}, () => {}, () => null); // (the picture under it stays)
}

/**
 * While a handle is dragged, of the selection's own ones or of the turned frame.
 * @param {OnCanvasSelection} selection
 * @param {{ x: number, y: number, width: number, height: number } | null} rect null: it was released
 */
function resize_selection(selection, rect) {
	if (!selection.$el[0].isConnected) { return; } // (Delete, Escape or Ctrl+Z meanwhile)
	if (rect) {
		const original = get_original(selection);
		Object.assign(original, { width: rect.width, height: rect.height });
		selection.$el.addClass("resizing");
		draw(selection, original, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
	} else if (selection.$el.hasClass("resizing")) {
		selection.$el.removeClass("resizing");
		add_to_history("Resize Selection");
	}
}

/**
 * Alt+arrow: 10 px wider or higher, or less; with Ctrl 1 px (D-097).
 * @param {OnCanvasSelection} selection
 * @param {string} key
 * @param {number} step
 */
function stretch_selection(selection, key, step) {
	const original = get_original(selection);
	const { width, height, angle } = original;
	const { x, y } = middle_of(selection, original);
	resize_selection(selection, stretch({ x: x - width / 2, y: y - height / 2, width, height }, angle, ARROWS[key], step));
	resize_selection(selection, null);
}

/**
 * The frame of a turned selection, with handles of its own.
 * @param {OnCanvasSelection} selection
 * @param {Original} original
 */
function make_frame(selection, original) {
	const element = el("div", "turned-frame");
	const handles = new Handles({
		$handles_container: $(element),
		outset: 2,
		get_angle: () => original.angle,
		get_rect: () => {
			const { x, y } = middle_of(selection, original);
			const { width, height } = original;
			return { x: x - width / 2, y: y - height / 2, width, height };
		},
		on_drag: (rect) => { resize_selection(selection, rect); },
		set_rect: () => {}, // (on_drag has done it)
	});
	element.append(make_handle(selection));
	// (Only inside the frame: a press in an empty corner of the upright box is one beside the selection.)
	element.addEventListener("pointerdown", (event) => {
		if (event.target === element) {
			selection.canvas_pointerdown(event);
		}
	});
	selection.$el.addClass("turned").append(element);
	return { element, handles };
}

/** The round handle. @param {OnCanvasSelection} selection */
function make_handle(selection) {
	const handle = make_turning_handle();
	handle.addEventListener("pointerdown", (event) => {
		if (event.button !== 0) { return; }
		event.preventDefault();
		event.stopPropagation(); // (else a new selection begins)
		selection.$el.addClass("turning");
		const original = get_original(selection);
		const middle = middle_of(selection, original);
		let has_turned = false;
		let { source_canvas } = selection;
		/** Not deleted, put down, or changed by something else meanwhile (Ctrl+"+", Ctrl+I). */
		const is_the_same = () => selection.$el[0].isConnected && selection.source_canvas === source_canvas;
		follow_turning(event, selection.$el[0], original.angle, (angle) => {
			if (!is_the_same()) { return; }
			original.frame ??= make_frame(selection, original);
			original.angle = angle;
			draw(selection, original, middle);
			({ source_canvas } = selection);
			has_turned = true;
		}, () => {
			selection.$el.removeClass("turning");
			if (has_turned && is_the_same()) {
				add_to_history("Turn Selection");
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
 * Its pixels were changed by something else (Flip, Resize and skew, Invert): from now on these are the first ones.
 * @param {OnCanvasSelection} selection
 */
function forget_original(selection) {
	const original = originals.get(selection);
	if (original) {
		originals.delete(selection);
		selection.shown_size = null;
		original.frame?.handles.destroy();
		original.frame?.element.remove();
		selection.$el.removeClass("turned");
	}
}

/** For the Win98 UI, which has no such handle. @param {OnCanvasSelection} selection */
function make_not_turnable(selection) {
	forget_original(selection);
	selection.$el.children(".turning-handle").remove();
}

export { forget_original, make_not_turnable, make_turnable, resize_selection, stretch_selection };
