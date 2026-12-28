// @ts-check
/* global $canvas_area, current_history_node, magnification, main_canvas, pointer, pointer_active, pointer_over_canvas, pointer_previous, selected_tools, selection, stroke_size, textbox */
// How the Just UI shows the picture where one picture pixel is not a whole
// number of device pixels (D-037): below 100 % smoothly scaled, without
// dropping thin lines, and at every such zoom with what is being drawn (a
// stroke, a shape being dragged, the brush cursor), the selection and the
// text box scaled the same way as what is already drawn, as in Windows 11
// Paint. WHY one way for all of it: upstream draws those on its helper
// layer, on another pixel grid and never smoothed, so they jumped when
// they became part of the picture (owner's bug, 2026-12-21). At whole
// numbers the two match pixel for pixel, and upstream's display stays.
// The scaled copy (the preview) is drawn over the canvas, which stays
// underneath for the pointer events. Display only: the picture's pixels
// never change. The Win98 family keeps upstream's display.
// It is also what shows an open shape with a style that is only tried on, at
// every zoom: the picture under it has the shape as it is.
//
// WHY redrawn in parts: drawing the visible picture with a stroke in progress
// at 1:1 and downscaling it takes about 20 ms a frame for a 3072x2048
// picture on an Intel UHD 620; redrawing only what changed (the new part of
// the stroke, the cursor) takes about 0.3 ms.
import { draw_tool_previews, set_canvas_view, update_helper_layer } from "../functions.js";
import { draw_layers, get_layers, make_room, touch_layer, whole_canvas } from "../layers.js";
import { box_around, box_of, union } from "../picture-snapshots.js";
import { $G } from "../helpers.js";
import { get_trial } from "./just-open-shape.js";
import { SHAPE_TOOLS } from "./just-toolbar.js";

/**
 * Below this, plain smooth scaling ("low": bilinear, like the browser's CSS
 * scaling) drops thin lines too (Brave test: gone at 25 %); "high"
 * (averaged levels, mipmaps) keeps them (still there at 10 %).
 */
const HIGH_QUALITY_BELOW = 0.5;
/**
 * Room drawn around the visible part (CSS px), so that scrolling does not
 * show an empty strip for the frame before the preview catches up.
 */
const MARGIN = 64;

/*
 * The tools whose previews the preview shows itself (the helper layer then
 * leaves them out), and how to tell what changed between two frames: the mask
 * tools paint around the pointer's path, and the brush and eraser show their
 * footprint at the pointer (`mask_reach()`: how far, in picture px); shapes
 * lie within `tool.shape_points` (being drawn: `points`), with `stroke_size` around.
 */

/** @typedef {import("../picture-snapshots.js").PictureBox} Box */

const preview = document.createElement("canvas");
preview.className = "just-canvas-preview";
const preview_ctx = /** @type {CanvasRenderingContext2D} */ (preview.getContext("2d"));
/** The tool previews of the part being redrawn, at 1:1. */
const scratch = document.createElement("canvas");
const scratch_ctx = /** @type {CanvasRenderingContext2D} */ (scratch.getContext("2d"));
/** The same at half the size: averaged like the picture's half. */
const scratch_half = document.createElement("canvas");
const scratch_half_ctx = /** @type {CanvasRenderingContext2D} */ (scratch_half.getContext("2d"));

/**
 * The picture at half its size, for the zooms with averaged levels (D-055).
 * WHY our own first level: from the canvas itself the browser makes all of
 * them, a copy bigger than the picture. Over about 10 million pixels that
 * does not fit its graphics cache (96 MB with the canvas) and was made anew in
 * every frame of a zoom, 60 to 180 ms each. From here on it is a quarter of
 * that, and only what changed is averaged again.
 */
const half = document.createElement("canvas");
const half_ctx = /** @type {CanvasRenderingContext2D} */ (half.getContext("2d"));
/** Whether it holds the picture, but for what changed since. */
let half_valid = false;
/** What changed since: averaged again only when the half is drawn. */
let half_changed = /** @type {Box | null} */ (null);

