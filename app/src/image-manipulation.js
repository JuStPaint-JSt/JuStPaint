// @ts-check
// eslint-disable-next-line no-unused-vars
/* global saved:writable, brush_size:writable, pencil_size:writable, stroke_size:writable */
/* global $canvas_area, aliasing, localize, main_canvas, main_ctx, palette, selection, stroke_color, transparency */
// import { localize } from "./app-localization.js";
import { get_empty_color } from "./color-slots.js";
import { cancel, deselect, detect_monochrome, show_error_message, undoable, update_title } from "./functions.js";
import { $G, TAU, debounce, get_help_folder_icon, get_rgba_from_color, make_canvas, memoize_synchronous_function } from "./helpers.js";
import { get_ui_family } from "./theme.js";

const fill_threshold = 1; // 1 is just enough for a workaround for Brave browser's farbling: https://github.com/1j01/jspaint/issues/184

// The Fill tool's tolerance in the Just UI, 0-100 % (D-037). 0 keeps
// upstream's match (each channel within fill_threshold): the Win98 family
// never sets it. Above 0, Windows 11 Paint's match, measured in the VM
// (captures/reference/fill-*.png, gray and one-channel ramps): a pixel is
// filled when its RGBA distance from the start color is at most
// tolerance x 5.1, i.e. 100 % = 510, the distance from transparent black
// to opaque white. All 14 measured cut-offs fit it.
let fill_tolerance = 0;
/** @param {number} percent 0-100 */
function set_fill_tolerance(percent) {
	fill_tolerance = Math.max(0, Math.min(100, percent));
}
/**
 * Pixels are whole here, one number each: which channel is in which byte does not
 * matter, the four are treated alike.
 * @param {number} start
 * @param {number} tolerance 0-100 %
 * @returns {(pixel: number) => boolean} whether it is like the start pixel
 */
function make_fill_matcher(start, tolerance) {
	const a = start & 255;
	const b = start >> 8 & 255;
	const c = start >> 16 & 255;
	const d = start >>> 24;
	const max_squared = (tolerance * 5.1) ** 2;
	// WHY one function for both, on numbers with a sign (Int32Array): it runs for
	// every pixel, and only so it stays fast. With a function for each, or unsigned
	// numbers, the browser gave its fast code up after a few fills (5 times slower).
	return (pixel) => {
		if (pixel === start) {
			return true;
		}
		const da = (pixel & 255) - a;
		const db = (pixel >> 8 & 255) - b;
		const dc = (pixel >> 16 & 255) - c;
		const dd = (pixel >>> 24) - d;
		return tolerance > 0 ? da * da + db * db + dc * dc + dd * dd <= max_squared :
			Math.abs(da) <= fill_threshold && Math.abs(db) <= fill_threshold &&
			Math.abs(dc) <= fill_threshold && Math.abs(dd) <= fill_threshold;
	};
}

/**
 * Calculates the canvas size required for a brush based on the brush size and shape.
 *
 * @param {number} brush_size - The size of the brush.
 * @param {BrushShape} [brush_shape] - The shape of the brush.
 * @returns {number} The canvas width/height required for the brush.
 */
function get_brush_canvas_size(brush_size, brush_shape) {
	// brush_shape optional, only matters if it's circle
	// @TODO: does it actually still matter? the ellipse drawing code has changed

	// round to nearest even number in order for the canvas to be drawn centered at a point reasonably
	return Math.ceil(brush_size * (brush_shape === "circle" ? 2.1 : 1) / 2) * 2;
}
/**
 * Renders a brush shape onto a canvas for later drawing onto the main canvas.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {BrushShape} shape - The shape of the brush.
 * @param {number} size - The size of the brush.
 */
function render_brush(ctx, shape, size) {
	// USAGE NOTE: must be called outside of any other usage of op_canvas (because of draw_ellipse)
	if (shape.match(/diagonal/)) {
		size -= 0.4;
	}

	const mid_x = Math.round(ctx.canvas.width / 2);
	const left = Math.round(mid_x - size / 2);
	const right = Math.round(mid_x + size / 2);
	const mid_y = Math.round(ctx.canvas.height / 2);
	const top = Math.round(mid_y - size / 2);
	const bottom = Math.round(mid_y + size / 2);

	if (shape === "circle") {
		// @TODO: ideally _without_pattern_support
		draw_ellipse(ctx, left, top, size, size, false, true);
		// was useful for testing:
		// ctx.fillStyle = "red";
		// ctx.fillRect(mid_x, mid_y, 1, 1);
	} else if (shape === "square") {
		ctx.fillRect(left, top, ~~size, ~~size);
	} else if (shape === "diagonal") {
		draw_line_without_pattern_support(ctx, left, top, right, bottom);
	} else if (shape === "reverse_diagonal") {
		draw_line_without_pattern_support(ctx, left, bottom, right, top);
	} else if (shape === "horizontal") {
		draw_line_without_pattern_support(ctx, left, mid_y, size, mid_y);
	} else if (shape === "vertical") {
		draw_line_without_pattern_support(ctx, mid_x, top, mid_x, size);
	}
}

/**
 * Draws an oval.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {number} x - The x-coordinate of the top-left corner of the ellipse's bounding box.
 * @param {number} y - The y-coordinate of the top-left corner of the ellipse's bounding box.
 * @param {number} w - The width of the ellipse's bounding box.
 * @param {number} h - The height of the ellipse's bounding box.
 * @param {boolean} stroke - Whether to outline the shape.
 * @param {boolean} fill - Whether to fill the shape.
 */
function draw_ellipse(ctx, x, y, w, h, stroke, fill) {
	const center_x = x + w / 2;
	const center_y = y + h / 2;

	if (aliasing) {
		const points = [];
		const step = 0.05;
		for (let theta = 0; theta < TAU; theta += step) {
			points.push({
				x: center_x + Math.cos(theta) * w / 2,
				y: center_y + Math.sin(theta) * h / 2,
			});
		}
		draw_polygon(ctx, points, stroke, fill);
	} else {
		ctx.beginPath();
		ctx.ellipse(center_x, center_y, Math.abs(w / 2), Math.abs(h / 2), 0, 0, TAU, false);
		ctx.stroke();
		ctx.fill();
	}
}

/**
 * Draws a rectangle with rounded corners.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {number} x - The x-coordinate of the top-left corner of the rectangle.
 * @param {number} y - The y-coordinate of the top-left corner of the rectangle.
 * @param {number} width - The width of the rectangle.
 * @param {number} height - The height of the rectangle.
 * @param {number} radius_x - The x-radius of the rounded corners.
 * @param {number} radius_y - The y-radius of the rounded corners.
 * @param {boolean} stroke - Whether to outline the rectangle.
 * @param {boolean} fill - Whether to fill the rectangle.
 */
function draw_rounded_rectangle(ctx, x, y, width, height, radius_x, radius_y, stroke, fill) {

	if (aliasing) {
		const points = [];
		const lineTo = (x, y) => {
			points.push({ x, y });
		};
		const arc = (x, y, radius_x, radius_y, startAngle, endAngle) => {
			const step = 0.05;
			for (let theta = startAngle; theta < endAngle; theta += step) {
				points.push({
					x: x + Math.cos(theta) * radius_x,
					y: y + Math.sin(theta) * radius_y,
				});
			}
			// not just doing `theta <= endAngle` above because that doesn't account for floating point rounding errors
			points.push({
				x: x + Math.cos(endAngle) * radius_x,
				y: y + Math.sin(endAngle) * radius_y,
			});
		};

		const x2 = x + width;
		const y2 = y + height;
		arc(x2 - radius_x, y + radius_y, radius_x, radius_y, TAU * 3 / 4, TAU);
		lineTo(x2, y2 - radius_y);
		arc(x2 - radius_x, y2 - radius_y, radius_x, radius_y, 0, TAU * 1 / 4);
		lineTo(x + radius_x, y2);
		arc(x + radius_x, y2 - radius_y, radius_x, radius_y, TAU * 1 / 4, TAU * 1 / 2);
		lineTo(x, y + radius_y);
		arc(x + radius_x, y + radius_y, radius_x, radius_y, TAU / 2, TAU * 3 / 4);

		draw_polygon(ctx, points, stroke, fill);
	} else {
		ctx.beginPath();
		ctx.moveTo(x + radius_x, y);
		ctx.lineTo(x + width - radius_x, y);
		ctx.quadraticCurveTo(x + width, y, x + width, y + radius_y);
		ctx.lineTo(x + width, y + height - radius_y);
		ctx.quadraticCurveTo(x + width, y + height, x + width - radius_x, y + height);
		ctx.lineTo(x + radius_x, y + height);
		ctx.quadraticCurveTo(x, y + height, x, y + height - radius_y);
		ctx.lineTo(x, y + radius_y);
		ctx.quadraticCurveTo(x, y, x + radius_x, y);
		ctx.closePath();
		if (stroke) {
			ctx.stroke();
		}
		if (fill) {
			ctx.fill();
		}
	}
}

/**
 * Gets the canvas for a brush.
 *
 * USAGE NOTE: must be called outside of any other usage of op_canvas (because of render_brush)
 * @TODO: protect against browser clearing canvases, invalidate cache
 *
 * @param {BrushShape} brush_shape
 * @param {number} brush_size
 * @returns {PixelCanvas}
 */
