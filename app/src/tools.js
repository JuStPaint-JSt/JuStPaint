// @ts-check
// eslint-disable-next-line no-unused-vars -- (set here, read by cancel() in functions.js)
/* global history_node_to_cancel_to:writable */
/* global selection:writable, stroke_size:writable, textbox:writable */
/* global $canvas, $canvas_area, $status_size, airbrush_size, brush_shape, brush_size, button, canvas_handles, ctrl, current_history_node, eraser_size, fill_color, get_language, localize, magnification, main_canvas, main_ctx, monochrome, pencil_size, pick_color_slot, pointer, pointer_active, pointer_over_canvas, pointer_previous, pointer_start, pointer_type, return_to_magnification, reverse, selected_colors, shift, stroke_color, text_tool_font, transparency, update_fill_and_stroke_colors_and_lineWidth */
import { OnCanvasSelection } from "./OnCanvasSelection.js";
import { OnCanvasTextBox } from "./OnCanvasTextBox.js";
import { get_color_slots, get_empty_color } from "./color-slots.js";
import { get_layers, whole_canvas } from "./layers.js";
import { box_around, box_of, union } from "./picture-snapshots.js";
// import { get_language, localize } from "./app-localization.js";
import { deselect, get_tool_by_id, meld_selection_into_canvas, meld_textbox_into_canvas, on_every_layer, set_magnification, show_error_message, undoable, update_helper_layer } from "./functions.js";
import { $G, debounce, E, free_canvas, get_rgba_from_color, load_script, make_canvas, make_css_cursor, read_color, read_part } from "./helpers.js";
import { bresenham_line, copy_contents_within_polygon, draw_bezier_curve, draw_ellipse, draw_fill, draw_line, draw_line_strip, draw_noncontiguous_fill, draw_polygon, draw_rounded_rectangle, draw_plain_outline, outline_width, draw_selection_box, mask_color, replace_colors_with_swatch, stamp_brush_canvas, stamp_brush_line, update_brush_for_drawing_lines } from "./image-manipulation.js";
import { get_ui_family } from "./theme.js";
import { $ChooseShapeStyle, $choose_airbrush_size, $choose_brush, $choose_eraser_size, $choose_magnification, $choose_stroke_size, $choose_transparent_mode } from "./tool-options.js";

/** What a finger hits as one place (picture px); nothing for a mouse, and in the Win98 UI (D-093). */
const finger_reach = () => (pointer_type === "touch" && get_ui_family() === "just" ? 24 / magnification : 0);

// This is for linting stuff at the bottom.
// It has to be defined per file, so I'm defining it up top and immediately disabling it.
// It's re-enabled below to disallow the use of `this` in functions that are added to the tool objects
// based on properties of the tool objects.
/* eslint no-restricted-syntax: ["error", "ThisExpression"] */
/* eslint-disable no-restricted-syntax */

// Note that the way tool objects are defined and extended is a bit unconventional,
// and makes type checking less useful (see `interface Tool`).
// It would be better to define the tool objects using either:
// - classes and inheritance (e.g. `class EllipseTool extends ShapeTool`), or
// - functional composition (e.g. `const ellipseTool = shapeTool((ctx, x, y, w, h) => { ... })`).

// Notes about tool status indicators:
//
// In MS Paint in Windows 98:
// - Free-Form Select:
//   - Shows the difference between the start and current mouse position, NOT the bounding box
//   - Disappears when done making selection; does not show while dragging selection
//   - Shows the absolute size while resizing selection (but not with using Numpad +/- or menu commands)
// - Select:
//   - Shows the absolute size of the selection
//   - Disappears when done making selection; does not show while dragging selection
//   - Shows the absolute size while resizing selection (but not with using Numpad +/- or menu commands)
// - Eraser: N/A
// - Fill With Color: N/A
// - Eraser: N/A
// - Pick Color: N/A
// - Magnifier: N/A
// - Pencil: N/A
// - Brush: N/A
// - Text:
//   - Absolute size shown while making box
//   - Stays after making box
//   - Not affected when resizing the box or snapping to min width/height; it just shows the size of the box you originally "asked for"
// - Line:
//   - Relative to mouse down point
//   - Disappears when finalizing or canceling
// - Curve:
//   - Relative to first point defining the curve
//   - Disappears when finalizing or canceling
// - Rectangle:
//   - Relative to mouse down point
//   - Disappears when finalizing or canceling
// - Polygon:
//   - Shows absolute bounding box of polygon
//   - Always at least 2x2 for some reason (maybe takes a starting point and then finds the min/max from there, each at least 1?)
//   - Disappears when finalizing or canceling
// - Ellipse:
//   - Relative to mouse down point
//   - 3 wide or 3 tall is the smallest visible oval, and it's rendered 2px wide or tall respectively
//   - Disappears when finalizing or canceling
// - Rounded Rectangle:
//   - Relative to mouse down point
//   - 3 wide or 3 tall is the smallest visible rounded rectangle, and it's rendered 2px wide or tall respectively
//   - Disappears when finalizing or canceling
//
// When showing relative sizes, MS Paint is afraid to show the number 0, so it shows 1 instead,
// while it's happy to show negative numbers.
// I've tentatively copied this behavior in JS Paint, although it feels like conflating
// the visual (assuming a 1x1 brush) with the logical (the geometry defining the shape).
// It's not affected by the chosen line width... EXCEPT for the Polygon tool!
// (The Ellipse, Rectangle, and Rounded Rectangle tools show the outline inside, so they're ambiguous,
// but the Polygon tool is definitely inconsistent with the Line and Curve tools.)
//
// The size shown is affected by holding Shift to constrain proportions.
// The position indicator is actually locked into showing the first point defining a shape,
// while the mouse is down, thus, Shift doesn't come into play.
//
// In JS Paint:
//
// - Free-Form Select:
//   - (Tracks a `points` array)
//   - I've made it show the bounding box
//   - Updates after resizing the box; TODO: show while resizing the box
// - Select:
//   - (Implements `selectBox()`)
//   - Shows the absolute size of the selection
//   - Updates after resizing the box; TODO: show while resizing the box
// - Text:
//   - (Implements `selectBox()`)
//   - Shows the absolute size of the box while making it
//   - Shows actual size of the box after making it and snapping to min width/height
//   - Updates after resizing the box; TODO: show while resizing the box (even though MS Paint doesn't)
// - Line:
//   - (Implements `shape()`)
//   - Relative to mouse down point
// - Curve:
//   - (Tracks a `points` array)
//   - Relative to first point
// - Rectangle:
//   - (Implements `shape()`)
//   - Relative to mouse down point
// - Polygon:
//   - (Tracks a `points` array)
//   - Shows absolute size of the bounding box
// - Ellipse:
//   - (Implements `shape()`)
//   - Relative to mouse down point
// - Rounded Rectangle:
//   - (Implements `shape()`)
//   - Relative to mouse down point
//
// The size shown is affected by holding Shift to constrain proportions.
// TODO: either make Shift affect the position indicator, or do what MS Paint does
// and lock it into showing the first point defining a shape while the mouse is down.

// Tool IDs have type `ToolID`

const TOOL_FREE_FORM_SELECT = "TOOL_FREE_FORM_SELECT";
const TOOL_SELECT = "TOOL_SELECT";
const TOOL_ERASER = "TOOL_ERASER";
const TOOL_FILL = "TOOL_FILL";
const TOOL_PICK_COLOR = "TOOL_PICK_COLOR";
const TOOL_MAGNIFIER = "TOOL_MAGNIFIER";
const TOOL_PENCIL = "TOOL_PENCIL";
const TOOL_BRUSH = "TOOL_BRUSH";
const TOOL_AIRBRUSH = "TOOL_AIRBRUSH";
const TOOL_TEXT = "TOOL_TEXT";
const TOOL_LINE = "TOOL_LINE";
const TOOL_CURVE = "TOOL_CURVE";
const TOOL_RECTANGLE = "TOOL_RECTANGLE";
const TOOL_POLYGON = "TOOL_POLYGON";
const TOOL_ELLIPSE = "TOOL_ELLIPSE";
const TOOL_ROUNDED_RECTANGLE = "TOOL_ROUNDED_RECTANGLE";

/**
 * A UI family's own zoom for the Magnifier (D-056: the Just UI's, a step per
 * click); null: upstream's, between 100 % and the last zoom.
 * @type {((out: boolean) => void) | null}
 */
let magnifier_zoom = null;
/** @param {((out: boolean) => void) | null} zoom `out`: with the right button */
function set_magnifier_zoom(zoom) {
	magnifier_zoom = zoom;
}

/**
 * A UI family's own way to paint the brushes (D-070: the Just UI's, with soft
 * edges); null: the full pixels of Windows 98.
 * @type {typeof import("./just/just-brush.js").soft_brush | null}
 */
let soft_brush = null;
/** The brushes only the Just UI has (D-078). @type {BrushShape[]} */
const TEXTURED_BRUSHES = ["oil", "crayon", "marker", "natural_pencil", "watercolor"];
/** @param {typeof soft_brush} brush */
function set_soft_brush(brush) {
	soft_brush = brush;
}
/** Of the pencil's, the brushes' and the eraser's strokes, 0 to 1 (D-071: the Just UI's Opacity slider). */
let stroke_opacity = 1;
/** @param {number} opacity */
function set_stroke_opacity(opacity) {
	stroke_opacity = opacity;
}
/**
 * (A black and white picture has no half colors, and the square brush is the Win98 UI's only.)
 * @param {Tool} tool
 */