/** Whether the Just UI is shown. */
let active = false;
/** Whether the preview is in use (below 100 %). */
let shown = false;
/** Device pixels per picture pixel the preview was drawn at. */
let drawn_dots = 0;
/** Whether it was drawn smoothly scaled, not in sharp pixels. */
let smooth = true;
/** Whether the next frame redraws the whole preview (the picture changed). */
let redraw_all = true;
/** The selected tools the preview was drawn for. */
let drawn_tools = "";
/**
 * The part of the picture the preview holds, in picture pixels.
 * WHY only the visible part: a big picture rarely fits the view, and the
 * drawing time grows with the pixels drawn.
 */
const crop = { x: 0, y: 0, width: 0, height: 0 };
/** Where tools painted since the last frame. */
let painted = /** @type {Box | null} */ (null);
/** Where the stroke in progress has painted so far. */
let stroke = /** @type {Box | null} */ (null);
/** The picture as the history had it at the last change. */
let shown_picture = /** @type {import("../picture-snapshots.js").PictureSnapshot | null} */ (null);
/** Where the cursor and shape previews were in the last frame. */
let last_extent = /** @type {Box | null} */ (null);
/** The open shape with the style under the pointer, in place of the one on the picture. */
let trial = /** @type {ReturnType<typeof get_trial>} */ (null);
/** Whether the selection or the text box may have changed since the last frame. */
let objects_dirty = false;
/** Where they were in the last frame that drew them. */
let last_objects = /** @type {Box | null} */ (null);

/** @param {Tool} tool */
const shows_preview = (tool) => shown && Boolean(tool.mask_reach || SHAPE_TOOLS.includes(tool.id));

/** The selection and the text box, if any. */
const objects = () => [selection, textbox].filter((object) => object?.canvas);
/** @returns {Box | null} */
const objects_box = () => objects().reduce((box, object) => union(box, box_of(object.get_area())), /** @type {Box | null} */ (null));

/**
 * Where the cursor and shape previews of the selected tools are now.
 * @returns {Box | null}
 */
function preview_extent() {
	let extent = trial?.box ?? null;
	for (const tool of selected_tools) {
		if (tool.mask_reach && pointer && (pointer_active || (pointer_over_canvas && tool.shows_at_pointer))) {
			extent = union(extent, box_around([pointer], tool.mask_reach()));
		}
		const points = SHAPE_TOOLS.includes(tool.id) && (tool.shape_points.length ? tool.shape_points : tool.points);
		if (points?.length) {
			extent = union(extent, box_around(points, Math.max(2, stroke_size) * 2)); // (as end_shape: corners reach out)
		}
	}
	return extent;
}

/**
 * Where the canvas area and the picture in it are (CSS px). WHY read once per
 * refresh, before any change: reading it later makes the browser lay out the
 * page again.
 */
const layout = { scroll_x: 0, scroll_y: 0, width: 0, height: 0, left: 0, top: 0 };
function read_layout() {
	const area = $canvas_area[0];
	layout.scroll_x = area.scrollLeft;
	layout.scroll_y = area.scrollTop;
	layout.width = area.clientWidth;
	layout.height = area.clientHeight;
	layout.left = main_canvas.offsetLeft;
	layout.top = main_canvas.offsetTop;
}

/**
 * The visible part of the picture, in picture pixels, snapped outwards to
 * device pixels.
 * @param {number} margin CSS px
 */
function visible_part(margin) {
	const dots = magnification * window.devicePixelRatio;
	/**
	 * @param {number} scroll
	 * @param {number} view
	 * @param {number} offset
	 * @param {number} size picture pixels
	 */
	const range = (scroll, view, offset, size) => {
		const from = Math.max(0, Math.floor((scroll - margin - offset) * window.devicePixelRatio) / dots);
		const to = Math.min(size, Math.ceil((scroll + view + margin - offset) * window.devicePixelRatio) / dots);
		return [from, Math.max(0, to - from)];
	};
	const [x, width] = range(layout.scroll_x, layout.width, layout.left, main_canvas.width);
	const [y, height] = range(layout.scroll_y, layout.height, layout.top, main_canvas.height);
	return { x, y, width, height };
}