const get_brush_canvas_implementation = (brush_shape, brush_size) => {
	const canvas_size = get_brush_canvas_size(brush_size, brush_shape);

	const brush_canvas = make_canvas(canvas_size, canvas_size);

	// brush_canvas.ctx.fillStyle = brush_canvas.ctx.strokeStyle = "black";
	render_brush(brush_canvas.ctx, brush_shape, brush_size);

	return brush_canvas;
};
// Cache size: 12 brush tool options + current brush + current pencil + current eraser + current shape stroke + a few
const get_brush_canvas = memoize_synchronous_function(get_brush_canvas_implementation, 20);

$G.on("invalidate-brush-canvases", () => {
	get_brush_canvas.clear_memo_cache();
	get_brush_rows.clear_memo_cache();
});

/**
 * The brush's pixels as one run per row, read once from its canvas.
 * `rows` is null when a row has a gap or a pixel is partly transparent: then
 * the brush can only be stamped.
 * @param {BrushShape} brush_shape
 * @param {number} brush_size
 * @returns {{ rows: { y: number, left: number, right: number }[] | null }}
 */
const get_brush_rows = memoize_synchronous_function((brush_shape, brush_size) => {
	const brush_canvas = get_brush_canvas(brush_shape, brush_size);
	const { width, height } = brush_canvas;
	const data = brush_canvas.ctx.getImageData(0, 0, width, height).data;
	const rows = [];
	for (let y = 0; y < height; y++) {
		let left = -1;
		let right = -1;
		for (let x = 0; x < width; x++) {
			const alpha = data[(y * width + x) * 4 + 3];
			// (Brave "farbles" reads by a step or two: issue 184 upstream.)
			if (alpha > 2 && alpha < 253) {
				return { rows: null };
			}
			if (alpha >= 253) {
				if (right !== -1 && right !== x - 1) {
					return { rows: null };
				}
				if (left === -1) {
					left = x;
				}
				right = x;
			}
		}
		if (left !== -1) {
			rows.push({ y, left, right });
		}
	}
	return { rows };
}, 20);

/**
 * Draws a brush along a line: the same pixels as `stamp_brush_canvas` at
 * every point of `bresenham_dense_line`, as one rect per row of the result.
 * WHY (Q49): a stamp is the brush's whole canvas (2.1x the size for a
 * circle), drawn twice per step of the line; a fast 100 px move with a
 * 248 px pencil drew ~400 of them (~12 ms; 150 px: ~6 ms, headless GPU), so
 * the stroke fell behind the pointer. Why one run per row is exact: the
 * dense line moves one pixel at a time, along x or along y, and the rows
 * of every brush shape are single runs that change by at most their own
 * width from one row to the next, so the runs that one row of the result
 * gets from consecutive points touch or overlap; their union is one run.
 * (Checked against stamping in tests/just-ui.spec.js for every shape.)
 * @param {CanvasRenderingContext2D} ctx - fillStyle set by the caller
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {BrushShape} brush_shape
 * @param {number} brush_size
 */
const stamp_brush_line = (ctx, x1, y1, x2, y2, brush_shape, brush_size) => {
	const { rows } = get_brush_rows(brush_shape, brush_size);
	if (!rows) {
		bresenham_dense_line(x1, y1, x2, y2, (x, y) => {
			stamp_brush_canvas(ctx, x, y, brush_shape, brush_size);
		});
		return;
	}
	if (rows.length === 0) {
		return;
	}
	const brush_canvas = get_brush_canvas(brush_shape, brush_size);
	const offset_x = -Math.ceil(brush_canvas.width / 2);
	const offset_y = -Math.ceil(brush_canvas.height / 2);
	const top = Math.min(~~y1, ~~y2) + offset_y + rows[0].y;
	const count = Math.abs(~~y2 - ~~y1) + rows[rows.length - 1].y - rows[0].y + 1;
	const lefts = new Int32Array(count).fill(0x7fffffff);
	const rights = new Int32Array(count).fill(-0x7fffffff);
	bresenham_dense_line(x1, y1, x2, y2, (x, y) => {
		const base = y + offset_y - top;
		const shift = x + offset_x;
		for (const row of rows) {
			const i = base + row.y;
			const left = shift + row.left;
			const right = shift + row.right;
			if (left < lefts[i]) {
				lefts[i] = left;
			}
			if (right > rights[i]) {
				rights[i] = right;
			}
		}
	});
	// One rect for each band of equal rows (e.g. a square brush moved sideways).
	let band_start = 0;
	for (let i = 1; i <= count; i++) {
		if (i === count || lefts[i] !== lefts[band_start] || rights[i] !== rights[band_start]) {
			if (rights[band_start] >= lefts[band_start]) {
				ctx.fillRect(lefts[band_start], top + band_start, rights[band_start] - lefts[band_start] + 1, i - band_start);
			}
			band_start = i;
		}
	}
};


/**
 * Stamps a brush canvas onto the specified context at the given coordinates.
 *
 * USAGE NOTE: must be called outside of any other usage of op_canvas (because of render_brush)
 *
 * @param {CanvasRenderingContext2D} ctx - The rendering context to draw on.
 * @param {number} x - The x-coordinate for the center of the brush.
 * @param {number} y - The y-coordinate for the center of the brush.
 * @param {BrushShape} brush_shape - The shape of the brush.
 * @param {number} brush_size - The size of the brush.
 */
const stamp_brush_canvas = (ctx, x, y, brush_shape, brush_size) => {
	const brush_canvas = get_brush_canvas(brush_shape, brush_size);

	const offset_x = -Math.ceil(brush_canvas.width / 2);
	const offset_y = -Math.ceil(brush_canvas.height / 2);

	ctx.drawImage(brush_canvas, x + offset_x, y + offset_y);
};


/** @type {PixelCanvas} */
let line_brush_canvas;
/**
 * Updates the brush canvas used for line drawing.
 *
 * USAGE NOTE: must be called outside of any other usage of op_canvas (because of render_brush)
 *
 * @param {number} stroke_size - The line width of the stroke.
 */
function update_brush_for_drawing_lines(stroke_size) {
	if (aliasing && stroke_size > 1) {
		line_brush_canvas = get_brush_canvas("circle", stroke_size);
	}
}

/**
 * Draws a line on the canvas, without pattern support, only solid colors.
 *
 * @param {CanvasRenderingContext2D} ctx - The 2D rendering context of the canvas.
 * @param {number} x1 - The x-coordinate of the starting point of the line.
 * @param {number} y1 - The y-coordinate of the starting point of the line.
 * @param {number} x2 - The x-coordinate of the ending point of the line.
 * @param {number} y2 - The y-coordinate of the ending point of the line.
 * @param {number} [stroke_size=1] - The line width of the stroke.
 */
function draw_line_without_pattern_support(ctx, x1, y1, x2, y2, stroke_size = 1) {
	if (aliasing) {
		if (stroke_size > 1) {
			bresenham_line(x1, y1, x2, y2, (x, y) => {
				ctx.drawImage(line_brush_canvas, ~~(x - line_brush_canvas.width / 2), ~~(y - line_brush_canvas.height / 2));
			});
		} else {
			bresenham_line(x1, y1, x2, y2, (x, y) => {
				ctx.fillRect(x, y, 1, 1);
			});
		}
	} else {
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);

		ctx.lineWidth = stroke_size;
		ctx.lineCap = "round";
		ctx.stroke();
		ctx.lineCap = "butt";
	}
}

/**
 * Calls the given function for each point along a line segment.
 *
 * @param {number} x1 - The x-coordinate of the starting point.
 * @param {number} y1 - The y-coordinate of the starting point.
 * @param {number} x2 - The x-coordinate of the ending point.
 * @param {number} y2 - The y-coordinate of the ending point.
 * @param {function} callback - A callback function that will be called for each point on the line.
 */
function bresenham_line(x1, y1, x2, y2, callback) {
	// Bresenham's line algorithm
	x1 = ~~x1; x2 = ~~x2; y1 = ~~y1; y2 = ~~y2;

	const dx = Math.abs(x2 - x1);
	const dy = Math.abs(y2 - y1);
	const sx = (x1 < x2) ? 1 : -1;
	const sy = (y1 < y2) ? 1 : -1;
	let err = dx - dy;


	while (true) {
		callback(x1, y1);

		if (x1 === x2 && y1 === y2) break;
		const e2 = err * 2;
		if (e2 > -dy) { err -= dy; x1 += sx; }
		if (e2 < dx) { err += dx; y1 += sy; }
	}
}

/**
 * Calls the given function for each point along a line segment, moving horizontally and vertically, never diagonally.
 *
 * @param {number} x1 - The x-coordinate of the starting point.
 * @param {number} y1 - The y-coordinate of the starting point.
 * @param {number} x2 - The x-coordinate of the ending point.
 * @param {number} y2 - The y-coordinate of the ending point.
 * @param {function} callback - The callback function to be called for each point on the line.
 */