const has_soft_edges = (tool) => Boolean(soft_brush && tool.soft_edges && !monochrome && tool.get_brush().shape !== "square");
/** The brush at the pointer. @param {CanvasRenderingContext2D} ctx in picture pixels */
function stamp_brush(ctx, tool) {
	const brush = tool.get_brush();
	if (has_soft_edges(tool)) {
		soft_brush.stamp(ctx, pointer, brush);
	} else {
		stamp_brush_canvas(ctx, pointer.x, pointer.y, brush.shape, brush.size);
	}
}

/**
 * "No outline" with "No fill", which only the Just UI offers (D-059): the shape
 * is empty. It leaves no step in the history either.
 * @param {Tool} tool
 */
const draws_nothing = ({ $options, stroke_only }) => $options?.stroke === false && (stroke_only || $options.fill === false);

/**
 * Called with a shape that was just drawn, its points, and which color its outline has: the Just
 * UI keeps it open to changes (D-072).
 * @type {((tool: Tool, points: { x: number, y: number }[], outline: import("./color-slots.js").MainColorSlot) => void) | null}
 */
let keep_shape_open = null;
/** @param {typeof keep_shape_open} keep */
function set_shape_keeper(keep) {
	keep_shape_open = keep;
}

/**
 * Draws a part of the picture with its colors inverted, inside the current path;
 * white where the picture is transparent.
 * WHY not from its pixels: see read_part(). (The graphics card inverts exactly, D-063.)
 * @param {CanvasRenderingContext2D} ctx
 * @param {number[]} source x, y, width and height on the picture
 * @param {number[]} target the same on `ctx`
 * @param {CanvasFillRule} [rule]
 */
function draw_inverted_picture(ctx, source, target, rule) {
	const [x, y, width, height] = target;
	ctx.save();
	ctx.clip(rule);
	ctx.clearRect(x, y, width, height);
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(main_canvas, source[0], source[1], source[2], source[3], x, y, width, height);
	ctx.globalCompositeOperation = "difference";
	ctx.fillStyle = "white";
	ctx.fillRect(x, y, width, height);
	ctx.restore();
}

