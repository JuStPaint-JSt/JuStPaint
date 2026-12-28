// @ts-check
/* global $canvas_area, $status_position, $status_size, main_canvas, main_ctx, selected_colors, tool_transparent_mode, transparency */
import { Handles } from "./Handles.js";
import { OnCanvasObject } from "./OnCanvasObject.js";
import { get_color_slots, get_empty_color } from "./color-slots.js";
import { get_tool_by_id, make_or_update_undoable, undoable, update_helper_layer } from "./functions.js";
import { $G, free_canvas, get_rgba_from_color, make_canvas, make_css_cursor, to_canvas_coords } from "./helpers.js";
import { draw_polygon, replace_colors_with_swatch } from "./image-manipulation.js";
import { touch_layer } from "./layers.js";
import { box_of, note_change } from "./picture-snapshots.js";
import { get_ui_family } from "./theme.js";
import { TOOL_SELECT } from "./tools.js";

/**
 * The color a transparent selection leaves out: the background color; in the Just UI the one of the
 * two that is not selected, as in Windows 11 Paint (Q106).
 */
const get_see_through_color = () => selected_colors[get_color_slots().other];

/**
 * The Just UI lets a selection be turned, and shows its new size while a handle is dragged (D-081).
 * `resized`: the rect it has now; null: the handle was released.
 * @type {{ created: (selection: OnCanvasSelection) => void, replaced: (selection: OnCanvasSelection) => void,
 *   resized: (selection: OnCanvasSelection, rect: { x: number, y: number, width: number, height: number } | null) => void } | null}
 */
let selection_hooks = null;
/** @param {typeof selection_hooks} hooks */
function set_selection_hooks(hooks) {
	selection_hooks = hooks;
}

/** Whole pixels where the selection has any, also half covered ones. @param {PixelCanvas} canvas */
function shape_of(canvas) {
	const shape = make_canvas(canvas);
	const image_data = shape.ctx.getImageData(0, 0, shape.width, shape.height);
	const { data } = image_data;
	for (let i = 3; i < data.length; i += 4) {
		data[i] = data[i] > 0 ? 255 : 0;
	}
	shape.ctx.putImageData(image_data, 0, 0);
	return shape;
}