function bresenham_dense_line(x1, y1, x2, y2, callback) {
	// Bresenham's line algorithm with a callback between going horizontal and vertical
	x1 = ~~x1; x2 = ~~x2; y1 = ~~y1; y2 = ~~y2;

	const dx = Math.abs(x2 - x1);
	const dy = Math.abs(y2 - y1);
	const sx = (x1 < x2) ? 1 : -1;
	const sy = (y1 < y2) ? 1 : -1;
	let err = dx - dy;


	while (true) {
		callback(x1, y1);

		if (x1 === x2 && y1 === y2) break;
		const e2 = err * 2;
		if (e2 > -dy) { err -= dy; x1 += sx; }
		callback(x1, y1);
		if (e2 < dx) { err += dx; y1 += sy; }
	}
}

/**
 * Pixels of a picture that belong together: 1 in `mask` (a byte per pixel), all within `box`.
 * @typedef {{ mask: Uint8Array, box: import("./picture-snapshots.js").PictureBox }} Area
 */

/**
 * The pixels like the one at the start that hang together with it: a flood fill,
 * a stretch of a row at a time (D-063).
 * @param {ImageData} image_data
 * @param {number} start_x
 * @param {number} start_y
 * @param {number} tolerance 0-100 %
 * @returns {Area}
 */
function find_connected_area({ data, width, height }, start_x, start_y, tolerance) {
	const pixels = new Int32Array(data.buffer);
	const mask = new Uint8Array(pixels.length);
	const start = start_y * width + start_x;
	const matches = make_fill_matcher(pixels[start], tolerance);
	/** @param {number} i */
	const is_open = (i) => mask[i] === 0 && matches(pixels[i]);
	const box = { x1: start_x, y1: start_y, x2: start_x + 1, y2: start_y + 1 };
	const stack = [start]; // a pixel of every stretch still to fill
	while (stack.length) {
		let end = stack.pop();
		if (!is_open(end)) {
			continue; // (reached another way meanwhile)
		}
		const y = Math.floor(end / width);
		const row = y * width;
		let from = end;
		while (from > row && is_open(from - 1)) {
			from--;
		}
		while (end < row + width && is_open(end)) {
			end++;
		}
		mask.fill(1, from, end);
		box.x1 = Math.min(box.x1, from - row);
		box.y1 = Math.min(box.y1, y);
		box.x2 = Math.max(box.x2, end - row);
		box.y2 = Math.max(box.y2, y + 1);
		// In the rows above and below: where each stretch along this one begins.
		for (const shift of [-width, width]) {
			if (from + shift < 0 || from + shift >= width * height) {
				continue;
			}
			let open = false;
			for (let i = from + shift; i < end + shift; i++) {
				const was_open = open;
				open = is_open(i);
				if (open && !was_open) {
					stack.push(i);
				}
			}
		}
	}
	return { mask, box };
}

/**
 * All the pixels like the one at the start, wherever they are.
 * @param {ImageData} image_data
 * @param {number} start_x
 * @param {number} start_y
 * @returns {Area}
 */
function find_color_everywhere({ data, width, height }, start_x, start_y) {
	const pixels = new Int32Array(data.buffer);
	const mask = new Uint8Array(pixels.length);
	const matches = make_fill_matcher(pixels[start_y * width + start_x], 0);
	const box = { x1: start_x, y1: start_y, x2: start_x + 1, y2: start_y + 1 };
	for (let y = 0; y < height; y++) {
		const row = y * width;
		let first = -1;
		let last = -1;
		for (let x = 0; x < width; x++) {
			if (matches(pixels[row + x])) {
				mask[row + x] = 1;
				last = x;
				if (first < 0) {
					first = x;
				}
			}
		}
		if (first >= 0) {
			box.x1 = Math.min(box.x1, first);
			box.y1 = Math.min(box.y1, y);
			box.x2 = Math.max(box.x2, last + 1);
			box.y2 = Math.max(box.y2, y + 1);
		}
	}
	return { mask, box };
}

/**
 * Gives an area a color or a pattern, instead of what is there (also a color that
 * is transparent). WHY not by writing pixels: those that are read have Brave's noise
 * in them (D-035), and putting them back would add it to the whole picture.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Area} area
 * @param {ImageData} image_data the one the area was found in; not needed any more
 * @param {{ x: number, y: number }} place of the image data in the picture
 * @param {string | CanvasPattern} swatch
 * @returns {import("./picture-snapshots.js").PictureBox} what has changed in the picture
 */
function paint_area(ctx, { mask, box: { x1, y1, x2, y2 } }, image_data, place, swatch) {
	const width = x2 - x1;
	const height = y2 - y1;
	// (The image data becomes the picture of the mask: no more memory than it has.)
	const pixels = new Int32Array(image_data.data.buffer);
	for (let y = y1; y < y2; y++) {
		for (let i = y * image_data.width + x1, end = i + width; i < end; i++) {
			pixels[i] = -mask[i]; // (-1: all bits set, opaque white)
		}
	}
	const cutout = make_canvas(width, height);
	cutout.ctx.putImageData(image_data, -x1, -y1, x1, y1, width, height);
	const x = place.x + x1;
	const y = place.y + y1;
	ctx.save();
	if (typeof swatch === "string" && get_rgba_from_color(swatch)[3] < 255) {
		ctx.globalCompositeOperation = "destination-out";
		ctx.drawImage(cutout, x, y);
		ctx.globalCompositeOperation = "source-over";
	}
	replace_colors_with_swatch(cutout.ctx, swatch, x, y);
	ctx.drawImage(cutout, x, y);
	ctx.restore();
	return { x1: x, y1: y, x2: x + width, y2: y + height };
}

/**
 * The pixel at a point, the nearest one for a point outside.
 * @param {HTMLCanvasElement} canvas
 * @param {number} x
 * @param {number} y
 */
const pixel_at = ({ width, height }, x, y) => ({
	x: Math.max(0, Math.min(Math.floor(x), width - 1)),
	y: Math.max(0, Math.min(Math.floor(y), height - 1)),
});

/** How much of the picture Fill reads first, around the point (D-063). */
const FIRST_LOOK = 2048;

/**
 * Flood-fills a region in the canvas with a specified color or pattern.
 *
 * @param {CanvasRenderingContext2D} ctx - The rendering context of the canvas.
 * @param {number} start_x - The x-coordinate of the starting point of the region.
 * @param {number} start_y - The y-coordinate of the starting point of the region.
 * @param {string | CanvasPattern} swatch - The color or pattern to fill the region with.
 * @returns {import("./picture-snapshots.js").PictureBox} what has changed
 */
function draw_fill(ctx, start_x, start_y, swatch) {
	const { canvas } = ctx;
	const start = pixel_at(canvas, start_x, start_y);
	// WHY a part first: reading a big picture back takes most of the time, and most
	// areas are small. One that reaches the edge of the part may go on behind it.
	// Read through a canvas of its own: after anything was drawn on the picture, the
	// first read of it takes long however small it is (170 ms instead of 27, D-063).
	const width = Math.min(FIRST_LOOK, canvas.width);
	const height = Math.min(FIRST_LOOK, canvas.height);
	const x = Math.max(0, Math.min(Math.floor(start.x - width / 2), canvas.width - width));
	const y = Math.max(0, Math.min(Math.floor(start.y - height / 2), canvas.height - height));
	const look = make_canvas(width, height);
	look.ctx.drawImage(canvas, x, y, width, height, 0, 0, width, height);
	const part = look.ctx.getImageData(0, 0, width, height);
	const area = find_connected_area(part, start.x - x, start.y - y, fill_tolerance);
	const { x1, y1, x2, y2 } = area.box;
	if ((x1 > 0 || x === 0) && (y1 > 0 || y === 0) &&
		(x2 < width || x + width === canvas.width) && (y2 < height || y + height === canvas.height)) {
		return paint_area(ctx, area, part, { x, y }, swatch);
	}
	const whole = ctx.getImageData(0, 0, canvas.width, canvas.height);
	return paint_area(ctx, find_connected_area(whole, start.x, start.y, fill_tolerance), whole, { x: 0, y: 0 }, swatch);
}

/**
 * Replaces a specific color globally in the given image data.
 *
 * @param {ImageData} image_data - The image data to manipulate.
 * @param {number} from_r - The red component of the color to replace.
 * @param {number} from_g - The green component of the color to replace.
 * @param {number} from_b - The blue component of the color to replace.
 * @param {number} from_a - The alpha component of the color to replace.
 * @param {number} to_r - The red component of the new color.
 * @param {number} to_g - The green component of the new color.
 * @param {number} to_b - The blue component of the new color.
 * @param {number} to_a - The alpha component of the new color.
 */
function replace_color_globally(image_data, from_r, from_g, from_b, from_a, to_r, to_g, to_b, to_a) {
	if (
		from_r === to_r &&
		from_g === to_g &&
		from_b === to_b &&
		from_a === to_a
	) {
		return;
	}
	const { data } = image_data;
	for (let i = 0; i < data.length; i += 4) {
		if (
			Math.abs(data[i + 0] - from_r) <= fill_threshold &&
			Math.abs(data[i + 1] - from_g) <= fill_threshold &&
			Math.abs(data[i + 2] - from_b) <= fill_threshold &&
			Math.abs(data[i + 3] - from_a) <= fill_threshold
		) {
			data[i + 0] = to_r;
			data[i + 1] = to_g;
			data[i + 2] = to_b;
			data[i + 3] = to_a;
		}
	}
}