/**
 * Repeats the last column and row of a picture up to the end of its half.
 * WHY: its edge would be averaged with nothing (an odd size), and let the
 * checkerboard through.
 * @param {CanvasRenderingContext2D} ctx the half's
 * @param {HTMLCanvasElement} full
 * @param {number} columns where the picture ends in `full`
 * @param {number} rows
 */
function repeat_edge(ctx, full, columns, rows) {
	const { width, height } = ctx.canvas;
	const x = Math.floor(columns / 2);
	const y = Math.floor(rows / 2);
	/**
	 * @param {number} from_x
	 * @param {number} from_y
	 * @param {number} w
	 * @param {number} h
	 * @param {number} to_x
	 * @param {number} to_y
	 * @param {number} to_w
	 * @param {number} to_h
	 */
	const fill = (from_x, from_y, w, h, to_x, to_y, to_w, to_h) => {
		if (to_w > 0 && to_h > 0) {
			ctx.clearRect(to_x, to_y, to_w, to_h);
			ctx.drawImage(full, from_x, from_y, w, h, to_x, to_y, to_w, to_h);
		}
	};
	fill(columns - 1, 0, 1, y * 2, x, 0, width - x, y);
	fill(0, rows - 1, x * 2, 1, 0, y, x, height - y);
	fill(columns - 1, rows - 1, 1, 1, x, y, width - x, height - y);
}

/** Averages what changed of the picture into its half (at first all of it). */
function update_half() {
	const picture = whole_canvas();
	const { width, height } = picture;
	// WHY rounded up: the browser stretches the levels of an odd size a little,
	// and a part drawn on its own would not quite match (4 more levels: 10 %).
	const half_width = Math.ceil(width / 32) * 16;
	const half_height = Math.ceil(height / 32) * 16;
	if (half.width !== half_width || half.height !== half_height) {
		half.width = half_width;
		half.height = half_height;
		half_valid = false;
	}
	const box = half_valid ? half_changed : { x1: 0, y1: 0, x2: width, y2: height };
	half_valid = true;
	half_changed = null;
	if (!box) {
		return;
	}
	// Whole blocks of 2 x 2 picture pixels.
	const x1 = Math.max(0, Math.floor(box.x1 / 2)) * 2;
	const y1 = Math.max(0, Math.floor(box.y1 / 2)) * 2;
	const x2 = Math.min(Math.floor(width / 2), Math.ceil(box.x2 / 2)) * 2;
	const y2 = Math.min(Math.floor(height / 2), Math.ceil(box.y2 / 2)) * 2;
	if (x2 > x1 && y2 > y1) {
		// (Smoothed at exactly 1/2: the average of each block.)
		half_ctx.clearRect(x1 / 2, y1 / 2, (x2 - x1) / 2, (y2 - y1) / 2);
		half_ctx.drawImage(picture, x1, y1, x2 - x1, y2 - y1, x1 / 2, y1 / 2, (x2 - x1) / 2, (y2 - y1) / 2);
	}
	if (box.x2 >= width - 1 || box.y2 >= height - 1) {
		repeat_edge(half_ctx, picture, width, height);
	}
}

/** Gives its memory back. */
function drop_half() {
	half.width = 0;
	half.height = 0;
	scratch_half.width = 0;
	scratch_half.height = 0;
	half_valid = false;
	half_changed = null;
}

function covers_view() {
	const view = visible_part(0);
	return view.x >= crop.x && view.y >= crop.y &&
		view.x + view.width <= crop.x + crop.width &&
		view.y + view.height <= crop.y + crop.height;
}

/**
 * Redraws the preview pixels that show part of the picture.
 * @param {Box | null} box picture px
 * @param {boolean} with_previews whether to draw the tool previews too
 * @param {boolean} [changed] whether the picture may have changed there
 */