/** @type {Tool[]} */
const tools = [{
	id: TOOL_FREE_FORM_SELECT,
	name: localize("Free-Form Select"),
	help_icon: "p_free.gif",
	description: localize("Selects a free-form part of the picture to move, copy, or edit."),
	cursor: ["precise", [16, 16], "crosshair"],

	// A canvas for rendering a preview of the shape
	preview_canvas: null,

	// The vertices of the polygon
	points: [],

	// The boundaries of the polygon
	x_min: +Infinity,
	x_max: -Infinity,
	y_min: +Infinity,
	y_max: -Infinity,

	pointerdown() {
		this.x_min = pointer.x;
		this.x_max = pointer.x + 1;
		this.y_min = pointer.y;
		this.y_max = pointer.y + 1;
		this.points = [];
		this.preview_canvas = make_canvas(main_canvas.width, main_canvas.height);

		// End prior selection, drawing it to the canvas
		deselect();
	},
	paint(_ctx, _x, _y) {
		// Constrain the pointer to the canvas
		pointer.x = Math.min(main_canvas.width, pointer.x);
		pointer.x = Math.max(0, pointer.x);
		pointer.y = Math.min(main_canvas.height, pointer.y);
		pointer.y = Math.max(0, pointer.y);
		// Add the point
		this.points.push(pointer);
		// Update the boundaries of the polygon
		this.x_min = Math.min(pointer.x, this.x_min);
		this.x_max = Math.max(pointer.x, this.x_max);
		this.y_min = Math.min(pointer.y, this.y_min);
		this.y_max = Math.max(pointer.y, this.y_max);

		// The picture along this piece of the path, inverted: 2 pixels wide.
		const { ctx } = this.preview_canvas;
		ctx.beginPath();
		bresenham_line(pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, (x, y) => {
			ctx.rect(x - 1, y - 1, 2, 2);
		});
		const box = [
			Math.min(pointer_previous.x, pointer.x) - 1, Math.min(pointer_previous.y, pointer.y) - 1,
			Math.abs(pointer.x - pointer_previous.x) + 2, Math.abs(pointer.y - pointer_previous.y) + 2,
		];
		draw_inverted_picture(ctx, box, box);

		// Note: MS Paint in Windows 98 shows the difference between the starting point and the current mouse position
		// An absolute bounding box seems more useful though.
		$status_size.text(`${this.x_max - this.x_min}x${this.y_max - this.y_min}`);
	},
	pointerup() {
		$status_size.text("");
		free_canvas(this.preview_canvas);

		const contents_within_polygon = copy_contents_within_polygon(
			main_canvas,
			this.points,
			this.x_min,
			this.y_min,
			this.x_max,
			this.y_max
		);

		if (selection) {
			// for silly multitools feature
			show_error_message("This isn't supposed to happen: Free-Form Select after Select in the tool chain?");
			meld_selection_into_canvas();
		}

		undoable({
			name: localize("Free-Form Select"),
			icon: get_tool_by_id(TOOL_FREE_FORM_SELECT).help_icon,
			soft: true,
		}, () => {
			selection = new OnCanvasSelection(
				this.x_min,
				this.y_min,
				this.x_max - this.x_min,
				this.y_max - this.y_min,
				contents_within_polygon,
			);
			free_canvas(contents_within_polygon); // (it has a copy)
			// (Windows 11 Paint shows the drawn path inside the box.)
			selection.set_outline({
				points: this.points.map(({ x, y }) => ({ x: x - this.x_min, y: y - this.y_min })),
				width: this.x_max - this.x_min,
				height: this.y_max - this.y_min,
			});
			selection.cut_out_background();
		}, () => box_of(selection));
	},
	cancel() {
		free_canvas(this.preview_canvas);
	},
	drawPreviewUnderGrid(ctx) {
		if (!pointer_active && !pointer_over_canvas) { return; }
		if (!this.preview_canvas) { return; }

		ctx.drawImage(this.preview_canvas, 0, 0);
	},
	drawPreviewAboveGrid(ctx, _x, _y, _grid_visible, scale, translate_x, translate_y, no_picture) {
		if (no_picture && pointer_active && this.points) {
			draw_plain_outline(ctx, this.points, false, scale, translate_x, translate_y);
		}
	},
	$options: $choose_transparent_mode,
}, {
	id: TOOL_SELECT,
	name: localize("Select"),
	help_icon: "p_sel.gif",
	description: localize("Selects a rectangular part of the picture to move, copy, or edit."),
	cursor: ["precise", [16, 16], "crosshair"],
	selectBox(rect_x, rect_y, rect_width, rect_height) {
		if (rect_width > 1 && rect_height > 1) {
			var free_form_selection = selection;
			if (selection) {
				// for silly multitools feature
				meld_selection_into_canvas();
			}
			if (ctrl) {
				undoable({ name: "Crop" }, () => {
					on_every_layer(() => {
						const cropped_canvas = make_canvas(rect_width, rect_height);
						cropped_canvas.ctx.drawImage(main_canvas, -rect_x, -rect_y);
						main_ctx.copy(cropped_canvas);
					});
					canvas_handles.show();
					$canvas_area.trigger("resize"); // does this not also call canvas_handles.show()?
				});
			} else if (free_form_selection) {
				// for silly multitools feature,
				// create a selection that's the Free-Form selection XOR the normal selection

				var x_min = Math.min(free_form_selection.x, rect_x);
				var y_min = Math.min(free_form_selection.y, rect_y);
				var x_max = Math.max(free_form_selection.x + free_form_selection.width, rect_x + rect_width);
				var y_max = Math.max(free_form_selection.y + free_form_selection.height, rect_y + rect_height);

				var contents_canvas = make_canvas(
					x_max - x_min,
					y_max - y_min,
				);
				var rect_canvas = make_canvas(
					x_max - x_min,
					y_max - y_min,
				);
				rect_canvas.ctx.drawImage(
					main_canvas,
					// source:
					rect_x,
					rect_y,
					rect_width,
					rect_height,
					// dest:
					rect_x - x_min,
					rect_y - y_min,
					rect_width,
					rect_height,
				);

				contents_canvas.ctx.drawImage(
					free_form_selection.canvas,
					free_form_selection.x - x_min,
					free_form_selection.y - y_min,
				);
				contents_canvas.ctx.globalCompositeOperation = "xor";
				contents_canvas.ctx.drawImage(rect_canvas, 0, 0);

				undoable({
					name: `${localize("Free-Form Select")}\u2295${localize("Select")}`,
					icon: [get_tool_by_id(TOOL_FREE_FORM_SELECT).help_icon, get_tool_by_id(TOOL_SELECT).help_icon],
					soft: true,
				}, () => {
					selection = new OnCanvasSelection(
						x_min,
						y_min,
						x_max - x_min,
						y_max - y_min,
						contents_canvas,
					);
					selection.cut_out_background();
				});
			} else {
				undoable({
					name: localize("Select"),
					icon: get_tool_by_id(TOOL_SELECT).help_icon,
					soft: true,
				}, () => {
					selection = new OnCanvasSelection(rect_x, rect_y, rect_width, rect_height);
				}, () => box_of(selection));
			}
		}
	},
	$options: $choose_transparent_mode,
}, {
	id: TOOL_ERASER,
	name: localize("Eraser/Color Eraser"),
	help_icon: "p_erase.gif",
	description: localize("Erases a portion of the picture, using the selected eraser shape."),
	cursor: ["precise", [16, 16], "crosshair"],
	shows_at_pointer: true,

	get_rect(x, y) {
		const rect_x = Math.ceil(x - eraser_size / 2);
		const rect_y = Math.ceil(y - eraser_size / 2);
		const rect_w = eraser_size;
		const rect_h = eraser_size;
		return { rect_x, rect_y, rect_w, rect_h };
	},

	/**
	 * What a stroke leaves; null: nothing, on a transparent picture.
	 * @returns {string | CanvasPattern | null}
	 */
	get_result_color() {
		// (Only during a stroke: the next one may be with the left button.)
		if (this.mask_canvas && this.color_eraser_mode && get_ui_family() === "just") {
			return selected_colors[get_color_slots().other];
		}
		return transparency ? null : get_empty_color();
	},

	drawPreviewUnderGrid(ctx, x, y) {
		if (!pointer_active && !pointer_over_canvas) { return; }
		const { rect_x, rect_y, rect_w, rect_h } = this.get_rect(x, y);

		if (this.mask_canvas) {
			this.render_from_mask(ctx, true);
		}

		ctx.fillStyle = this.get_result_color() ?? get_empty_color();
		ctx.fillRect(rect_x, rect_y, rect_w, rect_h);
	},
	drawPreviewAboveGrid(ctx, x, y, grid_visible, scale, translate_x, translate_y) {
		if (!pointer_active && !pointer_over_canvas) { return; }

		const { rect_x, rect_y, rect_w, rect_h } = this.get_rect(x, y);

		ctx.scale(scale, scale);
		ctx.translate(translate_x, translate_y);
		const hairline_width = 1 / scale;

		ctx.strokeStyle = "black";
		ctx.lineWidth = hairline_width;
		if (grid_visible) {
			ctx.strokeRect(rect_x + ctx.lineWidth / 2, rect_y + ctx.lineWidth / 2, rect_w, rect_h);
		} else {
			ctx.strokeRect(rect_x + ctx.lineWidth / 2, rect_y + ctx.lineWidth / 2, rect_w - ctx.lineWidth, rect_h - ctx.lineWidth);
		}
	},
	get_undo_name() {
		return get_language().match(/^en\b/) ? (this.color_eraser_mode ? "Color Eraser" : "Eraser") : localize("Eraser/Color Eraser");
	},
	mask_reach() {
		return eraser_size;
	},
	paint_mask(mask_ctx) {
		this.color_eraser_mode = button !== 0;
		if (this.color_eraser_mode) {
			this.erase_color(mask_ctx);
		} else {
			this.draw_path(mask_ctx, 0, 0);
		}
	},
	/** Fills the eraser's square at every point of this piece of the path; (left, top): the picture point at the context's origin. */
	draw_path(path_ctx, left, top) {
		path_ctx.fillStyle = "white";
		bresenham_line(pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, (x, y) => {
			const { rect_x, rect_y, rect_w, rect_h } = this.get_rect(x, y);
			path_ctx.fillRect(rect_x - left, rect_y - top, rect_w, rect_h);
		});
	},
	/**
	 * Color Eraser: right click with the eraser to selectively replace
	 * the selected foreground color with the selected background color
	 * (the Just UI: the selected color with the other one, D-065).
	 * WHY one look at the picture per piece of the path: it was two for every
	 * pixel of it, and in the Just UI the eraser is up to 248 px wide.
	 */
	erase_color(mask_ctx) {
		const from = this.get_rect(pointer_previous.x, pointer_previous.y);
		const to = this.get_rect(pointer.x, pointer.y);
		// The box around the path, on the picture.
		const left = Math.max(0, Math.min(from.rect_x, to.rect_x));
		const top = Math.max(0, Math.min(from.rect_y, to.rect_y));
		const width = Math.min(main_canvas.width, Math.max(from.rect_x, to.rect_x) + eraser_size) - left;
		const height = Math.min(main_canvas.height, Math.max(from.rect_y, to.rect_y) + eraser_size) - top;
		if (width <= 0 || height <= 0) {
			return;
		}

		const image_data = read_part(main_canvas, left, top, width, height);
		mask_color(image_data, get_rgba_from_color(selected_colors[get_color_slots().main]));
		const matching = make_canvas(width, height);
		matching.ctx.putImageData(image_data, 0, 0);
		// Of those pixels only the ones the eraser went over.
		const path = make_canvas(width, height);
		this.draw_path(path.ctx, left, top);
		path.ctx.globalCompositeOperation = "destination-in";
		path.ctx.drawImage(matching, 0, 0);
		mask_ctx.drawImage(path, left, top);
		[matching, path].forEach(free_canvas); // (else three of them wait for the garbage collector after every move)
	},
	$options: $choose_eraser_size,
}, {
	id: TOOL_FILL,
	name: localize("Fill With Color"),
	help_icon: "p_paint.gif",
	description: "Fills an area with the selected drawing color.",
	cursor: ["fill-bucket", [8, 22], "crosshair"],
	pointerdown(ctx, x, y) {
		let changed;
		// (With Shift: replaces the color everywhere.)
		undoable({
			name: shift ? "Replace Color" : localize("Fill With Color"),
			icon: this.help_icon,
		}, () => {
			changed = (shift ? draw_noncontiguous_fill : draw_fill)(ctx, x, y, fill_color);
		}, () => changed);
	},
}, {
	id: TOOL_PICK_COLOR,
	name: localize("Pick Color"),
	help_icon: "p_eye.gif",
	description: localize("Picks up a color from the picture for drawing."),
	cursor: ["eye-dropper", [9, 22], "crosshair"],
	deselect: true,

	current_color: "",
	display_current_color() {
		this.$options.css({
			background: this.current_color,
		});
	},
	pointerdown() {
		$G.one("pointerup", () => {
			this.$options.css({
				background: "",
			});
		});
	},
	paint(_ctx, x, y) {
		if (x >= 0 && y >= 0 && x < main_canvas.width && y < main_canvas.height) {
			// (With layers: what is seen, and where there is nothing the color stays, D-095.)
			const [r, g, b, a] = read_color(whole_canvas(), ~~x, ~~y);
			this.current_color = a || !get_layers() ? `rgba(${r},${g},${b},${a / 255})` : String(selected_colors[pick_color_slot]);
		} else {
			this.current_color = "white";
		}
		this.display_current_color();
	},
	pointerup() {
		selected_colors[pick_color_slot] = this.current_color;
		$G.trigger("option-changed");
	},
	$options: $(E("div")),
}, {
	id: TOOL_MAGNIFIER,
	name: localize("Magnifier"),
	help_icon: "p_zoom.gif",
	description: localize("Changes the magnification."),
	cursor: ["magnifier", [16, 16], "zoom-in"], // overridden below
	get deselect() {
		return !magnifier_zoom; // (one click and back; not when each click is a step)
	},
	get shows_at_pointer() {
		return !magnifier_zoom; // (where upstream's zoom would jump)
	},

	getProspectiveMagnification: () => (
		magnification === 1 ? return_to_magnification : 1
	),

	drawPreviewAboveGrid(ctx, x, y, _grid_visible, scale, translate_x, translate_y) {
		if (magnifier_zoom) { return; } // (shows where upstream's zoom would jump)
		if (!pointer_active && !pointer_over_canvas) { return; }
		if (pointer_active) { return; }
		const prospective_magnification = this.getProspectiveMagnification();

		// hacky place to put this but whatever
		// use specific zoom-in/zoom-out as fallback,
		// even though the custom cursor image is less descriptive
		// because there's no generic "zoom" css cursor
		if (prospective_magnification < magnification) {
			$canvas.css({
				cursor: make_css_cursor("magnifier", [16, 16], "zoom-out"),
			});
		} else {
			$canvas.css({
				cursor: make_css_cursor("magnifier", [16, 16], "zoom-in"),
			});
		}

		if (prospective_magnification < magnification) { return; } // hide if would be zooming out

		// prospective viewport size in document coords
		const w = $canvas_area.width() / prospective_magnification;
		const h = $canvas_area.height() / prospective_magnification;

		let rect_x1 = ~~(x - w / 2);
		let rect_y1 = ~~(y - h / 2);

		// try to move rect into bounds without squishing
		rect_x1 = Math.max(0, rect_x1);
		rect_y1 = Math.max(0, rect_y1);
		rect_x1 = Math.min(main_canvas.width - w, rect_x1);
		rect_y1 = Math.min(main_canvas.height - h, rect_y1);

		let rect_x2 = rect_x1 + w;
		let rect_y2 = rect_y1 + h;

		// clamp rect to bounds (with squishing)
		rect_x1 = Math.max(0, rect_x1);
		rect_y1 = Math.max(0, rect_y1);
		rect_x2 = Math.min(main_canvas.width, rect_x2);
		rect_y2 = Math.min(main_canvas.height, rect_y2);

		const rect_w = rect_x2 - rect_x1;
		const rect_h = rect_y2 - rect_y1;
		const rect_x = rect_x1;
		const rect_y = rect_y1;

		// Its border, 1 px wide.
		const left = ~~((rect_x + translate_x) * scale);
		const top = ~~((rect_y + translate_y) * scale);
		const width = ~~(rect_w * scale) + 1;
		const height = ~~(rect_h * scale) + 1;
		ctx.beginPath();
		ctx.rect(left, top, width, height);
		ctx.rect(left + 1, top + 1, Math.max(0, width - 2), Math.max(0, height - 2));
		draw_inverted_picture(ctx, [~~rect_x, ~~rect_y, width / scale, height / scale], [left, top, width, height], "evenodd");
	},
	pointerdown(_ctx, x, y) {
		if (magnifier_zoom) {
			magnifier_zoom(reverse);
			return;
		}
		const prev_magnification = magnification;
		const prospective_magnification = this.getProspectiveMagnification();

		set_magnification(prospective_magnification);

		if (magnification > prev_magnification) {

			// (new) viewport size in document coords
			const w = $canvas_area.width() / magnification;
			const h = $canvas_area.height() / magnification;

			$canvas_area.scrollLeft((x - w / 2) * magnification / prev_magnification);
			$canvas_area.scrollTop((y - h / 2) * magnification / prev_magnification);
			$canvas_area.trigger("scroll");
		}
	},
	$options: $choose_magnification,
}, {
	id: TOOL_PENCIL,
	name: localize("Pencil"),
	help_icon: "p_pencil.gif",
	description: localize("Draws a free-form line one pixel wide."),
	cursor: ["pencil", [13, 23], "crosshair"],
	stroke_only: true,
	get_brush() {
		return { size: pencil_size, shape: "circle" };
	},
}, {
	id: TOOL_BRUSH,
	name: localize("Brush"),
	help_icon: "p_brush.gif",
	description: localize("Draws using a brush with the selected shape and size."),
	cursor: ["precise-dotted", [16, 16], "crosshair"],
	dynamic_preview_cursor: true,
	shows_at_pointer: true,
	soft_edges: true,
	get_brush() {
		// (Those with a texture are soft_brush's alone: D-078.)
		return { size: brush_size, shape: TEXTURED_BRUSHES.includes(brush_shape) && (!soft_brush || monochrome) ? "circle" : brush_shape };
	},
	get lowest_size() {
		return TEXTURED_BRUSHES.includes(brush_shape) && brush_shape !== "natural_pencil" ? 4 : 1; // (as in Windows 11 Paint)
	},
	$options: $choose_brush,
}, {
	id: TOOL_AIRBRUSH,
	name: localize("Airbrush"),
	help_icon: "p_airb.gif",
	description: localize("Draws using an airbrush of the selected size."),
	cursor: ["airbrush", [7, 22], "crosshair"],
	paint_on_time_interval: 5,
	lowest_size: 4,
	mask_reach() {
		return airbrush_size;
	},
	paint_mask(ctx, x, y) {
		const r = airbrush_size / 2;
		// WHY not ~~ in the Just UI: it rounds toward the middle, whose row and column get
		// twice the dots then. Windows 11 Paint spreads them evenly (D-070), about 345 in a
		// second whatever the size (D-078).
		const just = get_ui_family() === "just";
		const dot = just ? (offset) => Math.floor(offset + airbrush_size % 2 / 2) : Math.trunc;
		for (let i = 0; i < (just ? 2 : 6 + r / 5); i++) {
			const rx = (Math.random() * 2 - 1) * r;
			const ry = (Math.random() * 2 - 1) * r;
			const d = rx * rx + ry * ry;
			if (d <= r * r) {
				ctx.fillRect(x + dot(rx), y + dot(ry), 1, 1);
			}
		}
		update_helper_layer();
	},
	$options: $choose_airbrush_size,
}, {
	id: TOOL_TEXT,
	name: localize("Text"),
	help_icon: "p_txt.gif",
	description: localize("Inserts text into the picture."),
	cursor: ["precise", [16, 16], "crosshair"],
	preload() {
		setTimeout(() => {
			load_script("lib/font-detective.js").then(() => FontDetective.preload());
		}, 10);
	},
	/** @param {boolean} [just_put_down] the press has ended another text: a tap does no more than that */
	selectBox(rect_x, rect_y, rect_width, rect_height, just_put_down) {
		if (Math.max(rect_width, rect_height) < finger_reach()) {
			// A tap opens one of a usual size (D-093).
			if (just_put_down) { return; }
			rect_width = Math.min(main_canvas.width, Math.round(200 / magnification));
			rect_height = Math.ceil(text_tool_font.size * text_tool_font.line_scale);
			rect_x = Math.min(rect_x, main_canvas.width - rect_width);
			rect_y = Math.max(0, Math.min(rect_y - Math.round(rect_height / 2), main_canvas.height - rect_height));
		}
		if (rect_width > 1 && rect_height > 1) {
			textbox = new OnCanvasTextBox(rect_x, rect_y, rect_width, rect_height);
		}
	},
	$options: $choose_transparent_mode,
}, {
	id: TOOL_LINE,
	name: localize("Line"),
	help_icon: "p_line.gif",
	description: localize("Draws a straight line with the selected line width."),
	cursor: ["precise", [16, 16], "crosshair"],
	stroke_only: true,
	shape(ctx, x, y, w, h) {
		update_brush_for_drawing_lines(stroke_size);
		draw_line(ctx, x, y, x + w, y + h, stroke_size);
	},
	$options: $choose_stroke_size,
}, {
	id: TOOL_CURVE,
	name: localize("Curve"),
	help_icon: "p_curve.gif",
	description: localize("Draws a curved line with the selected line width."),
	cursor: ["precise", [16, 16], "crosshair"],
	stroke_only: true,
	points: [],
	preview_canvas: null,
	/** The color it is drawn with. @type {import("./color-slots.js").MainColorSlot} */
	color_slot: "foreground",
	pointerup(ctx, _x, _y) {
		const [start, end] = this.points;
		if (keep_shape_open && this.points.length === 2 && start.x === end.x && start.y === end.y) {
			this.cancel(); // (a click: it has put down the curve before this one, no more)
		} else if (this.points.length >= 4 && draws_nothing(this)) {
			this.cancel(); // (as a polygon: it was only shown while it was drawn)
		} else if (this.points.length >= 4) {
			const { points } = this;
			const changed = box_around(points, stroke_size * 2);
			undoable({
				name: localize("Curve"),
				icon: this.help_icon,
			}, () => {
				ctx.drawImage(this.preview_canvas, 0, 0);
			}, () => changed);
			this.cancel();
			keep_shape_open?.(this, points, this.color_slot);
		}
	},
	pointerdown(_ctx, x, y) {
		this.color_slot = get_color_slots(reverse).main;
		if (this.points.length < 1) {
			this.preview_canvas = make_canvas(main_canvas.width, main_canvas.height);
			this.points.push({ x, y });
			// second point so first action draws a line
			this.points.push({ x, y });
		} else {
			this.points.push({ x, y });
		}
	},
	paint(_ctx, x, y) {
		if (this.points.length < 1) { return; }

		const i = this.points.length - 1;
		this.points[i].x = x;
		this.points[i].y = y;

		this.preview_canvas.ctx.clearRect(0, 0, this.preview_canvas.width, this.preview_canvas.height);
		this.draw_points(this.preview_canvas.ctx, this.points);

		// MS Paint shows the mouse position relative to the first point
		// (and is afraid of the number zero)
		const signed_width = x - this.points[0].x || 1;
		const signed_height = y - this.points[0].y || 1;
		$status_size.text(`${signed_width}x${signed_height}`);
		// I don't know how helpful this is, might be more useful to show the number of points:
		// $status_size.text(`${this.points.length} / 4 points`);
	},
	// The first two are the ends, then where it bends.
	draw_points(ctx, [start, end, bend, second_bend]) {
		update_brush_for_drawing_lines(stroke_size);
		ctx.strokeStyle = stroke_color;
		if (bend) {
			second_bend ??= bend; // (bent once: as with two bends in one place)
			draw_bezier_curve(ctx, start.x, start.y, bend.x, bend.y, second_bend.x, second_bend.y, end.x, end.y, stroke_size);
		} else {
			draw_line(ctx, start.x, start.y, end.x, end.y, stroke_size);
		}
	},
	drawPreviewUnderGrid(ctx) {
		// if (!pointer_active && !pointer_over_canvas) { return; }
		if (!this.preview_canvas) { return; }
		if (this.points.length >= 1) {
			ctx.drawImage(this.preview_canvas, 0, 0);
		}
	},
	cancel() {
		this.points = [];
		free_canvas(this.preview_canvas);
		$status_size.text("");
	},
	end() {
		this.cancel();
		update_helper_layer();
	},
	$options: $choose_stroke_size,
}, {
	id: TOOL_RECTANGLE,
	name: localize("Rectangle"),
	help_icon: "p_rect.gif",
	description: localize("Draws a rectangle with the selected fill style."),
	cursor: ["precise", [16, 16], "crosshair"],
	shape(ctx, x, y, w, h) {
		if (w < 0) { x += w; w = -w; }
		if (h < 0) { y += h; h = -h; }

		if (this.$options.fill) {
			ctx.fillRect(x, y, w, h);
		}
		if (this.$options.stroke) {
			ctx.save();
			ctx.fillStyle = ctx.strokeStyle;
			if (w < stroke_size * 2 || h < stroke_size * 2) {
				ctx.fillRect(x, y, w, h);
			} else {
				ctx.fillRect(x, y, stroke_size, h);
				ctx.fillRect(x + w - stroke_size, y, stroke_size, h);
				ctx.fillRect(x, y, w, stroke_size);
				ctx.fillRect(x, y + h - stroke_size, w, stroke_size);
			}
			ctx.restore();
		}
	},
	$options: $ChooseShapeStyle(),
}, {
	id: TOOL_POLYGON,
	name: localize("Polygon"),
	help_icon: "p_poly.gif",
	description: localize("Draws a polygon with the selected fill style."),
	cursor: ["precise", [16, 16], "crosshair"],

	// Record the last click for double-clicking
	// A double click happens on pointerdown of a second click
	// (within a cylindrical volume in 2d space + 1d time)
	last_click_pointerdown: { x: -Infinity, y: -Infinity, time: -Infinity },

	// The vertices of the polygon
	points: [],

	// A canvas for rendering a preview of the shape
	preview_canvas: null,

	pointerup(ctx, x, y) {
		if (this.points.length < 1) { return; }

		const i = this.points.length - 1;
		this.points[i].x = x;
		this.points[i].y = y;
		const dx = this.points[i].x - this.points[0].x;
		const dy = this.points[i].y - this.points[0].y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d < Math.max(stroke_size * 5.1010101, finger_reach())) { // arbitrary number (@TODO: find correct value (or formula))
			this.complete(ctx, true); // (clears the status text)
		} else {
			this.updateStatus();
		}
	},
	pointerdown(ctx, x, y) {
		if (this.points.length < 1) {
			this.preview_canvas = make_canvas(main_canvas.width, main_canvas.height);

			// Add the first point of the polygon
			this.points.push({ x, y });

			// Add a second point so first action draws a line
			this.points.push({ x, y });
		} else {
			const lx = this.last_click_pointerdown.x;
			const ly = this.last_click_pointerdown.y;
			const lt = this.last_click_pointerdown.time;
			const dx = x - lx;
			const dy = y - ly;
			const dt = +(new Date()) - lt;
			const d = Math.sqrt(dx * dx + dy * dy);
			if (d < Math.max(4.1010101, finger_reach()) && dt < (finger_reach() ? 400 : 250)) { // arbitrary 101 (@TODO: find correct value (or formula))
				this.complete(ctx, true);
			} else {
				// Add the point
				this.points.push({ x, y });
			}
		}
		this.last_click_pointerdown = { x, y, time: +new Date() };
		this.right_button = reverse;
	},
	paint(_ctx, x, y) {
		if (this.points.length < 1) { return; }

		const i = this.points.length - 1;
		this.points[i].x = x;
		this.points[i].y = y;

		this.preview_canvas.ctx.clearRect(0, 0, this.preview_canvas.width, this.preview_canvas.height);
		if (!this.$options.stroke) {
			this.preview_canvas.ctx.drawImage(main_canvas, 0, 0);
			this.preview_canvas.ctx.strokeStyle = "white";
			this.preview_canvas.ctx.globalCompositeOperation = "difference";
			var orig_stroke_size = stroke_size;
			stroke_size = 2;
			draw_line_strip(
				this.preview_canvas.ctx,
				this.points
			);
			stroke_size = orig_stroke_size;
		} else {
			this.preview_canvas.ctx.strokeStyle = stroke_color;
			draw_line_strip(
				this.preview_canvas.ctx,
				this.points
			);
		}

		this.updateStatus();
	},
	drawPreviewUnderGrid(ctx) {
		// if (!pointer_active && !pointer_over_canvas) { return; }
		if (!this.preview_canvas) { return; }

		ctx.drawImage(this.preview_canvas, 0, 0);
	},
	/**
	 * @param {CanvasRenderingContext2D} ctx
	 * @param {boolean} [by_hand] not because of another tool: then it can stay open to changes
	 */
	complete(ctx, by_hand) {
		const { points } = this;
		const is_drawn = points.length >= 3 && !draws_nothing(this);
		if (is_drawn) {
			undoable({
				name: localize("Polygon"),
				icon: this.help_icon,
			}, () => {
				this.draw_points(ctx, points);
			}, () => box_around(points, Math.max(2, stroke_size) * 2));
		}

		this.reset();
		if (is_drawn && by_hand) {
			keep_shape_open?.(this, points, get_color_slots(this.right_button).main);
		}
	},
	draw_points(ctx, points) {
		ctx.fillStyle = fill_color;
		ctx.strokeStyle = stroke_color;

		var orig_stroke_size = stroke_size;
		if (this.$options.fill && !this.$options.stroke) {
			stroke_size = 2;
			ctx.strokeStyle = fill_color;
		}

		draw_polygon(
			ctx,
			points,
			true, // (without an outline: one of 2 px in the fill color)
			this.$options.fill
		);

		stroke_size = orig_stroke_size;
	},
	cancel() {
		this.reset();
	},
	end(ctx) {
		// WHY: the button is up when another tool finishes the polygon, and its colors
		// became the left button's. The Win98 UI does as upstream (D-064).
		if (this.points.length && get_ui_family() === "just") {
			update_fill_and_stroke_colors_and_lineWidth(this, this.right_button);
		}
		this.complete(ctx);
		update_helper_layer();
	},
	updateStatus() {
		let x_min = +Infinity;
		let x_max = -Infinity;
		let y_min = +Infinity;
		let y_max = -Infinity;
		for (const point of this.points) {
			x_min = Math.min(point.x, x_min);
			x_max = Math.max(point.x, x_max);
			y_min = Math.min(point.y, y_min);
			y_max = Math.max(point.y, y_max);
		}
		const signed_width = x_max - x_min || 1;
		const signed_height = y_max - y_min || 1;
		$status_size.text(`${signed_width}x${signed_height}`);
	},
	reset() {
		$status_size.text("");
		this.points = [];
		this.last_click_pointerdown = { x: -Infinity, y: -Infinity, time: -Infinity };
		free_canvas(this.preview_canvas);
	},
	shape_colors: true,
	$options: $ChooseShapeStyle(),
}, {
	id: TOOL_ELLIPSE,
	name: localize("Ellipse"),
	help_icon: "p_oval.gif",
	description: localize("Draws an ellipse with the selected fill style."),
	cursor: ["precise", [16, 16], "crosshair"],
	shape(ctx, x, y, w, h) {
		if (w < 0) { x += w; w = -w; }
		if (h < 0) { y += h; h = -h; }

		if (w < stroke_size || h < stroke_size) {
			ctx.fillStyle = ctx.strokeStyle;
			draw_ellipse(ctx, x, y, w, h, false, true);
		} else {
			draw_ellipse(
				ctx,
				x + ~~(stroke_size / 2),
				y + ~~(stroke_size / 2),
				w - stroke_size,
				h - stroke_size,
				this.$options.stroke,
				this.$options.fill
			);
		}
	},
	$options: $ChooseShapeStyle(),
}, {
	id: TOOL_ROUNDED_RECTANGLE,
	name: localize("Rounded Rectangle"),
	help_icon: "p_rrect.gif",
	description: localize("Draws a rounded rectangle with the selected fill style."),
	cursor: ["precise", [16, 16], "crosshair"],
	shape(ctx, x, y, w, h) {
		if (w < 0) { x += w; w = -w; }
		if (h < 0) { y += h; h = -h; }

		if (w < stroke_size || h < stroke_size) {
			ctx.fillStyle = ctx.strokeStyle;
			const radius = Math.min(8, w / 2, h / 2);
			// const radius_x = Math.min(8, w/2);
			// const radius_y = Math.min(8, h/2);
			draw_rounded_rectangle(
				ctx,
				x, y, w, h,
				radius, radius,
				// radius_x, radius_y,
				false,
				true
			);
		} else {
			const radius = Math.min(8, (w - stroke_size) / 2, (h - stroke_size) / 2);
			// const radius_x = Math.min(8, (w - stroke_size)/2);
			// const radius_y = Math.min(8, (h - stroke_size)/2);
			draw_rounded_rectangle(
				ctx,
				x + ~~(stroke_size / 2),
				y + ~~(stroke_size / 2),
				w - stroke_size,
				h - stroke_size,
				radius, radius,
				// radius_x, radius_y,
				this.$options.stroke,
				this.$options.fill
			);
		}
	},
	$options: $ChooseShapeStyle(),
}];