/**
 * Replaces a color globally on the canvas with the specified color or pattern.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {number} x - The x-coordinate of the color to replace.
 * @param {number} y - The y-coordinate of the color to replace.
 * @param {string | CanvasPattern} swatch - The color or pattern to replace the color with.
 * @returns {import("./picture-snapshots.js").PictureBox} what has changed
 */
function draw_noncontiguous_fill(ctx, x, y, swatch) {
	const start = pixel_at(ctx.canvas, x, y);
	const whole = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
	return paint_area(ctx, find_color_everywhere(whole, start.x, start.y), whole, { x: 0, y: 0 }, swatch);
}

/**
 * Applies an image transformation to the selection, if it exists, or otherwise the whole document.
 *
 * The transformation function can change the size of the new canvas, and it will update the selection or document accordingly.
 *
 * @param {{name: string, icon: HTMLImageElement | HTMLCanvasElement}} meta - object containing the name and icon for undo history.
 * @param {(original_canvas: PixelCanvas, original_ctx: PixelContext, new_canvas: PixelCanvas, new_ctx: PixelContext) => void} fn - The image transformation function to apply.
 * @param {(outline: SelectionOutline) => SelectionOutline} [transform_outline] - the same for a free-form selection's outline; without it the outline goes (free rotation, skew: D-037 amendment after Q53)
 */
function apply_image_transformation(meta, fn, transform_outline) {
	const original_canvas = selection ? selection.source_canvas : main_canvas;

	const new_canvas = make_canvas(original_canvas.width, original_canvas.height);

	const original_ctx = original_canvas.ctx;
	const new_ctx = new_canvas.ctx;

	fn(original_canvas, original_ctx, new_canvas, new_ctx);

	if (selection) {
		undoable({
			name: `${meta.name} (${localize("Selection")})`,
			icon: meta.icon,
			soft: true,
		}, () => {
			const { outline } = selection;
			selection.replace_source_canvas(new_canvas);
			selection.set_outline(outline && transform_outline?.(outline));
		}, () => null); // (the picture under it stays)
	} else {
		deselect();
		cancel();
		undoable({
			name: meta.name,
			icon: meta.icon,
		}, () => {
			saved = false;
			update_title();

			main_ctx.copy(new_canvas);

			// $canvas.trigger("update"); // update handles
			$canvas_area.trigger("resize"); // update handles and magnified canvas size (CSS width/height)
		});
	}
}

function flip_horizontal() {
	apply_image_transformation({
		name: localize("Flip horizontal"),
		icon: get_help_folder_icon("p_fliph.png"),
	}, (original_canvas, _original_ctx, new_canvas, new_ctx) => {
		new_ctx.translate(new_canvas.width, 0);
		new_ctx.scale(-1, 1);
		new_ctx.drawImage(original_canvas, 0, 0);
	}, (outline) => ({ ...outline, points: outline.points.map(({ x, y }) => ({ x: outline.width - x, y })) }));
}

function flip_vertical() {
	apply_image_transformation({
		name: localize("Flip vertical"),
		icon: get_help_folder_icon("p_flipv.png"),
	}, (original_canvas, _original_ctx, new_canvas, new_ctx) => {
		new_ctx.translate(0, new_canvas.height);
		new_ctx.scale(1, -1);
		new_ctx.drawImage(original_canvas, 0, 0);
	}, (outline) => ({ ...outline, points: outline.points.map(({ x, y }) => ({ x, y: outline.height - y })) }));
}

/**
 * Before a turned or slanted picture (or selection) is drawn on its new canvas: the color
 * of the corners it leaves empty.
 * @param {CanvasRenderingContext2D} ctx
 */