function draw_part(box, with_previews, changed = true) {
	if (!box) {
		return;
	}
	const dots = drawn_dots;
	const high = dots < HIGH_QUALITY_BELOW;
	if (changed) {
		half_changed = union(half_changed, box);
	}
	const composed = with_previews ? objects() : [];
	// How far (picture px) the scaling filter reaches: an averaged level
	// holds blocks of 2^level picture pixels, and "high" filtering mixes in
	// the next level and the neighbors; "low" (bilinear, from 50 %) reaches
	// at most 2 px.
	const step = high ? 2 ** (Math.ceil(Math.log2(1 / dots)) + 2) : 4;
	// The preview pixels whose filter reaches into the box.
	const dx1 = Math.max(0, Math.floor((box.x1 - step - crop.x) * dots));
	const dy1 = Math.max(0, Math.floor((box.y1 - step - crop.y) * dots));
	const dx2 = Math.min(preview.width, Math.ceil((box.x2 + step - crop.x) * dots));
	const dy2 = Math.min(preview.height, Math.ceil((box.y2 + step - crop.y) * dots));
	if (dx2 <= dx1 || dy2 <= dy1) {
		return;
	}
	// The picture those pixels sample, with the filter's reach around.
	// WHY on a grid of the filter's block size: a part's levels then average
	// the same pixels as the whole picture's, so parts drawn at different
	// times meet without seams.
	const sx1 = (Math.floor((crop.x + dx1 / dots) / step) - 1) * step;
	const sy1 = (Math.floor((crop.y + dy1 / dots) / step) - 1) * step;
	const sx2 = (Math.ceil((crop.x + dx2 / dots) / step) + 1) * step;
	const sy2 = (Math.ceil((crop.y + dy2 / dots) / step) + 1) * step;

	preview_ctx.save();
	preview_ctx.beginPath();
	preview_ctx.rect(dx1, dy1, dx2 - dx1, dy2 - dy1);
	preview_ctx.clip();
	preview_ctx.clearRect(dx1, dy1, dx2 - dx1, dy2 - dy1);
	preview_ctx.imageSmoothingEnabled = smooth;
	const px1 = Math.max(0, sx1);
	const py1 = Math.max(0, sy1);
	const px2 = Math.min(main_canvas.width, sx2);
	const py2 = Math.min(main_canvas.height, sy2);
	// (In sharp pixels the middle of a screen pixel can lie exactly between two picture pixels: a tiny bit
	// aside, or a part drawn alone takes the other one than the whole does.)
	const nudge = smooth ? 0 : 0.01;
	/**
	 * @param {HTMLCanvasElement} source
	 * @param {number} x the picture point at the source's origin
	 * @param {number} y
	 * @param {number} scale source pixels per picture pixel
	 */
	const draw_scaled = (source, x, y, scale) => {
		preview_ctx.drawImage(source, (px1 - x) * scale, (py1 - y) * scale, (px2 - px1) * scale, (py2 - py1) * scale,
			(px1 - crop.x) * dots + nudge, (py1 - crop.y) * dots + nudge, (px2 - px1) * dots, (py2 - py1) * dots);
	};
	/**
	 * @param {HTMLCanvasElement} full
	 * @param {HTMLCanvasElement} at_half the same at half the size
	 * @param {number} x
	 * @param {number} y
	 */
	const draw_levels = (full, at_half, x, y) => {
		if (!high) {
			preview_ctx.imageSmoothingQuality = "low";
			draw_scaled(full, x, y, 1);
			return;
		}
		// Between 35 and 50 % the browser would mix the picture itself in, half a
		// level sharper than the plain average: the same here. ("lighter" adds up
		// the two shares, also of transparent pixels.)
		const share = Math.min(1, Math.log2(1 / dots) - 0.5);
		if (share < 1) {
			preview_ctx.globalAlpha = 1 - share;
			preview_ctx.imageSmoothingQuality = "low";
			draw_scaled(full, x, y, 1);
			preview_ctx.globalCompositeOperation = "lighter";
			preview_ctx.globalAlpha = share;
		}
		preview_ctx.imageSmoothingQuality = "high";
		draw_scaled(at_half, x, y, 0.5);
	};
	// WHY what lies on the picture together with the picture under it: scaled
	// apart, their edges and the letters' would blend twice.
	// (With layers everything: what is drawn on one can lie under another.)
	const layered = Boolean(get_layers());
	const together = with_previews && (high || composed.length > 0 || layered || Boolean(trial));
	if (!together) {
		if (high) {
			update_half();
		}
		draw_levels(whole_canvas(), half, 0, 0);
	}
	if (with_previews) {
		const width = sx2 - sx1;
		const height = sy2 - sy1;
		make_room(scratch_ctx, width, height);
		if (layered) {
			scratch_ctx.translate(-sx1, -sy1);
			draw_layers(scratch_ctx, { x1: px1, y1: py1, x2: px2, y2: py2 }, (ctx) => {
				trial?.draw_on(ctx);
				for (const object of composed) {
					object.draw_on(ctx);
				}
				draw_tool_previews(ctx, 0, 0);
			});
			scratch_ctx.translate(sx1, sy1);
		} else if (together) {
			scratch_ctx.drawImage(main_canvas, -sx1, -sy1);
			scratch_ctx.translate(-sx1, -sy1);
			trial?.draw_on(scratch_ctx);
			for (const object of composed) {
				object.draw_on(scratch_ctx);
			}
			scratch_ctx.translate(sx1, sy1);
		}
		if (!layered) {
			draw_tool_previews(scratch_ctx, sx1, sy1);
		}
		if (high) {
			// (width and height are multiples of `step`.)
			make_room(scratch_half_ctx, width / 2, height / 2);
			scratch_half_ctx.drawImage(scratch, 0, 0, width, height, 0, 0, width / 2, height / 2);
			if (sx2 > px2 || sy2 > py2) {
				repeat_edge(scratch_half_ctx, scratch, px2 - sx1, py2 - sy1);
			}
		}
		draw_levels(scratch, scratch_half, sx1, sy1);
	}
	preview_ctx.restore();
}

