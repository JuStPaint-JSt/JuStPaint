// @ts-check
/* global selection:writable, stroke_size:writable, textbox:writable */
/* global $canvas, $canvas_area, $status_size, airbrush_size, brush_shape, brush_size, button, canvas_handles, ctrl, eraser_size, fill_color, pick_color_slot, get_language, localize, magnification, main_canvas, main_ctx, pencil_size, pointer, pointer_active, pointer_over_canvas, pointer_previous, pointer_start, return_to_magnification, reverse, selected_colors, shift, stroke_color, transparency, update_fill_and_stroke_colors_and_lineWidth */
import { OnCanvasSelection } from "./OnCanvasSelection.js";
import { OnCanvasTextBox } from "./OnCanvasTextBox.js";
import { get_color_slots, get_empty_color } from "./color-slots.js";
import { box_around, box_of } from "./picture-snapshots.js";
// import { get_language, localize } from "./app-localization.js";
import { deselect, get_tool_by_id, meld_selection_into_canvas, meld_textbox_into_canvas, set_magnification, show_error_message, undoable, update_helper_layer } from "./functions.js";
import { $G, debounce, E, get_icon_for_tool, get_icon_for_tools, get_rgba_from_color, load_script, make_canvas, make_css_cursor } from "./helpers.js";
import { bresenham_line, copy_contents_within_polygon, draw_bezier_curve, draw_ellipse, draw_fill, draw_line, draw_line_strip, draw_noncontiguous_fill, draw_polygon, draw_quadratic_curve, draw_rounded_rectangle, draw_plain_outline, outline_width, draw_selection_box, replace_colors_with_swatch, stamp_brush_canvas, stamp_brush_line, update_brush_for_drawing_lines } from "./image-manipulation.js";
import { get_ui_family } from "./theme.js";
import { $ChooseShapeStyle, $choose_airbrush_size, $choose_brush, $choose_eraser_size, $choose_magnification, $choose_stroke_size, $choose_transparent_mode } from "./tool-options.js";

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
/** The Eraser's StrokeMask (made at its first stroke: the class is defined below). */
/** @type {StrokeMask | undefined} */
let eraser_mask;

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
 * "No outline" with "No fill", which only the Just UI offers (D-059): the shape
 * is empty. It leaves no step in the history either.
 * @param {Tool} tool
 */