function fill_corners(ctx) {
	// The Just UI: a selection's stay empty, and the picture under it shows through (D-065).
	if (transparency || (selection && get_ui_family() === "just")) {
		return;
	}
	ctx.fillStyle = get_empty_color();
	ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/**
 * Rotates the image (or selection) by the specified angle.
 *
 * @param {number} angle - The angle of rotation in radians.
 */
function rotate(angle) {
	apply_image_transformation({
		name: `${localize("Rotate by angle")} ${angle / TAU * 360} ${localize("Degrees")}`,
		icon: get_help_folder_icon(`p_rotate_${angle >= 0 ? "cw" : "ccw"}.png`),
	}, (original_canvas, _original_ctx, new_canvas, new_ctx) => {
		new_ctx.save();
		switch (angle) {
			case TAU / 4:
			case TAU * -3 / 4:
				new_canvas.width = original_canvas.height;
				new_canvas.height = original_canvas.width;
				new_ctx.disable_image_smoothing();
				new_ctx.translate(new_canvas.width, 0);
				new_ctx.rotate(TAU / 4);
				break;
			case TAU / 2:
			case TAU / -2:
				new_ctx.translate(new_canvas.width, new_canvas.height);
				new_ctx.rotate(TAU / 2);
				break;
			case TAU * 3 / 4:
			case TAU / -4:
				new_canvas.width = original_canvas.height;
				new_canvas.height = original_canvas.width;
				new_ctx.disable_image_smoothing();
				new_ctx.translate(0, new_canvas.height);
				new_ctx.rotate(TAU / -4);
				break;
			default: {
				const w = original_canvas.width;
				const h = original_canvas.height;

				let bb_min_x = +Infinity;
				let bb_max_x = -Infinity;
				let bb_min_y = +Infinity;
				let bb_max_y = -Infinity;
				const corner = (x01, y01) => {
					const x = Math.sin(-angle) * h * x01 + Math.cos(+angle) * w * y01;
					const y = Math.sin(+angle) * w * y01 + Math.cos(-angle) * h * x01;
					bb_min_x = Math.min(bb_min_x, x);
					bb_max_x = Math.max(bb_max_x, x);
					bb_min_y = Math.min(bb_min_y, y);
					bb_max_y = Math.max(bb_max_y, y);
				};

				corner(0, 0);
				corner(0, 1);
				corner(1, 0);
				corner(1, 1);

				const bb_x = bb_min_x;
				const bb_y = bb_min_y;
				const bb_w = bb_max_x - bb_min_x;
				const bb_h = bb_max_y - bb_min_y;

				new_canvas.width = bb_w;
				new_canvas.height = bb_h;
				new_ctx.disable_image_smoothing();

				fill_corners(new_ctx);

				new_ctx.translate(-bb_x, -bb_y);
				new_ctx.rotate(angle);
				new_ctx.drawImage(original_canvas, 0, 0, w, h);
				break;
			}
		}
		new_ctx.drawImage(original_canvas, 0, 0);
		new_ctx.restore();
	}, quarter_turn_outline(angle));
}

/**
 * How a quarter turn moves a free-form selection's outline (as `rotate`
 * draws the picture); undefined for other angles.
 * @param {number} angle radians
 * @returns {((outline: SelectionOutline) => SelectionOutline) | undefined}
 */
function quarter_turn_outline(angle) {
	/** @type {(x: number, y: number, width: number, height: number) => { x: number, y: number }} */
	let move;
	switch (angle) {
		case TAU / 4:
		case TAU * -3 / 4:
			move = (x, y, _width, height) => ({ x: height - y, y: x });
			break;
		case TAU / 2:
		case TAU / -2:
			move = (x, y, width, height) => ({ x: width - x, y: height - y });
			break;
		case TAU * 3 / 4:
		case TAU / -4:
			move = (x, y, width) => ({ x: y, y: width - x });
			break;
		default:
			return undefined;
	}
	const half = Math.abs(angle) === TAU / 2;
	return (outline) => ({
		points: outline.points.map(({ x, y }) => move(x, y, outline.width, outline.height)),
		width: half ? outline.width : outline.height,
		height: half ? outline.height : outline.width,
	});
}

/**
 * Applies a stretch and skew transformation to the image (or selection).
 *
 * @param {number} x_scale - The horizontal scale factor.
 * @param {number} y_scale - The vertical scale factor.
 * @param {number} h_skew - The horizontal skew angle in radians.
 * @param {number} v_skew - The vertical skew angle in radians.
 */
function stretch_and_skew(x_scale, y_scale, h_skew, v_skew) {
	apply_image_transformation({
		name:
			(h_skew !== 0 || v_skew !== 0) ? (
				(x_scale !== 1 || y_scale !== 1) ? localize("Stretch and Skew") : localize("Skew")
			) : localize("Stretch"),
		icon: get_help_folder_icon(
			(h_skew !== 0) ? "p_skew_h.png" :
				(v_skew !== 0) ? "p_skew_v.png" :
					(y_scale !== 1) ? (
						(x_scale !== 1) ? "p_stretch_both.png" : "p_stretch_v.png"
					) : "p_stretch_h.png"
		),
	}, (original_canvas, _original_ctx, new_canvas, new_ctx) => {
		const w = original_canvas.width * x_scale;
		const h = original_canvas.height * y_scale;

		let bb_min_x = +Infinity;
		let bb_max_x = -Infinity;
		let bb_min_y = +Infinity;
		let bb_max_y = -Infinity;
		const corner = (x01, y01) => {
			const x = Math.tan(h_skew) * h * x01 + w * y01;
			const y = Math.tan(v_skew) * w * y01 + h * x01;
			bb_min_x = Math.min(bb_min_x, x);
			bb_max_x = Math.max(bb_max_x, x);
			bb_min_y = Math.min(bb_min_y, y);
			bb_max_y = Math.max(bb_max_y, y);
		};

		corner(0, 0);
		corner(0, 1);
		corner(1, 0);
		corner(1, 1);

		const bb_x = bb_min_x;
		const bb_y = bb_min_y;
		const bb_w = bb_max_x - bb_min_x;
		const bb_h = bb_max_y - bb_min_y;

		new_canvas.width = Math.max(1, bb_w);
		new_canvas.height = Math.max(1, bb_h);
		new_ctx.disable_image_smoothing();

		fill_corners(new_ctx);

		new_ctx.save();
		new_ctx.transform(
			1, // x scale
			Math.tan(v_skew), // vertical skew (skewY)
			Math.tan(h_skew), // horizontal skew (skewX)
			1, // y scale
			-bb_x, // x translation
			-bb_y // y translation
		);
		new_ctx.drawImage(original_canvas, 0, 0, w, h);
		new_ctx.restore();
	});
}

/**
 * Whether every pixel is fully opaque. Pieces of the picture are laid over each
 * other in a way that leaves an opaque canvas as it is only where all of them are
 * opaque; so only one piece has to be read back (D-063).
 * @param {HTMLCanvasElement} canvas
 */
function is_opaque(canvas) {
	const width = Math.min(1024, canvas.width);
	const height = Math.min(1024, canvas.height);
	const { ctx } = make_canvas(width, height);
	ctx.fillRect(0, 0, width, height);
	ctx.globalCompositeOperation = "destination-in";
	for (let y = 0; y < canvas.height; y += height) {
		for (let x = 0; x < canvas.width; x += width) {
			ctx.drawImage(canvas, Math.min(x, canvas.width - width), Math.min(y, canvas.height - height), width, height, 0, 0, width, height);
		}
	}
	const { data } = ctx.getImageData(0, 0, width, height);
	for (let i = 3; i < data.length; i += 4) {
		if (data[i] < 255) {
			return false;
		}
	}
	return true;
}

/**
 * Inverts the RGB values in a canvas, optionally storing the result in a separate destination canvas.
 *
 * @param {CanvasRenderingContext2D} source_ctx - The source canvas rendering context.
 * @param {CanvasRenderingContext2D} [dest_ctx=source_ctx] - The destination canvas rendering context.
 */
function invert_rgb(source_ctx, dest_ctx = source_ctx) {
	if (is_opaque(source_ctx.canvas)) {
		// On the graphics card (D-063). (`filter: invert()` is off by one.)
		if (dest_ctx !== source_ctx) {
			dest_ctx.drawImage(source_ctx.canvas, 0, 0);
		}
		dest_ctx.save();
		dest_ctx.globalCompositeOperation = "difference";
		dest_ctx.fillStyle = "white";
		dest_ctx.fillRect(0, 0, source_ctx.canvas.width, source_ctx.canvas.height);
		dest_ctx.restore();
		return;
	}
	const image_data = source_ctx.getImageData(0, 0, source_ctx.canvas.width, source_ctx.canvas.height);
	for (let i = 0; i < image_data.data.length; i += 4) {
		image_data.data[i + 0] = 255 - image_data.data[i + 0];
		image_data.data[i + 1] = 255 - image_data.data[i + 1];
		image_data.data[i + 2] = 255 - image_data.data[i + 2];
	}
	dest_ctx.putImageData(image_data, 0, 0);
}

/**
 * Swaps the two colors of a monochrome image.
 * If no destination context is provided, the source context is used as the destination context.
 * If no monochrome information is provided, it is detected from the source context.
 *
 * @param {CanvasRenderingContext2D} source_ctx - The source canvas context.
 * @param {CanvasRenderingContext2D} [dest_ctx=source_ctx] - The destination canvas context.
 * @param {MonochromeInfo} [monochrome_info=detect_monochrome(source_ctx)] - The monochrome information.
 */
function invert_monochrome(source_ctx, dest_ctx = source_ctx, monochrome_info = detect_monochrome(source_ctx)) {
	const image_data = source_ctx.getImageData(0, 0, source_ctx.canvas.width, source_ctx.canvas.height);
	// Note: values in pixel_array may be different on big endian vs little endian machines.
	// Only rely on equality of values within the array.
	// pixel_array is a performance optimization, to access whole pixels at a time instead of individual color channels.
	const pixel_array = new Uint32Array(image_data.data.buffer);
	if (monochrome_info.presentNonTransparentUint32s.length === 0) {
		// Fully transparent.
		// No change, and no need to copy the image to dest canvas to represent that lack of a change.
		return;
	}
	if (monochrome_info.presentNonTransparentUint32s.length === 1) {
		// Only one non-transparent color present in the image.
		// Can't use just the information of what colors are in the canvas to invert, need to look at the palette.
		// We could've done this in a unified way, but whatever!
		// Personally, I think this is a CHARMINGLY poor solution.
		// Maybe a little less so now that I added handling for transparency (i.e. Free-Form Select).
		const color_1 = palette[0];
		const color_2 = palette[14] || palette[1];
		const color_1_rgba = get_rgba_from_color(color_1);
		const present_rgba = monochrome_info.presentNonTransparentRGBAs[0];
		if (
			present_rgba[0] === color_1_rgba[0] &&
			present_rgba[1] === color_1_rgba[1] &&
			present_rgba[2] === color_1_rgba[2] &&
			present_rgba[3] === color_1_rgba[3]
		) {
			dest_ctx.fillStyle = color_2;
		} else {
			dest_ctx.fillStyle = color_1;
		}
		if (monochrome_info.monochromeWithTransparency) {
			dest_ctx.putImageData(image_data, 0, 0);
			dest_ctx.globalCompositeOperation = "source-in";
		}
		dest_ctx.fillRect(0, 0, source_ctx.canvas.width, source_ctx.canvas.height);
		return;
	}
	const [uint32_a, uint32_b] = monochrome_info.presentNonTransparentUint32s;
	for (let i = 0, len = pixel_array.length; i < len; i += 1) {
		if (pixel_array[i] === uint32_a) {
			pixel_array[i] = uint32_b;
		} else if (pixel_array[i] === uint32_b) {
			pixel_array[i] = uint32_a;
		}
	}
	dest_ctx.putImageData(image_data, 0, 0);
}

/**
 * Converts the image to black and white by applying a lightness threshold.
 * @param {CanvasRenderingContext2D} ctx - The 2D rendering context of the canvas.
 * @param {number} threshold - The threshold value between black and white (0 to 1).
 */
function threshold_black_and_white(ctx, threshold) {
	const image_data = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
	for (let i = 0; i < image_data.data.length; i += 4) {
		const white = (image_data.data[i + 0] + image_data.data[i + 1] + image_data.data[i + 2]) / 3 / 255 > threshold;
		image_data.data[i + 0] = white ? 255 : 0;
		image_data.data[i + 1] = white ? 255 : 0;
		image_data.data[i + 2] = white ? 255 : 0;
		image_data.data[i + 3] = 255;
	}
	ctx.putImageData(image_data, 0, 0);
}

/**
 * Replaces colors from a mask with a specified color or pattern.
 * This function is mainly for patterns support but naturally handles solid colors as well.
 *
 * USAGE NOTE: Context MUST be untranslated! (for the rectangle to cover the exact area of the canvas, and presumably for the pattern alignment as well)
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {string | CanvasPattern | CanvasGradient} swatch - The color swatch to replace the colors with.
 * @param {number} [x_offset_from_global_canvas=0] - The x-coordinate of the mask's top-left corner relative to the global canvas.
 * @param {number} [y_offset_from_global_canvas=0] - The y-coordinate of the mask's top-left corner relative to the global canvas.
 * @param {number} [width] - Only this part of the canvas, from its top-left corner (the rest is left as is).
 * @param {number} [height]
 */
function replace_colors_with_swatch(ctx, swatch, x_offset_from_global_canvas = 0, y_offset_from_global_canvas = 0, width = ctx.canvas.width, height = ctx.canvas.height) {
	ctx.globalCompositeOperation = "source-in";
	ctx.fillStyle = swatch;
	ctx.beginPath();
	ctx.rect(0, 0, width, height);
	ctx.save();
	// (Without the clip, "source-in" would clear the rest of the canvas too.)
	ctx.clip();
	ctx.translate(-x_offset_from_global_canvas, -y_offset_from_global_canvas);
	ctx.fill();
	ctx.restore();
}

/**
 * Computes the position on a cubic Bezier curve at a given parameter `t`.
 * @param {number} t - The parameter value between 0 and 1.
 * @param {number} start_x - The x-coordinate of the starting point.
 * @param {number} start_y - The y-coordinate of the starting point.
 * @param {number} control_1_x - The x-coordinate of the first control point.
 * @param {number} control_1_y - The y-coordinate of the first control point.
 * @param {number} control_2_x - The x-coordinate of the second control point.
 * @param {number} control_2_y - The y-coordinate of the second control point.
 * @param {number} end_x - The x-coordinate of the ending point.
 * @param {number} end_y - The y-coordinate of the ending point.
 * @returns {{x: number, y: number}} The position on the Bezier curve at parameter `t`.
 */
function compute_bezier(t, start_x, start_y, control_1_x, control_1_y, control_2_x, control_2_y, end_x, end_y) {
	// adapted from https://github.com/Pomax/bezierjs
	const mt = 1 - t;
	const mt2 = mt * mt;
	const t2 = t * t;

	const a = mt2 * mt;
	const b = mt2 * t * 3;
	const c = mt * t2 * 3;
	const d = t * t2;

	return {
		x: a * start_x + b * control_1_x + c * control_2_x + d * end_x,
		y: a * start_y + b * control_1_y + c * control_2_y + d * end_y,
	};
}

/**
 * Draws a solid-color mask of a bezier curve.
 *
 * @param {CanvasRenderingContext2D} ctx - The rendering context of the canvas.
 * @param {number} start_x - The x-coordinate of the starting point of the curve.
 * @param {number} start_y - The y-coordinate of the starting point of the curve.
 * @param {number} control_1_x - The x-coordinate of the first control point of the curve.
 * @param {number} control_1_y - The y-coordinate of the first control point of the curve.
 * @param {number} control_2_x - The x-coordinate of the second control point of the curve.
 * @param {number} control_2_y - The y-coordinate of the second control point of the curve.
 * @param {number} end_x - The x-coordinate of the ending point of the curve.
 * @param {number} end_y - The y-coordinate of the ending point of the curve.
 * @param {number} stroke_size - The line width of the curve.
 */
function draw_bezier_curve_without_pattern_support(ctx, start_x, start_y, control_1_x, control_1_y, control_2_x, control_2_y, end_x, end_y, stroke_size) {
	const steps = 100;
	let point_a = { x: start_x, y: start_y };
	for (let t = 0; t < 1; t += 1 / steps) {
		const point_b = compute_bezier(t, start_x, start_y, control_1_x, control_1_y, control_2_x, control_2_y, end_x, end_y);
		// @TODO: carry "error" from Bresenham line algorithm between iterations? and/or get a proper Bezier drawing algorithm
		draw_line_without_pattern_support(ctx, point_a.x, point_a.y, point_b.x, point_b.y, stroke_size);
		point_a = point_b;
	}
}

/**
 * Draws a quadratic curve on the canvas context, supporting patterns.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {number} start_x - The x-coordinate of the starting point of the curve.
 * @param {number} start_y - The y-coordinate of the starting point of the curve.
 * @param {number} control_x - The x-coordinate of the control point of the curve.
 * @param {number} control_y - The y-coordinate of the control point of the curve.
 * @param {number} end_x - The x-coordinate of the ending point of the curve.
 * @param {number} end_y - The y-coordinate of the ending point of the curve.
 * @param {number} stroke_size - The size of the stroke used to draw the curve.
 */
function draw_quadratic_curve(ctx, start_x, start_y, control_x, control_y, end_x, end_y, stroke_size) {
	draw_bezier_curve(ctx, start_x, start_y, control_x, control_y, control_x, control_y, end_x, end_y, stroke_size);
}

/**
 * Draws a bezier curve on the canvas, supporting patterns.
 *
 * @param {CanvasRenderingContext2D} ctx - The rendering context of the canvas.
 * @param {number} start_x - The x-coordinate of the starting point of the curve.
 * @param {number} start_y - The y-coordinate of the starting point of the curve.
 * @param {number} control_1_x - The x-coordinate of the first control point of the curve.
 * @param {number} control_1_y - The y-coordinate of the first control point of the curve.
 * @param {number} control_2_x - The x-coordinate of the second control point of the curve.
 * @param {number} control_2_y - The y-coordinate of the second control point of the curve.
 * @param {number} end_x - The x-coordinate of the ending point of the curve.
 * @param {number} end_y - The y-coordinate of the ending point of the curve.
 * @param {number} stroke_size - The line width of the curve.
 */
function draw_bezier_curve(ctx, start_x, start_y, control_1_x, control_1_y, control_2_x, control_2_y, end_x, end_y, stroke_size) {
	// could calculate bounds of Bezier curve with something like bezier-js
	// but just using the control points should be fine
	const min_x = Math.min(start_x, control_1_x, control_2_x, end_x);
	const min_y = Math.min(start_y, control_1_y, control_2_y, end_y);
	const max_x = Math.max(start_x, control_1_x, control_2_x, end_x);
	const max_y = Math.max(start_y, control_1_y, control_2_y, end_y);
	draw_with_swatch(ctx, min_x, min_y, max_x, max_y, stroke_color, (op_ctx_2d) => {
		draw_bezier_curve_without_pattern_support(op_ctx_2d, start_x, start_y, control_1_x, control_1_y, control_2_x, control_2_y, end_x, end_y, stroke_size);
	});
}

/**
 * Draws a line on the canvas context, supporting patterns.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {number} x1 - The x-coordinate of the starting point of the line.
 * @param {number} y1 - The y-coordinate of the starting point of the line.
 * @param {number} x2 - The x-coordinate of the ending point of the line.
 * @param {number} y2 - The y-coordinate of the ending point of the line.
 * @param {number} stroke_size - The line width.
 */
function draw_line(ctx, x1, y1, x2, y2, stroke_size) {
	const min_x = Math.min(x1, x2);
	const min_y = Math.min(y1, y2);
	const max_x = Math.max(x1, x2);
	const max_y = Math.max(y1, y2);
	draw_with_swatch(ctx, min_x, min_y, max_x, max_y, stroke_color, (op_ctx_2d) => {
		draw_line_without_pattern_support(op_ctx_2d, x1, y1, x2, y2, stroke_size);
	});
	// also works:
	// draw_line_strip(ctx, [{ x: x1, y: y1 }, { x: x2, y: y2 }]);
}

/** @type {CanvasPattern} */
let grid_pattern;
let grid_pattern_size = -1;
/**
 * Draws the pixel grid pattern, for View > Zoom > Show Grid.
 *
 * @param {PixelContext} ctx - The helper layer canvas rendering context.
 * @param {number} scale - The scale factor for the grid pattern.
 */
function draw_grid(ctx, scale) {
	const pattern_size = Math.floor(scale); // @TODO: try ceil too
	// CanvasPattern doesn't have width/height properties, annoyingly.
	if (!grid_pattern || grid_pattern_size !== pattern_size) {
		grid_pattern_size = pattern_size;
		const grid_pattern_canvas = make_canvas(pattern_size, pattern_size);
		const dark_gray = "#808080";
		const light_gray = "#c0c0c0";
		grid_pattern_canvas.ctx.fillStyle = dark_gray;
		grid_pattern_canvas.ctx.fillRect(0, 0, 1, pattern_size);
		grid_pattern_canvas.ctx.fillStyle = dark_gray;
		grid_pattern_canvas.ctx.fillRect(0, 0, pattern_size, 1);
		grid_pattern_canvas.ctx.fillStyle = light_gray;
		for (let i = 1; i < pattern_size; i += 2) {
			grid_pattern_canvas.ctx.fillRect(i, 0, 1, 1);
			grid_pattern_canvas.ctx.fillRect(0, i, 1, 1);
		}
		grid_pattern = ctx.createPattern(grid_pattern_canvas, "repeat");
	}
	ctx.save();
	ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
	if (scale !== pattern_size) {
		ctx.translate(-0.5, -0.75); // hand picked to look "good" at 110% in chrome
		// might be better to just hide the grid in some more cases tho
		// ...@TODO: if I can get helper layer to be pixel aligned, I can probably remove this
	}
	ctx.scale(scale / pattern_size, scale / pattern_size);
	ctx.enable_image_smoothing();
	ctx.fillStyle = grid_pattern;
	ctx.fill();
	ctx.restore();
}

// #region Dashed Selection Box Border
// TODO: move to a separate file

// the dashes of the border are sized such that at 4x zoom,
// they're squares equal to one canvas pixel
// they're offset by a screen pixel tho from the canvas pixel cells

const svg_for_creating_matrices = document.createElementNS("http://www.w3.org/2000/svg", "svg");

const horizontal_pattern_canvas = make_canvas(8, 4);
const vertical_pattern_canvas = make_canvas(4, 8);
let horizontal_pattern;
let vertical_pattern;

function draw_dashes(ctx, x, y, go_x, go_y, scale, translate_x, translate_y) {
	if (!vertical_pattern) {
		horizontal_pattern_canvas.ctx.fillStyle = "white";
		horizontal_pattern_canvas.ctx.fillRect(4, 0, 4, 4);
		vertical_pattern_canvas.ctx.fillStyle = "white";
		vertical_pattern_canvas.ctx.fillRect(0, 4, 4, 4);
		horizontal_pattern = ctx.createPattern(horizontal_pattern_canvas, "repeat");
		vertical_pattern = ctx.createPattern(vertical_pattern_canvas, "repeat");
	}

	const dash_width = 1;
	const hairline_width = 1 / scale; // size of a screen pixel

	ctx.save();

	ctx.scale(scale, scale);
	ctx.translate(translate_x, translate_y);

	ctx.translate(x, y);
	ctx.globalCompositeOperation = "difference";


	if (go_x > 0) {
		const matrix = svg_for_creating_matrices.createSVGMatrix();
		if (horizontal_pattern.setTransform) { // not supported by Edge as of 2019-12-04
			horizontal_pattern.setTransform(matrix.translate(-x, -y).translate(hairline_width, 0).scale(1 / scale));
		}
		ctx.fillStyle = horizontal_pattern;
		ctx.fillRect(0, 0, go_x, dash_width);
	} else if (go_y > 0) {
		const matrix = svg_for_creating_matrices.createSVGMatrix();
		if (vertical_pattern.setTransform) { // not supported by Edge as of 2019-12-04
			vertical_pattern.setTransform(matrix.translate(-x, -y).translate(0, hairline_width).scale(1 / scale));
		}
		ctx.fillStyle = vertical_pattern;
		ctx.fillRect(0, 0, dash_width, go_y);
	}
	ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} rect_x
 * @param {number} rect_y
 * @param {number} rect_w
 * @param {number} rect_h
 * @param {number} scale
 * @param {number} translate_x
 * @param {number} translate_y
 */
export function draw_selection_box(ctx, rect_x, rect_y, rect_w, rect_h, scale, translate_x, translate_y) {
	draw_dashes(ctx, rect_x, rect_y, rect_w - 1, 0, scale, translate_x, translate_y); // top
	if (rect_h === 1) {
		draw_dashes(ctx, rect_x, rect_y, 0, 1, scale, translate_x, translate_y); // left
	} else {
		draw_dashes(ctx, rect_x, rect_y + 1, 0, rect_h - 2, scale, translate_x, translate_y); // left
	}
	draw_dashes(ctx, rect_x + rect_w - 1, rect_y, 0, rect_h, scale, translate_x, translate_y); // right
	draw_dashes(ctx, rect_x, rect_y + rect_h - 1, rect_w - 1, 0, scale, translate_x, translate_y); // bottom
	draw_dashes(ctx, rect_x, rect_y + 1, 0, 1, scale, translate_x, translate_y); // top left dangling bit???
}

/** One CSS pixel in device pixels, for lines drawn at the screen's resolution. */
export const outline_width = () => Math.max(1, Math.round(window.devicePixelRatio));

/**
 * A selection's outline where the context does not hold the picture, so there
 * is nothing to invert: black dashes on a white line, one screen pixel wide
 * at any scale (a picture pixel would fade or drop out below 100 %).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number }[]} points picture px
 * @param {boolean} closed
 * @param {number} scale
 * @param {number} translate_x
 * @param {number} translate_y
 */
export function draw_plain_outline(ctx, points, closed, scale, translate_x, translate_y) {
	const line = outline_width();
	ctx.save();
	ctx.beginPath();
	for (const { x, y } of points) {
		ctx.lineTo(Math.round((x + translate_x) * scale) + line / 2, Math.round((y + translate_y) * scale) + line / 2);
	}
	if (closed) {
		ctx.closePath();
	}
	ctx.lineWidth = line;
	ctx.strokeStyle = "white";
	ctx.stroke();
	ctx.strokeStyle = "black";
	ctx.setLineDash([4 * line, 4 * line]);
	ctx.stroke();
	ctx.restore();
}

// #endregion
// #region WebGL
// TODO: move to a separate file

let tessy;
/** @type {WebGLRenderingContext} */
let gl;
/** @type {number} */
let positionLoc;
/** @type {HTMLCanvasElement} */
let op_canvas_webgl;
const op_canvas_2d = document.createElement("canvas");
const op_ctx_2d = op_canvas_2d.getContext("2d");
/**
 * A shape as big as the picture leaves these as big as the picture (twice
 * 25 MB for 3072x2048): their memory goes when no shape is drawn any more.
 */
const release_op_canvases = debounce(() => {
	for (const canvas of [op_canvas_webgl, op_canvas_2d]) {
		if (canvas) {
			canvas.width = 1;
			canvas.height = 1;
		}
	}
}, 10000);


function initTesselator() {
	// function called for each vertex of tesselator output
	function vertex_callback(data, poly_vert_array) {
		// window.console?.log(data[0], data[1]);
		poly_vert_array[poly_vert_array.length] = data[0];
		poly_vert_array[poly_vert_array.length] = data[1];
	}
	function begin_callback(type) {
		if (type !== libtess.primitiveType.GL_TRIANGLES) {
			window.console?.log(`Expected TRIANGLES but got type: ${type}`);
		}
	}
	function error_callback(errno) {
		window.console?.log("error callback");
		window.console?.log(`error number: ${errno}`);
	}
	// callback for when segments intersect and must be split
	function combine_callback(coords, _data, _weight) {
		// window.console?.log("combine callback");
		return [coords[0], coords[1], coords[2]];
	}
	function edge_callback(_flag) {
		// don't really care about the flag, but need no-strip/no-fan behavior
		// window.console?.log("edge flag: " + flag);
	}

	const tessy = new libtess.GluTesselator();
	// tessy.gluTessProperty(libtess.gluEnum.GLU_TESS_WINDING_RULE, libtess.windingRule.GLU_TESS_WINDING_POSITIVE);
	tessy.gluTessCallback(libtess.gluEnum.GLU_TESS_VERTEX_DATA, vertex_callback);
	tessy.gluTessCallback(libtess.gluEnum.GLU_TESS_BEGIN, begin_callback);
	tessy.gluTessCallback(libtess.gluEnum.GLU_TESS_ERROR, error_callback);
	tessy.gluTessCallback(libtess.gluEnum.GLU_TESS_COMBINE, combine_callback);
	tessy.gluTessCallback(libtess.gluEnum.GLU_TESS_EDGE_FLAG, edge_callback);

	return tessy;
}

function triangulate(contours) {
	// libtess will take 3d verts and flatten to a plane for tesselation
	// since only doing 2d tesselation here, provide z=1 normal to skip
	// iterating over verts only to get the same answer.
	tessy.gluTessNormal(0, 0, 1);

	const triangleVerts = [];
	tessy.gluTessBeginPolygon(triangleVerts);

	for (let i = 0; i < contours.length; i++) {
		tessy.gluTessBeginContour();
		const contour = contours[i];
		for (let j = 0; j < contour.length; j += 2) {
			const coords = [contour[j], contour[j + 1], 0];
			tessy.gluTessVertex(coords, coords);
		}
		tessy.gluTessEndContour();
	}

	tessy.gluTessEndPolygon();

	return triangleVerts;
}


function initWebGL(canvas) {
	try {
		gl = canvas.getContext("webgl", { antialias: false, depth: false });
	} catch (error) {
		// TODO: reload button for Electron app
		show_error_message("Failed to get WebGL context. You may need to refresh the web page, or restart your computer.", error);
		return;
	}

	if (!gl) {
		// TODO: reload button for Electron app
		show_error_message("Failed to get WebGL context. You may need to refresh the web page, or restart your computer.");
		return;
	}

	window.WEBGL_lose_context = gl.getExtension("WEBGL_lose_context");

	const program = createShaderProgram();
	positionLoc = gl.getAttribLocation(program, "position");
	gl.enableVertexAttribArray(positionLoc);
}

function initArrayBuffer(triangleVertexCoords) {
	// put triangle coordinates into a WebGL ArrayBuffer and bind to
	// shader's 'position' attribute variable
	const rawData = new Float32Array(triangleVertexCoords);
	const polygonArrayBuffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, polygonArrayBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, rawData, gl.STATIC_DRAW);
	gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);

	return triangleVertexCoords.length / 2;
}