/** @typedef {import("./picture-snapshots.js").PictureBox} MaskBox */

/** How long a stroke mask and draw_mask_filled()'s canvas stay after the last stroke (ms). */
const STROKE_MASK_IDLE_MS = 10000;
/** @type {Set<StrokeMask>} */
const stroke_masks = new Set();
/**
 * The mask of a mask tool's stroke (pencil, brush, airbrush, eraser): opaque
 * white where drawn, see-through at the soft edges of Just's brushes (D-070);
 * `box` is the part drawn on (null = clear).
 * WHY kept between strokes (Q46): upstream made a picture-sized mask for each
 * stroke and shrank it after: two allocations of 24 MB on the GPU per stroke
 * for a 3000x2000 picture (5-11 ms each, on the GPU thread when the mouse is
 * released). Now only the drawn part is cleared, and the commit works on that
 * part only. The memory goes after STROKE_MASK_IDLE_MS without a stroke, and
 * when another picture is opened or made.
 * (One per tool: upstream lets several tools draw at once, Shift+click.)
 */
class StrokeMask {
	constructor() {
		/** @type {PixelCanvas | null} */
		this.canvas = null;
		/** @type {MaskBox | null} */
		this.box = null;
		/** The mask's opacity, a byte per pixel: only for a brush with soft edges. @type {Uint8Array | null} */
		this.coverage = null;
		this.release = debounce(() => {
			if (pointer_active) {
				this.release();
			} else {
				this.free();
			}
		}, STROKE_MASK_IDLE_MS);
	}
	/**
	 * The mask, sized to the picture, for a stroke that starts now.
	 * @returns {PixelCanvas}
	 */
	begin() {
		this.release.cancel();
		stroke_masks.add(this);
		// A stroke that never ended (its tool was switched to another during
		// the stroke) must not come back with this one.
		this.clear_drawn();
		if (!this.canvas) {
			this.canvas = make_canvas(main_canvas.width, main_canvas.height);
			this.box = null;
		} else if (this.canvas.width !== main_canvas.width || this.canvas.height !== main_canvas.height) {
			// (Resizing clears it.)
			this.canvas.width = main_canvas.width;
			this.canvas.height = main_canvas.height;
			this.box = null;
		}
		this.canvas.ctx.disable_image_smoothing();
		return this.canvas;
	}
	/**
	 * Marks the part a tool draws on: `size` wide around the points.
	 * @param {{ x: number, y: number }[]} points
	 * @param {number} size
	 */
	mark(points, size) {
		// WHY clamped only at the end: a line from a point off the picture
		// crosses it, though that point alone marks nothing on it.
		const part = box_around(points, size);
		const x1 = Math.max(0, part.x1);
		const y1 = Math.max(0, part.y1);
		const x2 = Math.min(main_canvas.width, part.x2);
		const y2 = Math.min(main_canvas.height, part.y2);
		if (x2 > x1 && y2 > y1) {
			this.box = union(this.box, { x1, y1, x2, y2 });
		}
	}
	/** @returns {Uint8Array} */
	get_coverage() {
		const length = this.canvas.width * this.canvas.height;
		if (this.coverage?.length !== length) {
			this.coverage = new Uint8Array(length);
		}
		return this.coverage;
	}
	/** @returns {MaskBox} the part of the picture a commit changes (none before the stroke drew) */
	committed_part() {
		return this.box ?? { x1: 0, y1: 0, x2: 0, y2: 0 };
	}
	/**
	 * Erases the drawn part from `ctx` (a commit or a preview), as upstream did
	 * with the whole mask: a translucent color then replaces what was there.
	 * @param {CanvasRenderingContext2D} ctx
	 */
	erase_drawn(ctx) {
		const { canvas, box } = this;
		if (canvas && box) {
			const w = box.x2 - box.x1;
			const h = box.y2 - box.y1;
			ctx.save();
			ctx.globalCompositeOperation = "destination-out";
			ctx.drawImage(canvas, box.x1, box.y1, w, h, box.x1, box.y1, w, h);
			ctx.restore();
		}
	}
	/** Clears the drawn part: the stroke was committed or canceled. */
	end() {
		this.clear_drawn();
		this.release();
	}
	clear_drawn() {
		const { canvas, box } = this;
		if (canvas && box) {
			canvas.ctx.clearRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1);
			for (let y = box.y1; this.coverage && y < box.y2; y++) {
				this.coverage.fill(0, y * canvas.width + box.x1, y * canvas.width + box.x2);
			}
		}
		this.box = null;
	}
	free() {
		this.release.cancel();
		free_canvas(this.canvas);
		this.canvas = null;
		this.box = null;
		this.coverage = null;
		stroke_masks.delete(this);
		if (stroke_masks.size === 0) {
			free_canvas(mask_fill_canvas);
			free_canvas(mask_result_canvas);
			mask_fill_canvas = null;
			mask_result_canvas = null;
		}
	}
}

