// @ts-check
/* global $canvas_area, $status_position, $status_size, current_history_node, main_canvas, main_ctx, selected_colors, selected_tools, stroke_size, update_fill_and_stroke_colors_and_lineWidth */
// A new shape stays open to changes until a click elsewhere, as in Windows 11 Paint (D-072):
// a frame with handles moves and resizes it, and it takes other colors, another outline, fill
// and size.
// WHY the picture always has it: saving, autosave, Undo and the Image menu need not know. The
// frame takes the shape off the picture and shows it as while it was drawn the first time
// (draw), then puts it back, into the same step of the history (drop).
import { Handles } from "../Handles.js";
import { OnCanvasObject } from "../OnCanvasObject.js";
import { get_color_slots, select_color_slot } from "../color-slots.js";
import { undo, update_helper_layer } from "../functions.js";
import { $G, to_canvas_coords } from "../helpers.js";
import { box_around, draw_part_of_snapshot, take_snapshot } from "../picture-snapshots.js";
import { tools } from "../tools.js";

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */

/** @type {OpenShape | null} */
let open_shape = null;

/**
 * @param {Point} from
 * @param {Point} to
 * @returns {Rect}
 */
const rect_around = (from, to) => ({
	x: Math.min(from.x, to.x),
	y: Math.min(from.y, to.y),
	// (A horizontal line has no height, but its frame does.)
	width: Math.max(1, Math.abs(to.x - from.x)),
	height: Math.max(1, Math.abs(to.y - from.y)),
});

class OpenShape extends OnCanvasObject {
	/**
	 * @param {Tool} tool
	 * @param {Point} from
	 * @param {Point} to
	 * @param {import("../color-slots.js").MainColorSlot} outline the color it was drawn with
	 */
	constructor(tool, from, to, outline) {
		const { x, y, width, height } = rect_around(from, to);
		super(x, y, width, height, true);
		this.tool = tool;
		this.from = from;
		this.to = to;
		this.outline = outline;
		this.node = current_history_node;
		/** Where it is on the picture. */
		this.box = box_around([from, to], stroke_size * 2);
		this.style = this.get_style();
		this.$el.addClass("open-shape");
		this.position(true);

		this.handles = new Handles({
			$handles_container: this.$el,
			outset: 2,
			get_rect: () => this,
			constrain_rect: (rect, x_axis, y_axis) => ({
				...rect,
				// (The side across from the handle stays, however far the pointer goes.)
				x: x_axis < 0 ? this.x + this.width - rect.width : rect.x,
				y: y_axis < 0 ? this.y + this.height - rect.height : rect.y,
			}),
			set_rect: () => {}, // (on_drag has done it)
			on_drag: (rect) => {
				if (open_shape !== this) { return; } // (it was put down meanwhile)
				if (rect) {
					this.fit(rect);
				} else {
					this.drop();
				}
			},
		});
		this.$el.on("pointerdown", (event) => {
			if (event.button !== 0 || event.target !== this.$el[0]) { return; }
			const start = to_canvas_coords(event);
			const { x, y, width, height } = this;
			$G.on("pointermove.open-shape", (event) => {
				const { x: pointer_x, y: pointer_y } = to_canvas_coords(event);
				this.fit({
					x: Math.max(-width, Math.min(x + pointer_x - start.x, main_canvas.width)),
					y: Math.max(-height, Math.min(y + pointer_y - start.y, main_canvas.height)),
					width,
					height,
				});
			});
			$G.one("pointerup.open-shape", () => {
				$G.off("pointermove.open-shape");
				this.drop();
			});
		});
		$G.on("option-changed.open-shape", () => {
			const style = this.get_style();
			if (style.some((value, i) => value !== this.style[i])) {
				this.style = style;
				const in_a_drag = Boolean(this.tool.shape_canvas);
				this.draw();
				if (!in_a_drag) {
					this.drop();
				}
			}
		});
		// WHY while the event goes down: the press can draw the next shape right away.
		$canvas_area[0].addEventListener("pointerdown", close_from_outside, true);
		this.$el.triggerHandler("update");
	}
	get_style() {
		const { stroke, fill } = this.tool.$options;
		return [...Object.values(selected_colors), stroke_size, stroke, fill];
	}
	/** Draws it anew, over the picture: until drop() it is not on it. */
	draw() {
		if (!this.tool.shape_canvas) {
			this.tool.begin_shape();
			draw_part_of_snapshot(main_ctx, this.node.parent.picture, this.box);
			$G.triggerHandler("session-update"); // (a zoomed view shows the picture without it)
		}
		// Its outline keeps its color's place, whichever is selected now.
		const { main } = get_color_slots();
		select_color_slot(this.outline);
		update_fill_and_stroke_colors_and_lineWidth(this.tool, false);
		select_color_slot(main);
		this.tool.draw_shape(this.from, this.to);
		update_helper_layer();
	}
	/** Puts it back on the picture. */
	drop() {
		if (this.tool.shape_canvas) {
			this.box = this.tool.end_shape();
			this.node.picture = take_snapshot(this.node.parent.picture, this.box);
			$G.triggerHandler("session-update");
		}
	}
	/**
	 * Moves or resizes it.
	 * @param {Rect} rect
	 */
	fit(rect) {
		const from = { ...this.from };
		const to = { ...this.to };
		for (const [axis, length] of /** @type {const} */ ([["x", "width"], ["y", "height"]])) {
			const size = rect[length] === this[length] ? Math.abs(to[axis] - from[axis]) : rect[length];
			const [first, last] = to[axis] < from[axis] ? [to, from] : [from, to];
			first[axis] = rect[axis];
			last[axis] = rect[axis] + size;
		}
		Object.assign(this, rect, { from, to });
		this.draw();
		this.position(true);
		this.$el.triggerHandler("update");
	}
	/** It stays on the picture; from now on only Undo helps. */
	close() {
		this.drop();
		$G.off(".open-shape");
		$canvas_area[0].removeEventListener("pointerdown", close_from_outside, true);
		this.handles.destroy();
		this.destroy();
		$status_position.add($status_size).text("");
		open_shape = null;
	}
}