class OnCanvasSelection extends OnCanvasObject {
	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} width
	 * @param {number} height
	 * @param {HTMLImageElement | HTMLCanvasElement | ImageBitmap | ImageData=} image_source
	 */
	constructor(x, y, width, height, image_source) {
		super(x, y, width, height, true);
		/** A free-form selection's outline (see set_outline). @type {SelectionOutline | null} */
		this.outline = null;
		/** See get_image(). @type {PixelCanvas | null} */
		this.image = null;
		/** Where it was selected, until it is moved or changed; see lift(). @type {{ x: number, y: number } | null} */
		this.place = null;
		/** Where the picture still has there what a transparent selection leaves out (opaque pixels). @type {PixelCanvas | null} */
		this.left_out = null;

		this.$el.addClass("selection");
		let last_tool_transparent_mode = tool_transparent_mode;
		let last_see_through_color = get_see_through_color();
		this._on_option_changed = () => {
			if (!this.source_canvas) {
				return;
			}
			// (The color matters only while the option is on.)
			if (last_tool_transparent_mode !== tool_transparent_mode ||
				(tool_transparent_mode && last_see_through_color !== get_see_through_color())) {
				last_tool_transparent_mode = tool_transparent_mode;
				last_see_through_color = get_see_through_color();
				this.leave_out(this.update_tool_transparent_mode());
			}
		};
		$G.on("option-changed", this._on_option_changed);

		this.instantiate(image_source);
	}
	position() {
		super.position(true);
		update_helper_layer(); // @TODO: under-grid specific helper layer?
	}
	/**
	 * @param {HTMLImageElement | HTMLCanvasElement | ImageBitmap | ImageData=} image_source
	 */
	instantiate(image_source) {
		this.$el.css({
			cursor: make_css_cursor("move", [8, 8], "move"),
			touchAction: "none",
		});
		this.position();

		if (image_source) {
			// (this applies when pasting a selection)
			// NOTE: need to create a Canvas because something about imgs makes dragging not work with magnification
			// (width vs naturalWidth?)
			// and at least apply_image_transformation needs it to be a canvas now (and the property name says canvas anyways)
			this.source_canvas = make_canvas(image_source);
			// @TODO: is this width/height code needed? probably not! wouldn't it clear the canvas anyways?
			// but maybe we should assert in some way that the widths are the same, or resize the selection?
			if (this.source_canvas.width !== this.width) {
				this.source_canvas.width = this.width;
			}
			if (this.source_canvas.height !== this.height) {
				this.source_canvas.height = this.height;
			}
			this.canvas = make_canvas(this.width, this.height);
			free_canvas(this.update_tool_transparent_mode());
		} else {
			this.source_canvas = make_canvas(this.width, this.height);
			this.source_canvas.ctx.drawImage(main_canvas, this.x, this.y, this.width, this.height, 0, 0, this.width, this.height);
			this.canvas = make_canvas(this.width, this.height); // (filled below)
			// (A plain rectangle of the picture: no shape to look at.)
			main_ctx.clearRect(this.x, this.y, this.width, this.height);
			this.fill_hole();
		}
		this.$el.append(this.canvas);
		this.handles = new Handles({
			$handles_container: this.$el,
			outset: 2,
			get_rect: () => ({ x: this.x, y: this.y, width: this.width, height: this.height }),
			on_drag: (rect) => { selection_hooks?.resized(this, rect); },
			set_rect: ({ x, y, width, height }) => {
				if (selection_hooks) {
					return; // (it has that size already)
				}
				undoable({
					name: "Resize Selection",
					icon: get_tool_by_id(TOOL_SELECT).help_icon,
					soft: true,
				}, () => {
					this.x = x;
					this.y = y;
					this.width = width;
					this.height = height;
					this.position();
					this.resize();
				}, () => null);
			},
		});
		let mox, moy;
		const pointermove = (e) => {
			if (!this.$el[0].isConnected) {
				return; // (Delete, Escape or Ctrl+Z with the button still down)
			}
			make_or_update_undoable({
				// XXX: Localization hazard: logic based on English action names
				match: (history_node) =>
					(e.shiftKey && /^(Smear|Stamp|Move) Selection$/.test(history_node.name)) ||
					(!e.shiftKey && /^Move Selection$/.test(history_node.name)),
				name: e.shiftKey ? "Smear Selection" : "Move Selection",
				update_name: true,
				icon: get_tool_by_id(TOOL_SELECT).help_icon,
				soft: true,
			}, () => {
				this.lift();
				const m = to_canvas_coords(e);
				this.x = Math.max(Math.min(m.x - mox, main_canvas.width), -this.width);
				this.y = Math.max(Math.min(m.y - moy, main_canvas.height), -this.height);
				this.position();
				if (e.shiftKey) {
					// Smear selection
					this.draw();
				}
			}, () => (e.shiftKey ? box_of(this) : null));
		};
		this.canvas_pointerdown = (e) => {
			e.preventDefault();
			const rect = this.canvas.getBoundingClientRect();
			const cx = e.clientX - rect.left;
			const cy = e.clientY - rect.top;
			mox = ~~(cx / rect.width * this.canvas.width);
			moy = ~~(cy / rect.height * this.canvas.height);
			$G.on("pointermove", pointermove);
			this.dragging = true;
			update_helper_layer(); // for thumbnail, which draws textbox outline if it's not being dragged
			$G.one("pointerup", () => {
				$G.off("pointermove", pointermove);
				this.dragging = false;
				update_helper_layer(); // for thumbnail, which draws selection outline if it's not being dragged
			});
			if (e.shiftKey || e.ctrlKey) { // @TODO: how should this work for macOS? where ctrl+click = secondary click?
				// Stamp selection (with Shift also the start of a smear)
				undoable({
					name: "Stamp Selection",
					icon: get_tool_by_id(TOOL_SELECT).help_icon,
					soft: true,
				}, () => {
					this.draw();
				}, () => box_of(this));
			}
		};
		$(this.canvas).on("pointerdown", this.canvas_pointerdown);
		$canvas_area.trigger("resize"); // could use "update" event instead if this is just to hide the main canvas handles
		if (!selection_hooks) { // (the Just UI shows them as long as there is a selection, as Windows 11 Paint)
			$status_position.add($status_size).text("");
		}
		selection_hooks?.created(this);
	}
	/** Takes the selection's shape out of the picture. */
	cut_out_background() {
		// WHY a mask, not the picture's pixels read and written back: those would bring Brave's
		// noise into the picture (D-063), and after anything was drawn on a big picture even a
		// small read of it takes as long as all of it.
		main_ctx.save();
		main_ctx.globalCompositeOperation = "destination-out";
		if (this.outline) {
			// (A free-form one, not changed yet: nothing has to be read at all.)
			main_ctx.fillStyle = "black";
			draw_polygon(main_ctx, this.outline.points.map(({ x, y }) => ({ x: x + this.x, y: y + this.y })), false, true);
		} else {
			const shape = shape_of(this.source_canvas);
			main_ctx.drawImage(shape, this.x, this.y);
			free_canvas(shape);
		}
		main_ctx.restore();
		this.fill_hole();
	}
	/** What stays in the picture where the selection was. */
	fill_hole() {
		// NOTE: in case you want to use the tool_transparent_mode
		// in a document with transparency (for an operation in an area where there's a local background color)
		// (and since currently switching to the opaque document mode makes the image opaque)
		// (and it would be complicated to make it update the canvas when switching tool options (as opposed to just the selection))
		// I'm having it use the tool_transparent_mode option here, so you could at least choose beforehand
		// (and this might actually give you more options, although it could be confusingly inconsistent)
		// @FIXME: yeah, this is confusing; if you have both transparency modes on and you try to clear an area to transparency, it doesn't work
		// and there's no indication that you should try the other selection transparency mode,
		// and even if you do, if you do it after creating a selection, it still won't work,
		// because you will have already *not cut out* the selection from the canvas
		// The Just UI: a transparent picture is transparent there, whatever the option says (D-065).
		if (!transparency || (tool_transparent_mode && get_ui_family() !== "just")) {
			// (In the selection's shape; the color can be a pattern.)
			const colored = make_canvas(this.source_canvas);
			replace_colors_with_swatch(colored.ctx, get_empty_color(), this.x, this.y);
			main_ctx.drawImage(colored, this.x, this.y);
			free_canvas(colored);
		}
		const see_through = this.update_tool_transparent_mode();
		if (get_ui_family() === "just") {
			this.place = { x: this.x, y: this.y };
		}
		this.leave_out(see_through);
		$G.triggerHandler("session-update"); // autosave
	}
	/**
	 * The Just UI, as Windows 11 Paint (D-084): what a transparent selection leaves out stays on the
	 * picture as long as nothing happens to the selection: put down again, it has changed nothing.
	 * @param {PixelCanvas | null} see_through from update_tool_transparent_mode()
	 */
	leave_out(see_through) {
		const { place } = this;
		if (!place) {
			free_canvas(see_through);
			return;
		}
		this.lift();
		this.place = place;
		this.left_out = see_through;
		if (see_through) {
			const pixels = make_canvas(this.source_canvas);
			pixels.ctx.globalCompositeOperation = "destination-in";
			pixels.ctx.drawImage(see_through, 0, 0);
			main_ctx.drawImage(pixels, place.x, place.y);
			const box = box_of({ ...place, width: pixels.width, height: pixels.height });
			free_canvas(pixels);
			note_change(box);
			touch_layer(box);
		}
	}
	/** Before it is moved, changed or deleted: from now on its place is empty, also of what was left out. */
	lift() {
		const { left_out, place } = this;
		this.left_out = null;
		this.place = null;
		if (!left_out) {
			return;
		}
		main_ctx.globalCompositeOperation = "destination-out";
		main_ctx.drawImage(left_out, place.x, place.y);
		main_ctx.globalCompositeOperation = "source-over";
		if (!transparency) {
			replace_colors_with_swatch(left_out.ctx, get_empty_color(), place.x, place.y);
			main_ctx.drawImage(left_out, place.x, place.y);
		}
		const box = box_of({ ...place, width: left_out.width, height: left_out.height });
		free_canvas(left_out);
		note_change(box);
		touch_layer(box);
	}
	/** Shows the selection's pixels. @returns {PixelCanvas | null} opaque where a transparent selection leaves them out */
	update_tool_transparent_mode() {
		let see_through = null;
		const { ctx } = this.canvas;
		ctx.clearRect(0, 0, this.width, this.height);
		ctx.drawImage(this.source_canvas, 0, 0);
		if (tool_transparent_mode) {
			// Takes out the pixels of that color.
			// @FIXME: work with transparent selected background color
			// (support treating partially transparent background colors as transparency)
			// NOTE: In b&w mode, mspaint treats the transparency color as white,
			// regardless of the pattern selected, even if the selected background color is pure black.
			// We allow any kind of image data while in our "b&w mode".
			// Our b&w mode is essentially 'patterns in the palette'.
			const [r, g, b, a] = get_rgba_from_color(get_see_through_color());
			const match_threshold = 1; // 1 is just enough for a workaround for Brave browser's farbling: https://github.com/1j01/jspaint/issues/184
			const image_data = this.source_canvas.ctx.getImageData(0, 0, this.width, this.height);
			const { data } = image_data;
			for (let i = 0; i < data.length; i += 4) {
				const is_background =
					Math.abs(data[i + 0] - r) <= match_threshold &&
					Math.abs(data[i + 1] - g) <= match_threshold &&
					Math.abs(data[i + 2] - b) <= match_threshold &&
					Math.abs(data[i + 3] - a) <= match_threshold;
				data[i + 3] = is_background ? 255 : 0;
			}
			see_through = make_canvas(this.width, this.height);
			see_through.ctx.putImageData(image_data, 0, 0);
			ctx.globalCompositeOperation = "destination-out";
			ctx.drawImage(see_through, 0, 0);
			ctx.globalCompositeOperation = "source-over";
		}
		this.image = null;

		update_helper_layer();
		return see_through;
	}
	/**
	 * A copy of the selection's pixels for the undo history (D-047): the same
	 * one until they change, so moving a selection copies nothing. (Every
	 * change of them ends in update_tool_transparent_mode().)
	 */
	get_image() {
		this.image ??= make_canvas(this.source_canvas);
		return this.image;
	}
	// @TODO: should Image > Invert apply to this.source_canvas or to this.canvas (replacing this.source_canvas with the result)?
	/**
	 * @param {PixelCanvas} new_source_canvas
	 */
	replace_source_canvas(new_source_canvas) {
		selection_hooks?.replaced(this);
		this.source_canvas = new_source_canvas;
		const new_canvas = make_canvas(new_source_canvas.width, new_source_canvas.height); // (filled below)
		$(this.canvas).replaceWith(new_canvas);
		this.canvas = new_canvas;
		const center_x = this.x + this.width / 2;
		const center_y = this.y + this.height / 2;
		const new_width = new_canvas.width;
		const new_height = new_canvas.height;
		// NOTE: flooring the coordinates to integers avoids blurring
		// but it introduces "inching", where the selection can move along by pixels if you rotate it repeatedly
		// could introduce an "error offset" just to avoid this but that seems overkill
		// and then that would be weird hidden behavior, probably not worth it
		// Math.round() might make it do it on fewer occasions(?),
		// but then it goes down *and* to the right, 2 directions vs One Direction
		// and Math.ceil() is the worst of both worlds
		this.x = ~~(center_x - new_width / 2);
		this.y = ~~(center_y - new_height / 2);
		this.width = new_width;
		this.height = new_height;
		this.position();
		$(this.canvas).on("pointerdown", this.canvas_pointerdown);
		this.$el.triggerHandler("resize"); //?
		free_canvas(this.update_tool_transparent_mode());
	}
	/** One step of the history for all moves in a row. @param {number} delta_x @param {number} delta_y */
	nudge(delta_x, delta_y) {
		make_or_update_undoable({
			match: ({ name }) => name === "Move Selection",
			name: "Move Selection",
			update_name: true,
			icon: get_tool_by_id(TOOL_SELECT).help_icon,
			soft: true,
		}, () => {
			this.lift();
			this.x += delta_x;
			this.y += delta_y;
			this.position();
		}, () => null);
	}
	resize() {
		const new_source_canvas = make_canvas(this.width, this.height);
		new_source_canvas.ctx.drawImage(this.source_canvas, 0, 0, this.width, this.height);
		this.replace_source_canvas(new_source_canvas);
	}
	scale(factor) {
		const new_width = Math.max(1, this.width * factor);
		const new_height = Math.max(1, this.height * factor);
		const new_source_canvas = make_canvas(new_width, new_height);
		new_source_canvas.ctx.drawImage(this.source_canvas, 0, 0, new_source_canvas.width, new_source_canvas.height);
		undoable({
			name: "Resize Selection",
			icon: get_tool_by_id(TOOL_SELECT).help_icon,
			soft: true,
		}, () => {
			this.lift();
			this.replace_source_canvas(new_source_canvas);
		}, () => null);
	}
	/**
	 * Shows a free-form selection's outline: the path it was drawn along, as
	 * a dashed line inside the dashed box (Windows 11 Paint; D-037 amendment
	 * after Q53: the box alone left the shape barely visible). Shown by the
	 * Just theme only (MS Paint 98 shows the box alone). An SVG in the
	 * selection's element: it moves and scales with it, and its line stays
	 * one screen pixel wide at any zoom (non-scaling-stroke).
	 * @param {SelectionOutline | null | undefined} outline
	 */
	set_outline(outline) {
		this.outline = outline ?? null;
		this.$el.find(".selection-outline").remove();
		if (!outline || outline.points.length < 2) {
			return;
		}
		const svg_ns = "http://www.w3.org/2000/svg";
		const svg = document.createElementNS(svg_ns, "svg");
		svg.setAttribute("class", "selection-outline");
		svg.setAttribute("viewBox", `0 0 ${outline.width} ${outline.height}`);
		svg.setAttribute("preserveAspectRatio", "none");
		const points = outline.points.map(({ x, y }) => `${x},${y}`).join(" ");
		for (const part of ["light", "dark"]) {
			const polygon = document.createElementNS(svg_ns, "polygon");
			polygon.setAttribute("class", `selection-outline-${part}`);
			polygon.setAttribute("points", points);
			svg.append(polygon);
		}
		this.$el.append(svg);
	}
	draw() {
		try {
			main_ctx.drawImage(this.canvas, this.x, this.y);
		} catch (_error) {
			// ignore
		}
	}
	destroy() {
		super.destroy();
		this.handles.destroy();
		selection_hooks?.replaced(this);
		$status_position.add($status_size).text("");
		$G.off("option-changed", this._on_option_changed);
		update_helper_layer(); // @TODO: under-grid specific helper layer?
	}
}

export { shape_of, OnCanvasSelection, set_selection_hooks };

