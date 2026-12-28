// @ts-check
/* global $canvas_area, $status_position, $status_size, current_history_node, magnification, main_canvas, main_ctx, selected_colors, selected_tools, shift_lock, stroke_size:writable, update_fill_and_stroke_colors_and_lineWidth */
// A new shape stays open to changes until a click elsewhere, as in Windows 11 Paint (D-072):
// a frame with handles moves and resizes it, and it takes other colors, another outline, fill
// and size. The round handle over it turns it. A line has only a handle at each end.
// WHY the picture always has it: saving, autosave, Undo and the Image menu need not know. The
// frame takes the shape off the picture and shows it as while it was drawn the first time
// (draw), then puts it back, into the same step of the history (drop).
import { set_picture, touch_layer } from "../layers.js";
import { Handles } from "../Handles.js";
import { OnCanvasObject } from "../OnCanvasObject.js";
import { get_color_slots, select_color_slot } from "../color-slots.js";
import { undo, update_helper_layer } from "../functions.js";
import { $G, to_canvas_coords, turn } from "../helpers.js";
import { box_around, draw_part_of_snapshot, take_snapshot, union } from "../picture-snapshots.js";
import { TOOL_LINE, clear_box, give_back_shape_canvas, take_shape_canvas, tools } from "../tools.js";
import { shape_textures } from "./just-ribbon.js";
import { el, is_control, svg_el } from "./just-ui.js";

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */

/** @type {OpenShape | null} */
let open_shape = null;

// #region Trying on: what a click would do, shown while the pointer is over a style, a size or a color
/** @typedef {{ put_on: () => void, canvas: PixelCanvas, box: import("../picture-snapshots.js").PictureBox, draw_on: (ctx: CanvasRenderingContext2D) => void }} Trial */
/** What the pointer is over: puts it on, as the click does. @type {(() => void) | null} */
let tried = null;
/** The open shape with it, once it is drawn. @type {Trial | null} */
let trial = null;
/**
 * Shows the open shape as it would look, at once, as Windows 11 Paint does.
 * WHY only the view has it (just-preview.js), not the picture: an autosave can come at any time, and would store it.
 * @param {() => void} put_on changes options of the shapes, their size or a color, and tells nobody
 */
function try_on(put_on) {
	if (open_shape) {
		tried = put_on;
		update_helper_layer(); // (drawn in the next frame: of all the pointer goes over by then only the last)
	}
}
function stop_trying() {
	if (tried) {
		tried = null;
		if (trial) {
			give_back_shape_canvas(trial.canvas, trial.box);
			trial = null;
		}
		update_helper_layer();
	}
}
/** For the view, in every frame. */
function get_trial() {
	if (!tried || open_shape.tool.shape_canvas) { // (it is not on the picture: being dragged)
		return null;
	}
	if (trial?.put_on !== tried) {
		const canvas = trial?.canvas ?? take_shape_canvas();
		clear_box(canvas.ctx, trial?.box);
		trial = open_shape.draw_trial(tried, canvas);
	}
	return trial;
}
const has_open_shape = () => Boolean(open_shape);

/** All that says how a shape looks. @returns {() => void} puts it back */
function keep_style() {
	const options = tools.filter((tool) => tool.shape || tool.draw_points).map(({ $options }) => ({ $options, stroke: $options.stroke, fill: $options.fill }));
	const [textures, colors, size] = [{ ...shape_textures }, { ...selected_colors }, stroke_size];
	return () => {
		options.forEach(({ $options, stroke, fill }) => { Object.assign($options, { stroke, fill }); });
		Object.assign(shape_textures, textures);
		Object.assign(selected_colors, colors);
		stroke_size = size;
	};
}
// #endregion