function createShaderProgram() {
	// create vertex shader
	const vertexSrc = [
		"attribute vec4 position;",
		"void main() {",
		"	/* already in normalized coordinates, so just pass through */",
		"	gl_Position = position;",
		"}",
	].join("");
	const vertexShader = gl.createShader(gl.VERTEX_SHADER);
	gl.shaderSource(vertexShader, vertexSrc);
	gl.compileShader(vertexShader);

	if (!gl.getShaderParameter(vertexShader, gl.COMPILE_STATUS)) {
		window.console?.log(
			`Vertex shader failed to compile. Log: ${gl.getShaderInfoLog(vertexShader)}`
		);
	}

	// create fragment shader
	const fragmentSrc = [
		"precision mediump float;",
		"void main() {",
		"	gl_FragColor = vec4(0, 0, 0, 1);",
		"}",
	].join("");
	const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
	gl.shaderSource(fragmentShader, fragmentSrc);
	gl.compileShader(fragmentShader);

	if (!gl.getShaderParameter(fragmentShader, gl.COMPILE_STATUS)) {
		window.console?.log(
			`Fragment shader failed to compile. Log: ${gl.getShaderInfoLog(fragmentShader)}`
		);
	}

	// link shaders to create our program
	const program = gl.createProgram();
	gl.attachShader(program, vertexShader);
	gl.attachShader(program, fragmentShader);
	gl.linkProgram(program);

	gl.useProgram(program);

	return program;
}