/**
 * Redraws the whole preview, for the visible part of the picture.
 * @param {Box | null} extent where the cursor and shape previews are
 */
function draw_all(extent) {
	drawn_dots = magnification * window.devicePixelRatio;
	// Above 100 % as the theme shows the canvas itself (classic.css, "pixelated",
	// and update_disable_aa()). WHY not read from its computed style: during a
	// zoom step that still tells about the zoom before.
	const ratio = window.devicePixelRatio;
	smooth = drawn_dots < 1 || (drawn_dots < 3 && ratio !== 1 && ratio !== 2 && ratio < 3);
	Object.assign(crop, visible_part(MARGIN));
	const width = Math.max(1, Math.round(crop.width * drawn_dots));
	const height = Math.max(1, Math.round(crop.height * drawn_dots));
	if (preview.width !== width || preview.height !== height) {
		// (Resizing clears the canvas and resets the context.)
		preview.width = width;
		preview.height = height;
	}
	if (drawn_dots < HIGH_QUALITY_BELOW) {
		half_valid &&= !redraw_all;
		half_changed = union(half_changed, union(painted, objects_dirty ? union(last_objects, objects_box()) : null));
	} else {
		drop_half();
	}
	draw_part({ x1: crop.x, y1: crop.y, x2: crop.x + crop.width, y2: crop.y + crop.height }, false, false);
	last_objects = objects_box();
	draw_part(union(union(stroke, extent), last_objects), true, false);
	last_extent = extent;
	redraw_all = false;
	objects_dirty = false;
}

/** Puts the preview over its part of the canvas, at the current zoom. */
function place_preview() {
	preview.style.left = `${layout.left + crop.x * magnification}px`;
	preview.style.top = `${layout.top + crop.y * magnification}px`;
	// One canvas pixel per device pixel, as drawn (at the current zoom, or
	// stretched until the next frame redraws it).
	const scale = magnification / drawn_dots;
	preview.style.width = `${preview.width * scale}px`;
	preview.style.height = `${preview.height * scale}px`;
	// The checkerboard behind transparent pixels lines up with the canvas's
	// (and with the stroke previews', which draw it too: tools.js).
	preview.style.backgroundPosition = `${-crop.x * magnification}px ${-crop.y * magnification}px`;
}