/** The canvas of the last shape, clear, for the next one. @type {PixelCanvas | null} */
let spare_canvas = null;
const release_spare_canvas = debounce(() => {
	free_canvas(spare_canvas);
	spare_canvas = null;
}, STROKE_MASK_IDLE_MS);
/** @param {CanvasRenderingContext2D} ctx @param {MaskBox | null} [box] */
const clear_box = (ctx, box) => {
	if (box) {
		ctx.clearRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1);
	}
};
/**
 * A clear canvas as big as the picture, for a shape while it is drawn or changed.
 * WHY kept after that: as the masks above. Each drag of a shape's handle, and each arrow key,
 * took and freed another 24 MB of a 3000x2000 picture.
 * @returns {PixelCanvas}
 */
function take_shape_canvas() {
	release_spare_canvas.cancel();
	const { width, height } = main_canvas;
	let canvas = spare_canvas;
	spare_canvas = null;
	if (canvas?.width !== width || canvas.height !== height) {
		free_canvas(canvas);
		canvas = make_canvas(width, height);
	}
	canvas.ctx.save();
	return canvas;
}
/**
 * @param {PixelCanvas} canvas from take_shape_canvas()
 * @param {MaskBox | null} drawn the part that is not clear
 */
function give_back_shape_canvas(canvas, drawn) {
	canvas.ctx.restore(); // (colors, line width...)
	clear_box(canvas.ctx, drawn);
	free_canvas(spare_canvas); // (Shift+click: several tools at once)
	spare_canvas = canvas;
	release_spare_canvas();
}