const draws_nothing = ({ $options }) => $options?.stroke === false && $options.fill === false;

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

		bresenham_line(pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, (x, y) => {
			this.ffs_paint_iteration(x, y);
		});

		// Note: MS Paint in Windows 98 shows the difference between the starting point and the current mouse position
		// An absolute bounding box seems more useful though.
		$status_size.text(`${this.x_max - this.x_min}x${this.y_max - this.y_min}`);
	},
	ffs_paint_iteration(x, y) {
		// Constrain the inversion paint brush position to the canvas
		x = Math.min(main_canvas.width, x);
		x = Math.max(0, x);
		y = Math.min(main_canvas.height, y);
		y = Math.max(0, y);

		// Find the dimensions on the canvas of the tiny square to invert
		const inversion_size = 2;
		const rect_x = ~~(x - inversion_size / 2);
		const rect_y = ~~(y - inversion_size / 2);
		const rect_w = inversion_size;
		const rect_h = inversion_size;

		const ctx_dest = this.preview_canvas.ctx;
		const id_src = main_ctx.getImageData(rect_x, rect_y, rect_w, rect_h);
		const id_dest = ctx_dest.getImageData(rect_x, rect_y, rect_w, rect_h);

		for (let i = 0, l = id_dest.data.length; i < l; i += 4) {
			id_dest.data[i + 0] = 255 - id_src.data[i + 0];
			id_dest.data[i + 1] = 255 - id_src.data[i + 1];
			id_dest.data[i + 2] = 255 - id_src.data[i + 2];
			id_dest.data[i + 3] = 255;
			// @TODO maybe: invert based on id_src.data[i+3] and the checkered background
		}

		ctx_dest.putImageData(id_dest, rect_x, rect_y);
	},
	pointerup() {
		$status_size.text("");
		this.preview_canvas.width = 1;
		this.preview_canvas.height = 1;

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
			icon: get_icon_for_tool(get_tool_by_id(TOOL_FREE_FORM_SELECT)),
			soft: true,
		}, () => {
			selection = new OnCanvasSelection(
				this.x_min,
				this.y_min,
				this.x_max - this.x_min,
				this.y_max - this.y_min,
				contents_within_polygon,
			);
			selection.cut_out_background();
			// (Windows 11 Paint shows the drawn path inside the box.)
			selection.set_outline({
				points: this.points.map(({ x, y }) => ({ x: x - this.x_min, y: y - this.y_min })),
				width: this.x_max - this.x_min,
				height: this.y_max - this.y_min,
			});
		}, () => box_of(selection));
	},
	cancel() {
		if (!this.preview_canvas) { return; }
		this.preview_canvas.width = 1;
		this.preview_canvas.height = 1;
	},
	drawPreviewUnderGrid(ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) {
		if (!pointer_active && !pointer_over_canvas) { return; }
		if (!this.preview_canvas) { return; }

		ctx.scale(scale, scale);
		ctx.translate(translate_x, translate_y);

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
					var cropped_canvas = make_canvas(rect_width, rect_height);
					cropped_canvas.ctx.drawImage(main_canvas, -rect_x, -rect_y);
					main_ctx.copy(cropped_canvas);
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
					name: `${localize("Free-Form Select")}⊕${localize("Select")}`,
					icon: get_icon_for_tools([
						get_tool_by_id(TOOL_FREE_FORM_SELECT),
						get_tool_by_id(TOOL_SELECT),
					]),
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
					icon: get_icon_for_tool(get_tool_by_id(TOOL_SELECT)),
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

	// binary mask of the drawn area, either opaque white or transparent
	mask_canvas: null,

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

	drawPreviewUnderGrid(ctx, x, y, _grid_visible, scale, translate_x, translate_y) {
		if (!pointer_active && !pointer_over_canvas) { return; }
		const { rect_x, rect_y, rect_w, rect_h } = this.get_rect(x, y);

		ctx.scale(scale, scale);
		ctx.translate(translate_x, translate_y);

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
	pointerdown() {
		eraser_mask ??= new StrokeMask();
		this.mask_canvas = eraser_mask.begin();
	},
	render_from_mask(ctx, previewing) {
		eraser_mask?.erase_drawn(ctx);

		const color = this.get_result_color();
		if (previewing) {
			draw_mask_result(ctx, this.mask_canvas, color);
		} else if (color) {
			draw_mask_filled(ctx, this.mask_canvas, color, undefined, eraser_mask ? eraser_mask.committed_part() : null);
		}
	},
	pointerup() {
		if (!this.mask_canvas) {
			return; // not sure why this would happen per se
		}
		const changed = eraser_mask?.committed_part();
		undoable({
			name: get_language().match(/^en\b/) ? (this.color_eraser_mode ? "Color Eraser" : "Eraser") : localize("Eraser/Color Eraser"),
			icon: get_icon_for_tool(this),
		}, () => {
			this.render_from_mask(main_ctx);

			this.mask_canvas = null;
			eraser_mask?.end();
		}, () => changed);
	},
	cancel() {
		if (this.mask_canvas) {
			this.mask_canvas = null;
			eraser_mask?.end();
		}
	},
	paint(ctx, _x, _y) {
		bresenham_line(pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, (x, y) => {
			this.eraser_paint_iteration(ctx, x, y);
		});
	},
	eraser_paint_iteration(ctx, x, y) {
		// (No stroke of its own: the tool was picked during another tool's
		// stroke, and a size key repaints the selected tools.)
		if (!this.mask_canvas) {
			return;
		}
		const { rect_x, rect_y, rect_w, rect_h } = this.get_rect(x, y);
		eraser_mask?.mark([{ x, y }], eraser_size);

		this.color_eraser_mode = button !== 0;

		if (!this.color_eraser_mode) {
			// Eraser
			this.mask_canvas.ctx.fillStyle = "white";
			this.mask_canvas.ctx.fillRect(rect_x, rect_y, rect_w, rect_h);
		} else {
			// Color Eraser
			// Right click with the eraser to selectively replace
			// the selected foreground color with the selected background color
			// (the Just UI: the selected color with the other one, D-065)

			const fg_rgba = get_rgba_from_color(selected_colors[get_color_slots().main]);

			const test_image_data = ctx.getImageData(rect_x, rect_y, rect_w, rect_h);
			const result_image_data = this.mask_canvas.ctx.getImageData(rect_x, rect_y, rect_w, rect_h);

			const fill_threshold = 1; // 1 is just enough for a workaround for Brave browser's farbling: https://github.com/1j01/jspaint/issues/184

			for (let i = 0, l = test_image_data.data.length; i < l; i += 4) {
				if (
					Math.abs(test_image_data.data[i + 0] - fg_rgba[0]) <= fill_threshold &&
					Math.abs(test_image_data.data[i + 1] - fg_rgba[1]) <= fill_threshold &&
					Math.abs(test_image_data.data[i + 2] - fg_rgba[2]) <= fill_threshold &&
					Math.abs(test_image_data.data[i + 3] - fg_rgba[3]) <= fill_threshold
				) {
					result_image_data.data[i + 0] = 255;
					result_image_data.data[i + 1] = 255;
					result_image_data.data[i + 2] = 255;
					result_image_data.data[i + 3] = 255;
				}
			}

			this.mask_canvas.ctx.putImageData(result_image_data, rect_x, rect_y);
		}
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
		if (shift) {
			undoable({
				name: "Replace Color",
				icon: get_icon_for_tool(this),
			}, () => {
				// Perform global color replacement
				changed = draw_noncontiguous_fill(ctx, x, y, fill_color);
			}, () => changed);
		} else {
			undoable({
				name: localize("Fill With Color"),
				icon: get_icon_for_tool(this),
			}, () => {
				// Perform a normal fill operation
				changed = draw_fill(ctx, x, y, fill_color);
			}, () => changed);
		}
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
	paint(ctx, x, y) {
		if (x >= 0 && y >= 0 && x < main_canvas.width && y < main_canvas.height) {
			const id = ctx.getImageData(~~x, ~~y, 1, 1);
			const [r, g, b, a] = id.data;
			this.current_color = `rgba(${r},${g},${b},${a / 255})`;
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

		const id_src = main_canvas.ctx.getImageData(rect_x, rect_y, rect_w + 1, rect_h + 1);
		const id_dest = ctx.getImageData((rect_x + translate_x) * scale, (rect_y + translate_y) * scale, rect_w * scale + 1, rect_h * scale + 1);

		function copyPixelInverted(x_dest, y_dest) {
			const x_src = ~~(x_dest / scale);
			const y_src = ~~(y_dest / scale);
			const index_src = (x_src + y_src * id_src.width) * 4;
			const index_dest = (x_dest + y_dest * id_dest.width) * 4;
			id_dest.data[index_dest + 0] = 255 - id_src.data[index_src + 0];
			id_dest.data[index_dest + 1] = 255 - id_src.data[index_src + 1];
			id_dest.data[index_dest + 2] = 255 - id_src.data[index_src + 2];
			id_dest.data[index_dest + 3] = 255;
			// @TODO maybe: invert based on id_src.data[index_src+3] and the checkered background
		}

		for (let x = 0, limit = id_dest.width; x < limit; x += 1) {
			copyPixelInverted(x, 0);
			copyPixelInverted(x, id_dest.height - 1);
		}
		for (let y = 1, limit = id_dest.height - 1; y < limit; y += 1) {
			copyPixelInverted(0, y);
			copyPixelInverted(id_dest.width - 1, y);
		}

		// for debug: fill rect
		// for (let x = 0, x_limit = id_dest.width; x < x_limit; x += 1) {
		// 	for (let y = 1, y_limit = id_dest.height - 1; y < y_limit; y += 1) {
		// 		copyPixelInverted(x, y);
		// 	}
		// }

		ctx.putImageData(id_dest, (rect_x + translate_x) * scale, (rect_y + translate_y) * scale);

		// debug:
		// ctx.scale(scale, scale);
		// ctx.translate(translate_x, translate_y);
		// ctx.strokeStyle = "#f0f";
		// ctx.strokeRect(rect_x1, rect_y1, rect_w, rect_h);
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
	get_brush() {
		return { size: brush_size, shape: brush_shape };
	},
	$options: $choose_brush,
}, {
	id: TOOL_AIRBRUSH,
	name: localize("Airbrush"),
	help_icon: "p_airb.gif",
	description: localize("Draws using an airbrush of the selected size."),
	cursor: ["airbrush", [7, 22], "crosshair"],
	paint_on_time_interval: 5,
	mask_reach() {
		return airbrush_size;
	},
	paint_mask(ctx, x, y) {
		const r = airbrush_size / 2;
		for (let i = 0; i < 6 + r / 5; i++) {
			const rx = (Math.random() * 2 - 1) * r;
			const ry = (Math.random() * 2 - 1) * r;
			const d = rx * rx + ry * ry;
			if (d <= r * r) {
				ctx.fillRect(x + ~~rx, y + ~~ry, 1, 1);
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
	selectBox(rect_x, rect_y, rect_width, rect_height) {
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
	pointerup(ctx, _x, _y) {
		if (this.points.length >= 4) {
			const changed = box_around(this.points, stroke_size * 2);
			undoable({
				name: localize("Curve"),
				icon: get_icon_for_tool(this),
			}, () => {
				ctx.drawImage(this.preview_canvas, 0, 0);
			}, () => changed);
			this.points = [];
			$status_size.text("");
		}
	},
	pointerdown(_ctx, x, y) {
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

		update_brush_for_drawing_lines(stroke_size);

		const i = this.points.length - 1;
		this.points[i].x = x;
		this.points[i].y = y;

		this.preview_canvas.ctx.clearRect(0, 0, this.preview_canvas.width, this.preview_canvas.height);
		this.preview_canvas.ctx.strokeStyle = stroke_color;

		// Draw curves on preview canvas
		if (this.points.length === 4) {
			draw_bezier_curve(
				this.preview_canvas.ctx,
				this.points[0].x, this.points[0].y,
				this.points[2].x, this.points[2].y,
				this.points[3].x, this.points[3].y,
				this.points[1].x, this.points[1].y,
				stroke_size
			);
		} else if (this.points.length === 3) {
			draw_quadratic_curve(
				this.preview_canvas.ctx,
				this.points[0].x, this.points[0].y,
				this.points[2].x, this.points[2].y,
				this.points[1].x, this.points[1].y,
				stroke_size
			);
		} else if (this.points.length === 2) {
			draw_line(
				this.preview_canvas.ctx,
				this.points[0].x, this.points[0].y,
				this.points[1].x, this.points[1].y,
				stroke_size
			);
		} else {
			draw_line(
				this.preview_canvas.ctx,
				this.points[0].x, this.points[0].y,
				this.points[0].x, this.points[0].y,
				stroke_size
			);
		}

		// MS Paint shows the mouse position relative to the first point
		// (and is afraid of the number zero)
		const signed_width = x - this.points[0].x || 1;
		const signed_height = y - this.points[0].y || 1;
		$status_size.text(`${signed_width}x${signed_height}`);
		// I don't know how helpful this is, might be more useful to show the number of points:
		// $status_size.text(`${this.points.length} / 4 points`);
	},
	drawPreviewUnderGrid(ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) {
		// if (!pointer_active && !pointer_over_canvas) { return; }
		if (!this.preview_canvas) { return; }
		ctx.scale(scale, scale);
		ctx.translate(translate_x, translate_y);

		if (this.points.length >= 1) {
			ctx.drawImage(this.preview_canvas, 0, 0);
		}
	},
	cancel() {
		this.points = [];
		$status_size.text("");
	},
	end() {
		this.points = [];
		update_helper_layer();
		$status_size.text("");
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
			if (w < stroke_size * 2 || h < stroke_size * 2) {
				ctx.save();
				ctx.fillStyle = ctx.strokeStyle;
				ctx.fillRect(x, y, w, h);
				ctx.restore();
			} else {
				ctx.save();
				ctx.fillStyle = ctx.strokeStyle;
				ctx.fillRect(x, y, stroke_size, h);
				ctx.fillRect(x + w - stroke_size, y, stroke_size, h);
				ctx.fillRect(x, y, w, stroke_size);
				ctx.fillRect(x, y + h - stroke_size, w, stroke_size);
				ctx.restore();
			}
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
	last_click_pointerup: { x: -Infinity, y: -Infinity, time: -Infinity },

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
		if (d < stroke_size * 5.1010101) { // arbitrary number (@TODO: find correct value (or formula))
			this.complete(ctx);
		}

		this.last_click_pointerup = { x, y, time: +(new Date()) };

		this.updateStatus();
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
			if (d < 4.1010101 && dt < 250) { // arbitrary 101 (@TODO: find correct value (or formula))
				this.complete(ctx);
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
		} else if (this.points.length > 1) {
			this.preview_canvas.ctx.strokeStyle = stroke_color;
			draw_line_strip(
				this.preview_canvas.ctx,
				this.points
			);
		} else {
			draw_line(
				this.preview_canvas.ctx,
				this.points[0].x, this.points[0].y,
				this.points[0].x, this.points[0].y,
				stroke_size
			);
		}

		this.updateStatus();
	},
	drawPreviewUnderGrid(ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) {
		// if (!pointer_active && !pointer_over_canvas) { return; }
		if (!this.preview_canvas) { return; }

		ctx.scale(scale, scale);
		ctx.translate(translate_x, translate_y);

		ctx.drawImage(this.preview_canvas, 0, 0);
	},
	complete(ctx) {
		if (this.points.length >= 3 && !draws_nothing(this)) {
			undoable({
				name: localize("Polygon"),
				icon: get_icon_for_tool(this),
			}, () => {
				ctx.fillStyle = fill_color;
				ctx.strokeStyle = stroke_color;

				var orig_stroke_size = stroke_size;
				if (this.$options.fill && !this.$options.stroke) {
					stroke_size = 2;
					ctx.strokeStyle = fill_color;
				}

				draw_polygon(
					ctx,
					this.points,
					this.$options.stroke || (this.$options.fill && !this.$options.stroke),
					this.$options.fill
				);

				stroke_size = orig_stroke_size;
			}, () => box_around(this.points, Math.max(2, stroke_size) * 2));
		}

		this.reset();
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
		this.last_click_pointerup = { x: -Infinity, y: -Infinity, time: -Infinity };

		if (!this.preview_canvas) { return; }
		this.preview_canvas.width = 1;
		this.preview_canvas.height = 1;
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
 * The binary mask of a mask tool's stroke (pencil, brush, airbrush, eraser):
 * opaque white where drawn; `box` is the part drawn on (null = clear).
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
			const box = this.box;
			this.box = box ? {
				x1: Math.min(box.x1, x1),
				y1: Math.min(box.y1, y1),
				x2: Math.max(box.x2, x2),
				y2: Math.max(box.y2, y2),
			} : { x1, y1, x2, y2 };
		}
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
		}
		this.box = null;
	}
	free() {
		this.release.cancel();
		if (this.canvas) {
			this.canvas.width = 1;
			this.canvas.height = 1;
		}
		this.canvas = null;
		this.box = null;
		stroke_masks.delete(this);
		if (stroke_masks.size === 0) {
			for (const canvas of [mask_fill_canvas, mask_result_canvas]) {
				if (canvas) {
					canvas.width = 1;
					canvas.height = 1;
				}
			}
			mask_fill_canvas = null;
			mask_result_canvas = null;
		}
	}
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
 * draw_mask_filled()'s scratch canvas, kept between frames. It only grows:
 * a size change is an allocation (the view in previews, the stroke at a commit).
 * @type {PixelCanvas | null}
 */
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
	if (!mask_fill_canvas || mask_fill_canvas.width < width || mask_fill_canvas.height < height) {
		const old = mask_fill_canvas;
		mask_fill_canvas = make_canvas(Math.max(width, old?.width ?? 0), Math.max(height, old?.height ?? 0));
		if (old) {
			old.width = 1;
			old.height = 1;
		}
	}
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
			image.onload = () => {
				make(image);
				update_helper_layer();
			};
			image.src = url;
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
	// Composed apart, then drawn over `ctx`: "source-atop" on `ctx` itself
	// would also paint over what is already there (the thumbnail's picture).
	const { width, height } = ctx.canvas;
	if (!mask_result_canvas || mask_result_canvas.width < width || mask_result_canvas.height < height) {
		const old = mask_result_canvas;
		mask_result_canvas = make_canvas(Math.max(width, old?.width ?? 0), Math.max(height, old?.height ?? 0));
		if (old) {
			old.width = 1;
			old.height = 1;
		}
	}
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

tools.forEach((tool) => {
	if (tool.selectBox) {
		// TODO: is drag_start_x/y redundant with pointer_start.x/y?
		let drag_start_x = 0;
		let drag_start_y = 0;
		let pointer_has_moved = false;
		let rect_x = 0;
		let rect_y = 0;
		let rect_width = 0;
		let rect_height = 0;

		tool.pointerdown = () => {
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
			}
			canvas_handles.hide();
		};
		tool.paint = () => {
			rect_x = ~~Math.max(0, Math.min(drag_start_x, pointer.x));
			rect_y = ~~Math.max(0, Math.min(drag_start_y, pointer.y));
			rect_width = (~~Math.min(main_canvas.width, Math.max(drag_start_x, pointer.x) + 1)) - rect_x;
			rect_height = (~~Math.min(main_canvas.height, Math.max(drag_start_y, pointer.y + 1))) - rect_y;
			$status_size.text(`${rect_width}x${rect_height}`); // note that OnCanvasObject/OnCanvasTextBox/OnCanvasSelection also manages this status text
		};
		tool.pointerup = () => {
			$status_size.text(""); // note that OnCanvasObject/OnCanvasTextBox/OnCanvasSelection also manages this status text
			canvas_handles.show();
			tool.selectBox(rect_x, rect_y, rect_width, rect_height);
		};
		tool.cancel = () => {
			canvas_handles.show();
		};
		tool.drawPreviewUnderGrid = (ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) => {
			if (!pointer_active) { return; }
			if (!pointer_has_moved) { return; }

			ctx.scale(scale, scale);
			ctx.translate(translate_x, translate_y);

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
	if (tool.shape) {
		tool.shape_canvas = null;
		/** Where the shape was drawn last. @type {import("./picture-snapshots.js").PictureBox} */
		let shape_box;
		tool.pointerdown = () => {
			tool.shape_canvas = make_canvas(main_canvas.width, main_canvas.height);
		};
		tool.paint = () => {
			tool.shape_canvas.ctx.clearRect(0, 0, tool.shape_canvas.width, tool.shape_canvas.height);
			tool.shape_canvas.ctx.fillStyle = main_ctx.fillStyle;
			tool.shape_canvas.ctx.strokeStyle = main_ctx.strokeStyle;
			tool.shape_canvas.ctx.lineWidth = main_ctx.lineWidth;
			if (!draws_nothing(tool)) {
				tool.shape(tool.shape_canvas.ctx, pointer_start.x, pointer_start.y, pointer.x - pointer_start.x, pointer.y - pointer_start.y);
			}
			shape_box = box_around([pointer_start, pointer], stroke_size * 2);
			const signed_width = pointer.x - pointer_start.x || 1;
			const signed_height = pointer.y - pointer_start.y || 1;
			$status_size.text(`${signed_width}x${signed_height}`);
		};
		tool.pointerup = () => {
			$status_size.text(""); // also handles canceling with two mouse buttons or escape key
			if (!tool.shape_canvas) { return; }
			if (draws_nothing(tool)) {
				tool.shape_canvas = null;
				return;
			}
			undoable({
				name: tool.name,
				icon: get_icon_for_tool(tool),
			}, () => {
				main_ctx.drawImage(tool.shape_canvas, 0, 0);
				tool.shape_canvas = null;
			}, () => shape_box);
		};
		tool.drawPreviewUnderGrid = (ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) => {
			if (!pointer_active) { return; }
			if (!tool.shape_canvas) { return; }

			ctx.scale(scale, scale);
			ctx.translate(translate_x, translate_y);

			ctx.drawImage(tool.shape_canvas, 0, 0);
		};
	}
	if (tool.paint_mask) {
		const mask = new StrokeMask();

		// binary mask of the drawn area, either opaque white or transparent
		tool.mask_canvas = null;

		tool.pointerdown = (_ctx, _x, _y) => {
			tool.mask_canvas = mask.begin();
		};
		tool.pointerup = () => {
			if (!tool.mask_canvas) {
				return; // not sure why this would happen per se
			}
			const changed = mask.committed_part();
			undoable({
				name: tool.name,
				icon: get_icon_for_tool(tool),
			}, () => {
				tool.render_from_mask(main_ctx);

				tool.mask_canvas = null;
				mask.end();
			}, () => changed);
		};
		tool.paint = (_ctx, x, y) => {
			if (!tool.mask_canvas) {
				return; // (no stroke of its own, as the eraser's)
			}
			mask.mark([{ x, y }], tool.mask_reach());
			tool.paint_mask(tool.mask_canvas.ctx, x, y);
		};
		tool.cancel = () => {
			if (tool.mask_canvas) {
				tool.mask_canvas = null;
				mask.end();
			}
		};
		tool.render_from_mask = (ctx, previewing) => { // could be private
			mask.erase_drawn(ctx);
			if (previewing) {
				draw_mask_result(ctx, tool.mask_canvas, stroke_color);
			} else {
				draw_mask_filled(ctx, tool.mask_canvas, stroke_color, undefined, mask.committed_part());
			}
		};
		tool.drawPreviewUnderGrid = (ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) => {
			if (!pointer_active && !pointer_over_canvas) { return; }

			ctx.scale(scale, scale);
			ctx.translate(translate_x, translate_y);

			if (tool.mask_canvas) {
				tool.render_from_mask(ctx, true);
			}
		};
	}
	if (tool.get_brush) {
		const mask = new StrokeMask();
		// binary mask of the drawn area, either opaque white or transparent
		tool.mask_canvas = null;

		tool.pointerdown = (_ctx, _x, _y) => {
			tool.mask_canvas = mask.begin();
		};
		tool.pointerup = () => {
			if (!tool.mask_canvas) {
				return;
			}
			const changed = mask.committed_part();
			undoable({
				name: tool.name,
				icon: get_icon_for_tool(tool),
			}, () => {
				tool.render_from_mask(main_ctx);

				tool.mask_canvas = null;
				mask.end();
			}, () => changed);
		};

		tool.paint = () => {
			if (!tool.mask_canvas) {
				return; // (no stroke of its own, as the eraser's)
			}
			const brush = tool.get_brush();
			const ctx = tool.mask_canvas.ctx;
			// WHY not upstream's way (D-037): upstream drew the brush's
			// outline at every point of the line, one 1x1 fillRect per
			// outline pixel, and stamped the ends: a 248 px brush has ~780
			// outline pixels, so a 15 px mouse move made ~12000 rects
			// (~20 ms, Intel UHD 620). Stamping the whole brush at every
			// point gave the same pixels in ~2 ms, but ~12 ms for a fast
			// 100 px move (Q49); now one rect per row of the result. The
			// mask is opaque or clear, so overlaps change nothing.
			mask.mark([pointer_previous, pointer], brush.size);
			if (brush.size > 1) {
				stamp_brush_line(ctx, pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, brush.shape, brush.size);
			} else {
				bresenham_line(pointer_previous.x, pointer_previous.y, pointer.x, pointer.y, (x, y) => {
					stamp_brush_canvas(ctx, x, y, brush.shape, brush.size);
				});
			}
		};

		tool.cancel = () => {
			if (tool.mask_canvas) {
				tool.mask_canvas = null;
				mask.end();
			}
		};
		tool.render_from_mask = (ctx, previewing) => { // could be private
			mask.erase_drawn(ctx);
			if (previewing) {
				// dynamic cursor preview:
				// stamp just onto the temporary canvas so it's temporary
				const stamp_cursor = tool.dynamic_preview_cursor ? (fill_ctx) => {
					const brush = tool.get_brush();
					stamp_brush_canvas(fill_ctx, pointer.x, pointer.y, brush.shape, brush.size);
				} : undefined;
				draw_mask_result(ctx, tool.mask_canvas, stroke_color, stamp_cursor);
			} else {
				draw_mask_filled(ctx, tool.mask_canvas, stroke_color, undefined, mask.committed_part());
			}
		};
		tool.drawPreviewUnderGrid = (ctx, _x, _y, _grid_visible, scale, translate_x, translate_y) => {
			if (!pointer_active && !pointer_over_canvas) { return; }

			ctx.scale(scale, scale);
			ctx.translate(translate_x, translate_y);

			// (No mask before a stroke: the preview is the brush cursor alone.)
			tool.render_from_mask(ctx, true);
		};
	}
});


export {
	set_magnifier_zoom,
	TOOL_AIRBRUSH, TOOL_BRUSH, TOOL_CURVE, TOOL_ELLIPSE, TOOL_ERASER,
	TOOL_FILL, TOOL_FREE_FORM_SELECT, TOOL_LINE, TOOL_MAGNIFIER,
	TOOL_PENCIL, TOOL_PICK_COLOR, TOOL_POLYGON, TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, TOOL_SELECT, TOOL_TEXT,
	tools
};
// Temporary globals until all dependent code is converted to ES Modules
window.TOOL_PENCIL = TOOL_PENCIL; // used by app-state.js