/** @param {PointerEvent} event */
function close_from_outside(event) {
	// (The middle button moves the view; the scroll bars are the canvas area's own.)
	const { left, top } = $canvas_area[0].getBoundingClientRect();
	const on_scroll_bar = event.clientX - left > $canvas_area[0].clientWidth || event.clientY - top > $canvas_area[0].clientHeight;
	if (event.button !== 1 && !on_scroll_bar && !open_shape.$el[0].contains(/** @type {Node} */ (event.target))) {
		open_shape.close();
	}
}

/** @type {Record<string, [number, number]>} */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * @param {KeyboardEvent} event
 * @returns {boolean} whether it was for the open shape
 */
function handle_open_shape_key(event) {
	if (!open_shape || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return false;
	}
	if (event.key in ARROWS) {
		const [x, y] = ARROWS[event.key];
		const { width, height } = open_shape;
		open_shape.fit({ x: open_shape.x + x, y: open_shape.y + y, width, height });
		open_shape.drop();
	} else if (event.key === "Enter") {
		open_shape.close();
	} else if (event.key === "Escape" || event.key === "Delete") {
		undo();
	} else {
		return false;
	}
	return true;
}

/** @type {Parameters<typeof import("../tools.js").set_shape_keeper>[0]} */
function keep_shape_open(tool, from, to, outline) {
	if (selected_tools.length === 1) {
		open_shape = new OpenShape(tool, from, to, outline);
	}
}

const close_open_shape = () => { open_shape?.close(); };
// The engine calls it before Undo, another tool and every other command.
for (const tool of tools) {
	if (tool.shape) {
		tool.end = close_open_shape;
	}
}

export { close_open_shape, handle_open_shape_key, keep_shape_open };