// Another picture (File > New, Open): the old one's mask size is of no use.
$G.on("view-reset", () => {
	if (!pointer_active) {
		for (const mask of [...stroke_masks]) {
			mask.free();
		}
	}
});

/* eslint-enable no-restricted-syntax */

/**
 * A scratch canvas kept between frames, or a bigger one. It only grows: a size
 * change is an allocation (the view in previews, the stroke at a commit).
 * @param {PixelCanvas | null} canvas
 * @param {number} width
 * @param {number} height
 * @returns {PixelCanvas}
 */
function at_least(canvas, width, height) {
	if (canvas && canvas.width >= width && canvas.height >= height) {
		return canvas;
	}
	const bigger = make_canvas(Math.max(width, canvas?.width ?? 0), Math.max(height, canvas?.height ?? 0));
	free_canvas(canvas);
	return bigger;
}

/** draw_mask_filled()'s scratch canvas. @type {PixelCanvas | null} */
let mask_fill_canvas = null;
/**
 * Draws a picture-sized mask onto `ctx`, filled with `color` where it is
 * opaque: the previews and commits of the mask tools (pencil, brush,
 * airbrush, eraser). Only the part `ctx` can show is copied and colored.
 * WHY: upstream copied and colored the whole mask in every frame of a stroke
 * ("@TODO: perf"): about 11 ms a frame for a 3072x2048 picture on an Intel
 * UHD 620, though the helper layer shows only the view, and the Just preview
 * (D-037) redraws only the few pixels that changed.
 * @param {CanvasRenderingContext2D} ctx its transform only scales and moves
 * @param {HTMLCanvasElement | null} mask null: nothing drawn yet (only `stamp`)
 * @param {string | CanvasGradient | CanvasPattern} color
 * @param {(fill_ctx: CanvasRenderingContext2D) => void} [stamp] adds to the
 * mask, in picture coordinates, for this drawing only (the brush cursor)
 * @param {MaskBox | null} [limit] only this part of the picture (a commit:
 * the part the stroke drew on)
 */
function draw_mask_filled(ctx, mask, color, stamp, limit) {
	const transform = ctx.getTransform();
	// The canvas's corners in picture pixels, a pixel wider for rounding.
	let x1 = Math.max(0, Math.floor(-transform.e / transform.a) - 1);
	let y1 = Math.max(0, Math.floor(-transform.f / transform.d) - 1);
	let x2 = Math.min(main_canvas.width, Math.ceil((ctx.canvas.width - transform.e) / transform.a) + 1);
	let y2 = Math.min(main_canvas.height, Math.ceil((ctx.canvas.height - transform.f) / transform.d) + 1);
	if (limit) {
		x1 = Math.max(x1, limit.x1);
		y1 = Math.max(y1, limit.y1);
		x2 = Math.min(x2, limit.x2);
		y2 = Math.min(y2, limit.y2);
	}
	if (x2 <= x1 || y2 <= y1) {
		return;
	}
	const width = x2 - x1;
	const height = y2 - y1;
	mask_fill_canvas = at_least(mask_fill_canvas, width, height);
	const fill_ctx = mask_fill_canvas.ctx;
	// (replace_colors_with_swatch() leaves "source-in" set.)
	fill_ctx.globalCompositeOperation = "source-over";
	fill_ctx.clearRect(0, 0, width, height);
	if (mask) {
		fill_ctx.drawImage(mask, x1, y1, width, height, 0, 0, width, height);
	}
	if (stamp) {
		fill_ctx.save();
		fill_ctx.beginPath();
		fill_ctx.rect(0, 0, width, height);
		fill_ctx.clip();
		fill_ctx.translate(-x1, -y1);
		stamp(fill_ctx);
		fill_ctx.restore();
	}
	// (The offset keeps patterns and gradients aligned to the picture.)
	replace_colors_with_swatch(fill_ctx, color, x1, y1, width, height);
	ctx.drawImage(mask_fill_canvas, 0, 0, width, height, x1, y1, width, height);
}