// #region Turning, also of a selection (just-turn-selection.js) and a text box
/** With Shift: 15 degrees. */
const ANGLE_STEP = Math.PI / 12;
/** The round handle over a frame. */
const make_turning_handle = () => el("div", "turning-handle", [svg_el("svg", { viewBox: "0 0 26 26" }, [
	svg_el("circle", { cx: "13", cy: "13", r: "12.5" }),
	svg_el("path", { d: "M5.5 14v-1a7.5 7.5 0 1 1 12 6M16 15.5V20h4.5" }),
	svg_el("circle", { cx: "13", cy: "13", r: "1.5" }),
])]);
/**
 * From a press of the round handle until the button is released. Pressed beside its middle nothing
 * jumps, as in Paint: what counts is how far the pointer goes around (D-087).
 * @param {PointerEvent} press
 * @param {HTMLElement} element what is turned, around its middle
 * @param {number} start_angle how far it is turned already (radians, clockwise)
 * @param {(angle: number) => void} go
 * @param {() => void} end
 */
function follow_turning(press, element, start_angle, go, end) {
	// (In screen pixels: in the picture's own a small shape would turn in jumps.)
	const { left, top, width, height } = element.getBoundingClientRect();
	const { left: canvas_left, top: canvas_top } = window.canvas_bounding_client_rect;
	const [x, y] = [(left + width / 2 - canvas_left) / magnification, (top + height / 2 - canvas_top) / magnification];
	/** Where the pointer is around the middle. (The wheel can scroll or zoom meanwhile.) @param {{ clientX: number, clientY: number }} pointer */
	const angle_of = ({ clientX, clientY }) => {
		const canvas = window.canvas_bounding_client_rect;
		return Math.atan2(clientX - canvas.left - x * magnification, canvas.top + y * magnification - clientY);
	};
	const offset = start_angle - angle_of(press);
	$G.on("pointermove.turning", (event) => {
		const angle = angle_of(/** @type {{ clientX: number, clientY: number }} */ (event)) + offset;
		const whole = 2 * Math.PI * Math.round(angle / (2 * Math.PI)); // (-180 to 180 degrees)
		go((event.shiftKey || shift_lock ? Math.round(angle / ANGLE_STEP) * ANGLE_STEP : angle) - whole);
	});
	$G.one("pointerup.turning", () => {
		$G.off("pointermove.turning");
		end();
	});
}
/**
 * A text box gets the round handle (D-087); the rest is the engine's.
 * @param {Parameters<import("../OnCanvasTextBox.js").TextBarHook["show"]>[0]} textbox
 */
function make_text_turnable(textbox) {
	const { $el } = textbox;
	if ($el.children(".turning-handle").length) { return; }
	const handle = make_turning_handle();
	handle.addEventListener("pointerdown", (event) => {
		if (event.button !== 0) { return; }
		$el.addClass("turning");
		follow_turning(event, $el[0], textbox.angle, (angle) => {
			if ($el[0].isConnected) { // (not after Escape or Ctrl+Z meanwhile)
				textbox.turn_to(angle);
			}
		}, () => { $el.removeClass("turning"); });
	});
	$el.append(handle);
}
// #endregion

/**
 * @param {Point[]} points
 * @returns {Rect}
 */
const rect_around = (points) => {
	const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
	const [x, y] = [Math.min(...xs), Math.min(...ys)];
	// (A flat shape has no height, but its frame does.)
	return { x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y) };
};