/**
 * WHY on the first polygon, not at start (D-048): a WebGL context, its
 * shaders and the tesselator cost start time and memory, and pixels drawn
 * with the pencil need none of them.
 */
function init_webgl_stuff() {
	if (tessy) {
		return;
	}
	tessy = initTesselator();

	op_canvas_webgl = document.createElement("canvas");

	initWebGL(op_canvas_webgl);

	let warning_tid;
	op_canvas_webgl.addEventListener("webglcontextlost", (e) => {
		e.preventDefault();
		window.console?.warn("WebGL context lost");
		clamp_brush_sizes();

		warning_tid = setTimeout(() => {
			// TODO: reload button for Electron app
			show_error_message("The WebGL context was lost. You may need to refresh the web page, or restart your computer.");
		}, 3000);
	}, false);
	op_canvas_webgl.addEventListener("webglcontextrestored", () => {
		initWebGL(op_canvas_webgl);

		window.console?.warn("WebGL context restored");
		clearTimeout(warning_tid);

		clamp_brush_sizes();

		// brushes rendered using WebGL may be invalid (i.e. invisible) since the context was lost
		// invalidate the cache(s) so that brushes will be re-rendered now that WebGL is restored
		$G.triggerHandler("invalidate-brush-canvases");

		$G.triggerHandler("redraw-tool-options-because-webglcontextrestored");
	}, false);
}