/**
 * draw_mask_result()'s canvas (the size of the canvas it draws on), kept
 * between frames like draw_mask_filled()'s.
 * @type {PixelCanvas | null}
 */
let mask_result_canvas = null;
/** The backdrop of transparent picture pixels, as shown (see backdrop_pattern()). */
const backdrop = {
	key: "",
	/** @type {HTMLImageElement | null} */
	image: null,
	/** @type {CanvasPattern | null} */
	pattern: null,
	/** picture px per pattern px, at the zoom the pattern was made for */
	scale: 1,
};
/**
 * What a transparent pixel of the picture shows: the canvas's background
 * (the theme's checkerboard) over the canvas area's color, as a pattern in
 * picture pixels aligned to the picture's corner, like the CSS background.
 * @param {CanvasRenderingContext2D} ctx
 * @returns {CanvasPattern | null} null until the image is decoded (then the
 * helper layer is redrawn)
 */
function backdrop_pattern(ctx) {
	const canvas_style = getComputedStyle(main_canvas);
	const area_color = getComputedStyle($canvas_area[0]).backgroundColor;
	const url = canvas_style.backgroundImage.match(/^url\("?(.*?)"?\)$/)?.[1] ?? "";
	const key = `${url} ${canvas_style.backgroundColor} ${area_color} ${canvas_style.backgroundSize}`;
	if (backdrop.key !== key) {
		backdrop.key = key;
		backdrop.pattern = null;
		backdrop.image = null;
		const make = (/** @type {HTMLImageElement | null} */ image) => {
			if (backdrop.key !== key) {
				return;
			}
			const tile = make_canvas(image?.naturalWidth || 1, image?.naturalHeight || 1);
			for (const color of [area_color, canvas_style.backgroundColor]) {
				tile.ctx.fillStyle = color;
				tile.ctx.fillRect(0, 0, tile.width, tile.height);
			}
			if (image) {
				tile.ctx.drawImage(image, 0, 0);
			}
			// CSS px per tile px ("8px auto": 8 CSS px for the tile's width).
			const css_width = parseFloat(canvas_style.backgroundSize) || tile.width;
			backdrop.scale = css_width / tile.width;
			backdrop.pattern = ctx.createPattern(tile, "repeat");
			backdrop.image = image;
		};
		if (url) {
			const image = new Image();
			image.src = url;
			if (image.complete) {
				make(image);
			} else {
				image.onload = () => {
					make(image);
					update_helper_layer();
				};
			}
		} else {
			make(null);
		}
	}
	backdrop.pattern?.setTransform(new DOMMatrix().scale(backdrop.scale / magnification));
	return backdrop.pattern;
}

/**
 * Previews a mask tool's stroke as its result will look (D-037 plan c, both
 * UI families): the mask filled with `color`, or - when that replaces the
 * picture's pixels with translucent ones (a translucent color, the eraser on
 * a transparent picture) - with the backdrop those pixels will show and the
 * color over it. Upstream showed those as a moving rainbow, because the
 * preview lies over the picture and cannot make it see-through.
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLCanvasElement | null} mask
 * @param {string | CanvasGradient | CanvasPattern | null} color null: transparent
 * @param {(fill_ctx: CanvasRenderingContext2D) => void} [stamp]
 */
function draw_mask_result(ctx, mask, color, stamp) {
	const opaque = color && (typeof color !== "string" || get_rgba_from_color(color)[3] >= 253);
	if (opaque) {
		draw_mask_filled(ctx, mask, color, stamp);
		return;
	}
	if (get_layers()) {
		// (`ctx` has the active layer alone: what is under it shows through a real hole.)
		ctx.save();
		ctx.globalCompositeOperation = "destination-out";
		draw_mask_filled(ctx, mask, "#000", stamp);
		ctx.restore();
		if (color) {
			draw_mask_filled(ctx, mask, color, stamp);
		}
		return;
	}
	// Composed apart, then drawn over `ctx`: "source-atop" on `ctx` itself
	// would also paint over what is already there (the thumbnail's picture).
	const { width, height } = ctx.canvas;
	mask_result_canvas = at_least(mask_result_canvas, width, height);
	const result_ctx = mask_result_canvas.ctx;
	result_ctx.save();
	result_ctx.globalCompositeOperation = "source-over";
	result_ctx.clearRect(0, 0, width, height);
	result_ctx.beginPath();
	result_ctx.rect(0, 0, width, height);
	result_ctx.clip();
	result_ctx.setTransform(ctx.getTransform());
	result_ctx.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
	result_ctx.imageSmoothingQuality = ctx.imageSmoothingQuality;
	// The footprint first, then the backdrop and the color only where it is.
	draw_mask_filled(result_ctx, mask, "#000", stamp);
	result_ctx.globalCompositeOperation = "source-atop";
	result_ctx.imageSmoothingEnabled = false;
	const pattern = backdrop_pattern(result_ctx);
	if (pattern) {
		result_ctx.fillStyle = pattern;
		result_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	}
	if (color) {
		result_ctx.fillStyle = color;
		result_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	}
	result_ctx.restore();
	ctx.save();
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalCompositeOperation = "source-over";
	ctx.drawImage(mask_result_canvas, 0, 0, width, height, 0, 0, width, height);
	ctx.restore();
}

/**
 * Gives a tool what all tools of its kind share. Also for the shapes of the Just UI (D-077):
 * they are not in `tools`, which the Win98 Tool Box shows.
 * @param {Tool} tool
 */