class OpenShape extends OnCanvasObject {
	/**
	 * @param {Tool} tool
	 * @param {Point[]} points
	 * @param {import("../color-slots.js").MainColorSlot} outline the color it was drawn with
	 */
	constructor(tool, points, outline) {
		// (A curve's frame goes around the points that bend it too, as Paint's.)
		const rect = rect_around(points);
		super(rect.x, rect.y, rect.width, rect.height, true);
		this.tool = tool;
		this.points = points;
		/** As it was drawn. */
		this.drawn = { rect, points };
		this.outline = outline;
		this.node = current_history_node;
		/** Where it is on the picture. */
		this.box = this.get_box();
		this.style = this.get_style();
		this.$el.addClass("open-shape");
		/** Of a line: what can be pressed to move it, and the handles. @type {{ body: SVGLineElement, ends: HTMLElement[] } | null} */
		this.line = tool.id === TOOL_LINE ? this.make_line_handles() : null;
		this.position(true);

		this.handles = this.line ? null : new Handles({
			$handles_container: this.$el,
			outset: 2,
			get_rect: () => this,
			get_angle: () => this.angle,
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
		if (!this.line) {
			this.add_turning_handle();
		}
		this.$el.on("pointerdown", (event) => {
			if (event.button !== 0 || event.target !== (this.line?.body ?? this.$el[0])) { return; }
			const start = to_canvas_coords(event);
			const { x, y, width, height } = this;
			this.follow_pointer((pointer) => {
				this.fit({
					x: Math.max(-width, Math.min(x + pointer.x - start.x, main_canvas.width)),
					y: Math.max(-height, Math.min(y + pointer.y - start.y, main_canvas.height)),
					width,
					height,
				});
			});
		});
		$G.on("option-changed.open-shape", () => {
			const style = this.get_style();
			if (style[0] !== this.style[0]) {
				// (As in Windows 11 Paint, whichever button it was drawn with.)
				this.outline = /** @type {import("../color-slots.js").MainColorSlot} */ (style[0]);
			}
			if (style.some((value, i) => value !== this.style[i])) {
				this.style = style;
				const in_a_drag = Boolean(this.tool.shape_canvas);
				this.draw();
				// WHY not at every step of the Size slider: each time the picture, the history and the
				// autosave would get it, which takes longer than drawing it.
				if (document.querySelector("input[type=range]:active")) {
					$G.one("pointerup.open-shape pointercancel.open-shape", () => { this.drop(); });
				} else if (!in_a_drag) {
					this.drop();
				}
			}
		});
		// WHY while the event goes down: the press can draw the next shape right away.
		$canvas_area[0].addEventListener("pointerdown", close_from_outside, true);
		this.$el.triggerHandler("update");
	}
	add_turning_handle() {
		const handle = make_turning_handle();
		handle.addEventListener("pointerdown", (event) => {
			if (event.button !== 0) { return; }
			this.$el.addClass("turning");
			follow_turning(event, this.$el[0], this.angle, (angle) => {
				if (open_shape !== this) { return; } // (it was put down meanwhile)
				this.angle = angle;
				this.draw();
				this.position(true);
				this.$el.triggerHandler("update");
			}, () => {
				this.$el.removeClass("turning");
				this.drop();
			});
		});
		this.$el.append(handle);
	}
	/** The points it is drawn with, turned; of a `shape` the corners of its box. */
	get_turned_points() {
		if (!this.tool.draw_points) {
			return this.get_corners();
		}
		const { x, y, width, height, points } = this;
		return this.angle ? points.map((point) => turn(point, { x: x + width / 2, y: y + height / 2 }, this.angle)) : points;
	}
	get_box() {
		return box_around(this.get_turned_points(), Math.max(2, stroke_size) * 2);
	}
	make_line_handles() {
		const body = svg_el("line", {});
		const ends = this.points.map((_point, i) => {
			const end = el("div", "open-line-end", [el("div", "handle")]);
			end.addEventListener("pointerdown", (event) => {
				if (event.button !== 0) { return; }
				this.follow_pointer(({ x, y }) => {
					this.points = this.points.map((point, k) => (k === i ? { x, y } : point));
					Object.assign(this, rect_around(this.points));
					this.draw();
					this.position(true);
				});
			});
			return end;
		});
		this.$el.addClass("open-line").append(svg_el("svg", {}, [body]), ...ends);
		return { body, ends };
	}
	/**
	 * From a press until the button is released.
	 * @param {(pointer: Point) => void} go
	 */
	follow_pointer(go) {
		$G.on("pointermove.open-shape", (event) => { go(to_canvas_coords(event)); });
		$G.one("pointerup.open-shape", () => {
			$G.off("pointermove.open-shape");
			this.drop();
		});
	}
	/** @param {boolean} [update_status] */
	position(update_status) {
		super.position(update_status);
		if (this.line) {
			const { body, ends } = this.line;
			// (In the middle of the pixels where it starts and ends.)
			const places = this.points.map(({ x, y }) => [(x + 0.5 - this.x) * magnification, (y + 0.5 - this.y) * magnification]);
			places.forEach(([x, y], i) => {
				ends[i].style.left = `${x}px`;
				ends[i].style.top = `${y}px`;
				body.setAttribute(`x${i + 1}`, String(x));
				body.setAttribute(`y${i + 1}`, String(y));
			});
			body.style.strokeWidth = `${Math.max(12, stroke_size * magnification)}px`;
		}
	}
	get_style() {
		const { stroke, fill } = this.tool.$options;
		return [get_color_slots().main, ...Object.values(selected_colors), stroke_size, stroke, fill, ...Object.values(shape_textures)];
	}
	/** Draws it anew, over the picture: until drop() it is not on it. */
	draw() {
		stop_trying();
		if (!this.angle) {
			// (What was resized while it was turned can stand between two pixels: upright it would be blurred.)
			const [dx, dy] = [Math.round(this.x) - this.x, Math.round(this.y) - this.y];
			if (dx || dy) {
				this.x += dx;
				this.y += dy;
				this.points = this.points.map(({ x, y }) => ({ x: Math.round(x + dx), y: Math.round(y + dy) }));
			}
		}
		if (!this.tool.shape_canvas) {
			this.tool.begin_shape();
			draw_part_of_snapshot(main_ctx, this.node.parent.picture, this.box);
			touch_layer(this.box);
			$G.triggerHandler("session-update"); // (a zoomed view shows the picture without it)
		}
		this.paint();
		update_helper_layer();
	}
	/** Draws it on the canvas its tool has for it. */
	paint() {
		// Its outline has the color of the button it was drawn with, or of the place (Color 1 or 2) selected since.
		const { main } = get_color_slots();
		select_color_slot(this.outline);
		update_fill_and_stroke_colors_and_lineWidth(this.tool, false);
		select_color_slot(main);
		if (!this.angle) {
			this.tool.draw_shape(this.points);
		} else if (this.tool.draw_points) {
			this.tool.draw_shape(this.get_turned_points().map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })));
		} else {
			this.tool.draw_shape(this.points, (ctx, x, y, w, h) => { this.tool.turned_shape(ctx, x, y, w, h, this.angle); });
		}
		this.tool.shape_points = this.get_turned_points();
	}
	/**
	 * @param {() => void} put_on
	 * @param {PixelCanvas} canvas as big as the picture, and clear
	 * @returns {Trial}
	 */
	draw_trial(put_on, canvas) {
		const { tool, node } = this;
		// WHY put on and taken off again, not handed over: the engine, the tools and the textures each look up what
		// they need while they draw. All of it happens at once, so nobody else sees it.
		const put_back = keep_style();
		let { box } = this;
		tool.shape_canvas = canvas;
		try {
			put_on();
			box = union(box, this.get_box()); // (a thicker outline reaches farther)
			this.paint();
		} finally {
			put_back();
			tool.shape_canvas = null;
			tool.shape_points = [];
		}
		return {
			put_on,
			canvas,
			box,
			draw_on(ctx) {
				draw_part_of_snapshot(ctx, node.parent.picture, box);
				ctx.drawImage(canvas, 0, 0);
			},
		};
	}
	/** Puts it back on the picture. */
	drop() {
		if (this.tool.shape_canvas) {
			this.box = this.tool.end_shape();
			set_picture(this.node, take_snapshot(this.node.parent.picture, this.box));
			$G.triggerHandler("session-update");
		}
	}
	/**
	 * Moves or resizes it.
	 * @param {Rect} rect
	 */
	fit(rect) {
		if (this.tool.draw_points) {
			// (Always from the points as they were drawn: a shape made very small would lose them.)
			const { rect: drawn, points } = this.drawn;
			this.points = points.map(({ x, y }) => ({
				x: Math.round(rect.x + (x - drawn.x) / drawn.width * rect.width),
				y: Math.round(rect.y + (y - drawn.y) / drawn.height * rect.height),
			}));
		} else {
			const [from, to] = this.points.map((point) => ({ ...point }));
			for (const [axis, length] of /** @type {const} */ ([["x", "width"], ["y", "height"]])) {
				const size = rect[length] === this[length] ? Math.abs(to[axis] - from[axis]) : rect[length];
				const [first, last] = to[axis] < from[axis] ? [to, from] : [from, to];
				first[axis] = rect[axis];
				last[axis] = rect[axis] + size;
			}
			this.points = [from, to];
		}
		Object.assign(this, rect);
		this.draw();
		this.position(true);
		this.$el.triggerHandler("update");
	}
	/** It stays on the picture; from now on only Undo helps. */
	close() {
		stop_trying();
		this.drop();
		$G.off(".open-shape");
		$canvas_area[0].removeEventListener("pointerdown", close_from_outside, true);
		this.handles?.destroy();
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
 * Another size, from the keyboard: the top left corner stays, also of a frame that is turned.
 * @param {Rect} rect
 * @param {number} angle
 * @param {[number, number]} way
 * @param {number} step
 * @returns {Rect}
 */
function stretch({ x, y, width, height }, angle, [right, down], step) {
	const [new_width, new_height] = [Math.max(1, width + right * step), Math.max(1, height + down * step)];
	const [dx, dy] = [(new_width - width) / 2, (new_height - height) / 2];
	const middle = turn({ x: dx, y: dy }, { x: 0, y: 0 }, angle);
	return { x: x + middle.x - dx, y: y + middle.y - dy, width: new_width, height: new_height };
}

/**
 * @param {KeyboardEvent} event
 * @returns {boolean} whether it was for the open shape
 */
function handle_open_shape_key(event) {
	if (!open_shape) {
		return false;
	}
	const ctrl = event.ctrlKey || event.metaKey;
	if (event.key in ARROWS) {
		// (With Alt its size: by 10 px, with Ctrl too by 1, D-097.)
		const { x, y, width, height, angle } = open_shape;
		const [right, down] = ARROWS[event.key];
		open_shape.fit(event.altKey ? stretch({ x, y, width, height }, angle, [right, down], ctrl ? 1 : 10) : { x: x + right, y: y + down, width, height });
		open_shape.drop();
		return true;
	}
	if (event.altKey || event.shiftKey || (ctrl && event.key !== " ")) {
		return false;
	}
	if (event.key === "Enter" || (event.key === " " && !is_control(event.target))) {
		open_shape.close();
	} else if (event.key === "Escape" || event.key === "Delete") {
		undo();
	} else {
		return false;
	}
	return true;
}

/** @type {Parameters<typeof import("../tools.js").set_shape_keeper>[0]} */
function keep_shape_open(tool, points, outline) {
	if (selected_tools.length === 1) {
		open_shape = new OpenShape(tool, points, outline);
	}
}

const close_open_shape = () => { open_shape?.close(); };
// The engine calls it before Undo, another tool and every other command.
for (const tool of tools) {
	if (tool.shape) {
		tool.end = close_open_shape;
	} else if (tool.draw_points) {
		const { end } = tool;
		tool.end = (ctx) => {
			close_open_shape();
			end.call(tool, ctx);
		};
	}
}

export { ARROWS, close_open_shape, follow_turning, get_trial, handle_open_shape_key, has_open_shape, keep_shape_open, make_text_turnable, make_turning_handle, stop_trying, stretch, try_on };