/**
 * Picks the display for the current zoom, and keeps the preview over the
 * canvas.
 * @param {boolean} frame whether this is the frame after a change (the
 * helper layer's); otherwise (a zoom step, a window resize) the preview is
 * only placed, stretched to the new zoom if it still covers the view, and
 * the frame redraws it
 */
function refresh_canvas_view(frame) {
	const dots = magnification * window.devicePixelRatio;
	// WHY rounded: 80 % at a device pixel ratio of 1.25 is not exactly 1.
	trial = active ? get_trial() : null;
	const is_other = Boolean(get_layers() || trial); // (the canvas has only the active layer, and the shape as it is)
	const use_preview = active && (is_other || dots < 0.999 || Math.abs(dots - Math.round(dots)) > 0.001);
	// WHY the canvas hidden only below 100 %: above, fast scrolling can show a
	// strip the preview does not cover yet; there the canvas looks the same.
	$canvas_area[0].classList.toggle("just-view-preview", use_preview && (is_other || dots < 1));
	if (!use_preview) {
		if (shown) {
			// WHY removed, not just emptied: a canvas in the canvas area has
			// the transparency checkerboard as its background (classic.css),
			// so an empty one left behind showed as a checkered box (Q42).
			preview.remove();
			preview.width = 0;
			preview.height = 0;
			scratch.width = 0;
			scratch.height = 0;
			drop_half();
		}
		shown = false;
		painted = null;
		return;
	}
	read_layout();
	if (!shown) {
		shown = true;
		main_canvas.after(preview);
		redraw_all = true;
	}
	const extent = preview_extent();
	const tools = selected_tools.map((tool) => tool.id).join();
	if (tools !== drawn_tools) {
		drawn_tools = tools;
		redraw_all = true;
	}
	if (redraw_all || !covers_view() || (frame && dots !== drawn_dots)) {
		draw_all(extent);
	} else if (frame) {
		draw_part(union(painted, union(last_extent, extent)), true);
		if (objects_dirty) {
			const box = objects_box();
			draw_part(union(last_objects, box), true);
			last_objects = box;
			objects_dirty = false;
		}
	}
	if (frame) {
		painted = null;
		last_extent = extent;
	}
	place_preview();
}

/** @param {Tool} tool */
function on_tool_painted(tool) {
	if (tool.mask_reach && pointer && pointer_previous) {
		const box = box_around([pointer_previous, pointer], tool.mask_reach());
		painted = shown ? union(painted, box) : null;
		touch_layer(box);
		stroke = union(stroke, box);
	}
}

// WHY on history changes: undo, redo, the Image menu and finished strokes
// change the picture; a stroke ends with one (it is committed or canceled).
// An opened picture and a restored autosave fire only "view-reset".
// update_helper_layer() redraws in the next frame.
const on_history_change = () => {
	const { picture } = current_history_node;
	if (stroke && !redraw_all && !get_layers() && picture.base && picture.base === shown_picture) {
		// WHY not all of it after a stroke: below 50 % the browser makes averaged levels of the whole half for
		// that, anew for each stroke, and keeps the old ones: 150 MB on the graphics card after 25 strokes on
		// 3072x2048. A part goes through the small scratch canvases.
		const { image, x, y } = picture;
		painted = union(painted, union(stroke, { x1: x, y1: y, x2: x + image.width, y2: y + image.height }));
	} else {
		redraw_all = true;
	}
	shown_picture = picture;
	stroke = null;
	update_helper_layer();
};

/** @type {import("../functions.js").CanvasView} */
const canvas_view = {
	render: () => { refresh_canvas_view(true); },
	shows_preview,
	is_shown: () => shown,
	objects_changed: () => { objects_dirty = true; },
	painted: on_tool_painted,
};

/** @param {boolean} on whether the Just UI is shown */
function set_canvas_view_active(on) {
	active = on;
	set_canvas_view(on ? canvas_view : null);
	$G.off("session-update view-reset", on_history_change);
	if (on) {
		$G.on("session-update view-reset", on_history_change);
	}
	stroke = null;
	shown_picture = null; // (it would keep an old drawing in memory while the Win98 UI is on)
	redraw_all = true;
	refresh_canvas_view(false);
}

export { refresh_canvas_view, set_canvas_view_active };