function set_up_tool(tool) {
	if (tool.selectBox) {
		// TODO: is drag_start_x/y redundant with pointer_start.x/y?
		let drag_start_x = 0;
		let drag_start_y = 0;
		let pointer_has_moved = false;
		let rect_x = 0;
		let rect_y = 0;
		let rect_width = 0;
		let rect_height = 0;
		let just_put_down = false;

		tool.pointerdown = () => {
			just_put_down = Boolean(textbox);
			drag_start_x = pointer.x;
			drag_start_y = pointer.y;
			pointer_has_moved = false;
			$G.one("pointermove", () => {
				pointer_has_moved = true;
			});
			if (selection) {
				meld_selection_into_canvas();
			}
			if (textbox) {
				meld_textbox_into_canvas();
				history_node_to_cancel_to = current_history_node; // (Escape takes back the new box, not this text)
			}
			canvas_handles.hide();
		};
		tool.paint = () => {
			rect_x = ~~Math.max(0, Math.min(drag_start_x, pointer.x));
			rect_y = ~~Math.max(0, Math.min(drag_start_y, pointer.y));
			rect_width = (~~Math.min(main_canvas.width, Math.max(drag_start_x, pointer.x) + 1)) - rect_x;
			rect_height = (~~Math.min(main_canvas.height, Math.max(drag_start_y, pointer.y) + 1)) - rect_y;
			$status_size.text(`${rect_width}x${rect_height}`); // note that OnCanvasObject/OnCanvasTextBox/OnCanvasSelection also manages this status text
		};
		tool.pointerup = () => {
			$status_size.text(""); // note that OnCanvasObject/OnCanvasTextBox/OnCanvasSelection also manages this status text
			canvas_handles.show();
			tool.selectBox(rect_x, rect_y, rect_width, rect_height, just_put_down);
		};
		tool.cancel = () => {
			canvas_handles.show();
		};
		tool.drawPreviewUnderGrid = (ctx) => {
			if (!pointer_active) { return; }
			if (!pointer_has_moved) { return; }

			// make the document canvas part of the helper canvas so that inversion can apply to it
			ctx.drawImage(main_canvas, 0, 0);
		};
		tool.drawPreviewAboveGrid = (ctx, _x, _y, _grid_visible, scale, translate_x, translate_y, no_picture) => {
			if (!pointer_active) { return; }
			if (!pointer_has_moved) { return; }

			if (no_picture) {
				// (The far edges, one line width inside the box.)
				const x2 = rect_x + rect_width - outline_width() / scale;
				const y2 = rect_y + rect_height - outline_width() / scale;
				draw_plain_outline(ctx, [{ x: rect_x, y: rect_y }, { x: x2, y: rect_y }, { x: x2, y: y2 }, { x: rect_x, y: y2 }], true, scale, translate_x, translate_y);
			} else {
				draw_selection_box(ctx, rect_x, rect_y, rect_width, rect_height, scale, translate_x, translate_y);
			}
		};
	}
	if (tool.shape || tool.draw_points) {
		// A canvas for rendering a preview of the shape
		tool.shape_canvas = null;
		// Around these points it is drawn: the preview and the history take that part.
		tool.shape_points = [];

		/** How far around the points, with the size it was drawn with. */
		let reach = 0;
		/** The part of its canvas that has something. */
		const drawn_part = () => (tool.shape_points.length ? box_around(tool.shape_points, reach) : null);

		tool.begin_shape = () => {
			tool.free_shape();
			tool.shape_canvas = take_shape_canvas();
		};
		tool.draw_shape = (points, shape = tool.shape) => {
			const { ctx } = tool.shape_canvas;
			clear_box(ctx, drawn_part());
			tool.shape_points = points;
			reach = Math.max(2, stroke_size) * 2;
			if (tool.draw_points) {
				if (!draws_nothing(tool)) {
					tool.draw_points(ctx, points);
				}
				return;
			}
			const [from, to] = points;
			ctx.fillStyle = main_ctx.fillStyle;
			ctx.strokeStyle = main_ctx.strokeStyle;
			ctx.lineWidth = main_ctx.lineWidth;
			if (draws_nothing(tool)) {
				return;
			}
			let [x, y, width, height] = [from.x, from.y, to.x - from.x, to.y - from.y];
			// In the Just UI the middle of the outline lies on the box that was dragged, as in
			// Windows 11 Paint (D-077 Am. 1); in the Win98 UI the box has all of it inside.
			// (A line has no box.)
			if (keep_shape_open && tool.$options?.stroke && !tool.stroke_only) {
				x = Math.min(from.x, to.x) - Math.floor(stroke_size / 2);
				y = Math.min(from.y, to.y) - Math.floor(stroke_size / 2);
				width = Math.abs(width) + stroke_size;
				height = Math.abs(height) + stroke_size;
			}
			shape.call(tool, ctx, x, y, width, height);
		};
		/** Puts it on the picture. @returns {import("./picture-snapshots.js").PictureBox} where */
		tool.end_shape = () => {
			const box = drawn_part();
			const [x, y] = [Math.max(0, box.x1), Math.max(0, box.y1)];
			const [width, height] = [Math.min(main_canvas.width, box.x2) - x, Math.min(main_canvas.height, box.y2) - y];
			if (width > 0 && height > 0) {
				main_ctx.drawImage(tool.shape_canvas, x, y, width, height, x, y, width, height);
			}
			tool.free_shape();
			return box;
		};
		tool.free_shape = () => {
			if (tool.shape_canvas) {
				give_back_shape_canvas(tool.shape_canvas, drawn_part());
			}
			tool.shape_canvas = null;
			tool.shape_points = [];
		};
	}
	if (tool.draw_points) {
		// Curve and Polygon have a preview of their own while they are drawn, and this one while
		// they are open to changes (D-072).
		const { cancel, drawPreviewUnderGrid } = tool;
		tool.cancel = () => {
			tool.free_shape();
			cancel.call(tool);
		};
		tool.drawPreviewUnderGrid = (ctx, x, y) => {
			if (tool.shape_canvas) {
				ctx.drawImage(tool.shape_canvas, 0, 0);
			} else {
				drawPreviewUnderGrid.call(tool, ctx, x, y);
			}
		};
	}
	if (tool.shape) {
		/** @type {import("./color-slots.js").MainColorSlot} */
		let outline;
		/** Where it was drawn from and to. @type {{ x: number, y: number }[]} */
		let corners = [];

		tool.cancel = tool.free_shape;
		tool.pointerdown = () => {
			outline = get_color_slots(reverse).main;
			tool.begin_shape();
		};
		tool.paint = () => {
			if (!tool.shape_canvas) { return; } // (the tool was picked during another tool's stroke)
			corners = [pointer_start, pointer];
			tool.draw_shape(corners);
			const signed_width = pointer.x - pointer_start.x || 1;
			const signed_height = pointer.y - pointer_start.y || 1;
			$status_size.text(`${signed_width}x${signed_height}`);
		};
		tool.pointerup = () => {
			$status_size.text(""); // also handles canceling with two mouse buttons or escape key
			if (!tool.shape_canvas) { return; }
			const [from, to] = corners;
			// (A click that puts down the shape before it draws none.)
			if (draws_nothing(tool) || (keep_shape_open && from.x === to.x && from.y === to.y)) {
				tool.cancel();
				return;
			}
			let box;
			undoable({
				name: tool.name,
				icon: tool.help_icon,
			}, () => {
				box = tool.end_shape();
			}, () => box);
			keep_shape_open?.(tool, corners, outline);
		};
		tool.drawPreviewUnderGrid = (ctx) => {
			if (!tool.shape_canvas) { return; }

			ctx.drawImage(tool.shape_canvas, 0, 0);
		};
	}
	if (tool.get_brush) {
		tool.mask_reach = () => (has_soft_edges(tool) ? soft_brush.reach(tool.get_brush()) : tool.get_brush().size);
		tool.paint_mask = (mask_ctx) => {
			const brush = tool.get_brush();
			// WHY not upstream's way (D-037): upstream drew the brush's
			// outline at every point of the line, one 1x1 fillRect per
			// outline pixel, and stamped the ends: a 248 px brush has ~780
			// outline pixels, so a 15 px mouse move made ~12000 rects
			// (~20 ms, Intel UHD 620). Stamping the whole brush at every
			// point gave the same pixels in ~2 ms, but ~12 ms for a fast
			// 100 px move (Q49); now one rect per row of the result. The
			// mask is opaque or clear, so overlaps change nothing.
			if (brush.size > 1) {
				stamp_brush_line(mask_ctx, pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, brush.shape, brush.size);
			} else {
				// Every brush of 1 px is that pixel. WHY not stamped: its canvas is made with WebGL,
				// which started with the first dot of the Pencil (D-048).
				bresenham_line(pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, (x, y) => {
					mask_ctx.fillRect(x, y, 1, 1);
				});
			}
		};
	}
	if (tool.paint_mask) {
		const mask = new StrokeMask();

		// binary mask of the drawn area, either opaque white or transparent
		tool.mask_canvas = null;

		const end_stroke = () => {
			tool.mask_canvas = null;
			mask.end();
		};
		tool.pointerdown = () => {
			tool.mask_canvas = mask.begin();
			soft_brush?.begin();
		};
		tool.paint = (_ctx, x, y) => {
			// (No stroke of its own: the tool was picked during another tool's
			// stroke, and a size key repaints the selected tools.)
			if (!tool.mask_canvas) {
				return;
			}
			mask.mark([pointer_previous, pointer], tool.mask_reach());
			if (has_soft_edges(tool)) {
				soft_brush.paint(tool.mask_canvas, mask.get_coverage(), pointer_previous, pointer, tool.get_brush());
			} else {
				tool.paint_mask(tool.mask_canvas.ctx, x, y);
			}
		};
		tool.pointerup = () => {
			if (!tool.mask_canvas) {
				return; // not sure why this would happen per se
			}
			const is_drawn = !has_soft_edges(tool) || soft_brush.end(tool.mask_canvas, mask.get_coverage());
			// Nothing is drawn (D-078; Opacity 0 %, D-071), so there is no step in the history either.
			if (!is_drawn || (stroke_opacity === 0 && !monochrome)) {
				end_stroke();
				return;
			}
			const changed = mask.committed_part();
			undoable({
				name: tool.get_undo_name?.() ?? tool.name,
				icon: tool.help_icon,
			}, () => {
				tool.render_from_mask(main_ctx);
				end_stroke();
			}, () => changed);
		};
		tool.cancel = () => {
			if (tool.mask_canvas) {
				end_stroke();
			}
		};
		tool.render_from_mask = (ctx, previewing) => { // could be private
			const color = tool.get_result_color ? tool.get_result_color() : stroke_color;
			ctx.save();
			ctx.globalAlpha = monochrome ? 1 : stroke_opacity;
			if (previewing) {
				// dynamic cursor preview:
				// stamp just onto the temporary canvas so it's temporary
				// (Not during a stroke with soft edges: it is in the mask, and
				// its edges would add up.)
				const stamp_cursor = tool.dynamic_preview_cursor && !(tool.mask_canvas && has_soft_edges(tool)) ?
					(fill_ctx) => { stamp_brush(fill_ctx, tool); } : undefined;
				draw_mask_result(ctx, tool.mask_canvas, color, stamp_cursor);
				ctx.restore();
				return;
			}
			// An opaque color covers what is there. WHY not the same way as the
			// others: a soft edge would leave a pixel a step under opaque.
			if (typeof color !== "string" || get_rgba_from_color(color)[3] < 255) {
				mask.erase_drawn(ctx);
				ctx.globalCompositeOperation = "lighter";
			}
			if (color) {
				draw_mask_filled(ctx, tool.mask_canvas, color, undefined, mask.committed_part());
			}
			ctx.restore();
		};
		// (The eraser has its own: it shows its square too.)
		tool.drawPreviewUnderGrid ??= (ctx) => {
			if (!pointer_active && !pointer_over_canvas) { return; }
			// (Before a stroke only the brush has something to show: its cursor.)
			if (!tool.mask_canvas && !tool.dynamic_preview_cursor) { return; }

			tool.render_from_mask(ctx, true);
		};
	}
}
tools.forEach(set_up_tool);


export {
	TEXTURED_BRUSHES, clear_box, give_back_shape_canvas, has_soft_edges, set_magnifier_zoom, set_shape_keeper, set_soft_brush, set_stroke_opacity, set_up_tool, take_shape_canvas,
	TOOL_AIRBRUSH, TOOL_BRUSH, TOOL_CURVE, TOOL_ELLIPSE, TOOL_ERASER,
	TOOL_FILL, TOOL_FREE_FORM_SELECT, TOOL_LINE, TOOL_MAGNIFIER,
	TOOL_PENCIL, TOOL_PICK_COLOR, TOOL_POLYGON, TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, TOOL_SELECT, TOOL_TEXT,
	tools
};
// Temporary globals until all dependent code is converted to ES Modules
window.TOOL_PENCIL = TOOL_PENCIL; // used by app-state.js