function clamp_brush_sizes() {
	const max_size = 100;
	if (brush_size > max_size) {
		brush_size = max_size;
		show_error_message(`Brush size clamped to ${max_size}`);
	}
	if (pencil_size > max_size) {
		pencil_size = max_size;
		show_error_message(`Pencil size clamped to ${max_size}`);
	}
	if (stroke_size > max_size) {
		stroke_size = max_size;
		show_error_message(`Stroke size clamped to ${max_size}`);
	}
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number}[]} points
 */
export function draw_line_strip(ctx, points) {
	draw_polygon_or_line_strip(ctx, points, true, false, false);
}
/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number}[]} points
 * @param {boolean} stroke
 * @param {boolean} fill
 */
export function draw_polygon(ctx, points, stroke, fill) {
	draw_polygon_or_line_strip(ctx, points, stroke, fill, true);
}

/**
 * Draws a polygon or line strip (polyline) on the canvas context.
 *
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {{x: number, y: number}[]} points - The array of points defining the polygon or line strip.
 * @param {boolean} stroke - Whether to stroke the shape.
 * @param {boolean} fill - Whether to fill the shape.
 * @param {boolean} close_path - Whether to join the start and end points, forming a closed polygon.
 */
function draw_polygon_or_line_strip(ctx, points, stroke, fill, close_path) {
	init_webgl_stuff();
	release_op_canvases();
	if (!gl) {
		// TODO: reload button for Electron app
		show_error_message("Failed to get WebGL context. You may need to refresh the web page, or restart your computer.");
		return; // @TODO: don't pollute brush cache with empty brushes (also maybe fallback to 2D canvas rendering)
	}

	// this must be before stuff is done with op_canvas
	// otherwise update_brush_for_drawing_lines calls render_brush calls draw_ellipse calls draw_polygon calls draw_polygon_or_line_strip
	// trying to use the same op_canvas
	// (also, avoiding infinite recursion by checking for stroke; assuming brushes will never have outlines)
	if (stroke && stroke_size > 1) {
		update_brush_for_drawing_lines(stroke_size);
	}

	const stroke_color = ctx.strokeStyle;
	const fill_color = ctx.fillStyle;

	const numPoints = points.length;
	const numCoords = numPoints * 2;

	if (numPoints === 0) {
		return;
	}

	let x_min = +Infinity;
	let x_max = -Infinity;
	let y_min = +Infinity;
	let y_max = -Infinity;
	for (const { x, y } of points) {
		x_min = Math.min(x, x_min);
		x_max = Math.max(x, x_max);
		y_min = Math.min(y, y_min);
		y_max = Math.max(y, y_max);
	}
	x_max += 1;
	y_max += 1;
	x_min -= 1;
	y_min -= 1;

	op_canvas_webgl.width = x_max - x_min;
	op_canvas_webgl.height = y_max - y_min;
	gl.viewport(0, 0, op_canvas_webgl.width, op_canvas_webgl.height);

	const coords = new Float32Array(numCoords);
	for (let i = 0; i < numPoints; i++) {
		coords[i * 2 + 0] = (points[i].x - x_min) / op_canvas_webgl.width * 2 - 1;
		coords[i * 2 + 1] = 1 - (points[i].y - y_min) / op_canvas_webgl.height * 2;
		// @TODO: investigate: does this cause resolution/information loss? can we change the coordinate system?
	}

	if (fill) {
		const contours = [coords];
		const polyTriangles = triangulate(contours);
		let numVertices = initArrayBuffer(polyTriangles);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.drawArrays(gl.TRIANGLES, 0, numVertices);

		op_canvas_2d.width = op_canvas_webgl.width;
		op_canvas_2d.height = op_canvas_webgl.height;

		op_ctx_2d.drawImage(op_canvas_webgl, 0, 0);
		replace_colors_with_swatch(op_ctx_2d, fill_color, x_min, y_min);
		ctx.drawImage(op_canvas_2d, x_min, y_min);
	}
	if (stroke) {
		if (stroke_size > 1) {
			const stroke_margin = ~~(stroke_size * 1.1);

			const op_canvas_x = x_min - stroke_margin;
			const op_canvas_y = y_min - stroke_margin;

			op_canvas_2d.width = x_max - x_min + stroke_margin * 2;
			op_canvas_2d.height = y_max - y_min + stroke_margin * 2;
			for (let i = 0; i < numPoints - (close_path ? 0 : 1); i++) {
				const point_a = points[i];
				const point_b = points[(i + 1) % numPoints];
				// Note: update_brush_for_drawing_lines way above
				draw_line_without_pattern_support(
					op_ctx_2d,
					point_a.x - op_canvas_x,
					point_a.y - op_canvas_y,
					point_b.x - op_canvas_x,
					point_b.y - op_canvas_y,
					stroke_size
				);
			}

			replace_colors_with_swatch(op_ctx_2d, stroke_color, op_canvas_x, op_canvas_y);
			ctx.drawImage(op_canvas_2d, op_canvas_x, op_canvas_y);
		} else {
			let numVertices = initArrayBuffer(coords);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.drawArrays(close_path ? gl.LINE_LOOP : gl.LINE_STRIP, 0, numVertices);

			op_canvas_2d.width = op_canvas_webgl.width;
			op_canvas_2d.height = op_canvas_webgl.height;

			op_ctx_2d.drawImage(op_canvas_webgl, 0, 0);
			replace_colors_with_swatch(op_ctx_2d, stroke_color, x_min, y_min);
			ctx.drawImage(op_canvas_2d, x_min, y_min);
		}
	}
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{x: number, y: number}[]} points
 * @param {number} x_min
 * @param {number} y_min
 * @param {number} x_max
 * @param {number} y_max
 * @returns {PixelCanvas}
 */
export function copy_contents_within_polygon(canvas, points, x_min, y_min, x_max, y_max) {
	// Copy the contents of the given canvas within the polygon given by points bounded by x/y_min/max
	x_max = Math.max(x_max, x_min + 1);
	y_max = Math.max(y_max, y_min + 1);
	const width = x_max - x_min;
	const height = y_max - y_min;

	// @TODO: maybe have the cutout only the width/height of the bounds
	// const cutout = make_canvas(width, height);
	const cutout = make_canvas(canvas);

	cutout.ctx.save();
	cutout.ctx.globalCompositeOperation = "destination-in";
	draw_polygon(cutout.ctx, points, false, true);
	cutout.ctx.restore();

	const cutout_crop = make_canvas(width, height);
	cutout_crop.ctx.drawImage(cutout, x_min, y_min, width, height, 0, 0, width, height);

	return cutout_crop;
}

// @TODO: maybe shouldn't be external...
/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x_min
 * @param {number} y_min
 * @param {number} x_max
 * @param {number} y_max
 * @param {CanvasPattern | string} swatch
 * @param {(ctx: CanvasRenderingContext2D) => void} callback
 */
export function draw_with_swatch(ctx, x_min, y_min, x_max, y_max, swatch, callback) {
	release_op_canvases();
	const stroke_margin = ~~(stroke_size * 1.1);

	x_max = Math.max(x_max, x_min + 1);
	y_max = Math.max(y_max, y_min + 1);
	op_canvas_2d.width = x_max - x_min + stroke_margin * 2;
	op_canvas_2d.height = y_max - y_min + stroke_margin * 2;

	const x = x_min - stroke_margin;
	const y = y_min - stroke_margin;

	op_ctx_2d.save();
	op_ctx_2d.translate(-x, -y);
	callback(op_ctx_2d);
	op_ctx_2d.restore(); // for replace_colors_with_swatch!

	replace_colors_with_swatch(op_ctx_2d, swatch, x, y);
	ctx.drawImage(op_canvas_2d, x, y);

	// for debug:
	// ctx.fillStyle = "rgba(255, 0, 255, 0.1)";
	// ctx.fillRect(x, y, op_canvas_2d.width, op_canvas_2d.height);
}

export {
	apply_image_transformation, bresenham_dense_line, bresenham_line, compute_bezier, draw_bezier_curve, draw_bezier_curve_without_pattern_support, draw_ellipse, draw_fill,
	draw_grid, draw_line, draw_line_without_pattern_support, draw_noncontiguous_fill,
	draw_quadratic_curve, draw_rounded_rectangle, flip_horizontal,
	flip_vertical, get_brush_canvas_size, invert_monochrome, invert_rgb, render_brush, replace_color_globally, replace_colors_with_swatch, rotate, set_fill_tolerance, stamp_brush_canvas, stamp_brush_line, stretch_and_skew, threshold_black_and_white, update_brush_for_drawing_lines
};

