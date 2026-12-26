// @ts-check
// The brushes of the Just UI with the edges of Windows 11 Paint (D-070), measured
// in pictures saved there: a pixel at the edge gets as much of the color as the
// brush covers of it. The Win98 UI paints full pixels only (tools.js).
//
// WHY not the canvas's own anti-aliasing: a stroke is drawn piece by piece as
// the pointer moves, and where two pieces meet, a canvas adds up their
// half-covered pixels: the edge gets hard and bumpy. Here the highest coverage
// counts, so a stroke looks the same however many pieces it had.
import { make_canvas } from "../helpers.js";
import { RIBBONS, Ribbon } from "./just-ribbon.js";

/** @typedef {import("../picture-snapshots.js").PictureBox} Box */
/** @typedef {{ x: number, y: number }} Point the pointer's: whole pixels */
/** @typedef {{ center: number, radius: number, fade: number, nib: Point | null }} Brush */

/** A longer move is painted in pieces of this length (px), or of the brush's size: the box around a long slanted line is nearly all empty. */
const PIECE = 128;

/**
 * @param {BrushShape} shape
 * @param {number} size
 * @returns {Brush}
 */
function make_brush(shape, size) {
	const radius = size / 2;
	const half = radius * Math.SQRT1_2;
	return {
		// On the middle of the pointer's pixel, an even size on its corner.
		center: size % 2 === 0 ? 0 : 0.5,
		// The coverage falls from 1 to 0 over the last pixel inside the circle,
		// or over less if it is small.
		radius,
		fade: Math.min(1, size / 10),
		// The calligraphy brushes are a slanted line across that circle: from the middle
		// to its end. (Of 1 px they are as the Brush.)
		nib: !/diagonal/.test(shape) || size === 1 ? null : { x: half, y: shape === "reverse_diagonal" ? -half : half },
	};
}

/** @typedef {{ x: number, y: number, dx: number, dy: number, length: number }} Edge from a corner to the next one */

/** @param {Point[]} corners @returns {Edge[]} */
const edges_of = (corners) => corners.map(({ x, y }, i) => {
	const next = corners[(i + 1) % corners.length];
	return { x, y, dx: next.x - x, dy: next.y - y, length: Math.hypot(next.x - x, next.y - y) };
});

/**
 * From where to where a row of the picture is inside a shape: a line or a
 * parallelogram, and all that is within `radius` of it.
 * @param {Edge[]} edges
 * @param {number} radius
 * @param {number} row
 */
function row_inside(edges, radius, row) {
	let left = Infinity;
	let right = -Infinity;
	for (const { x, y, dx, dy, length } of edges) {
		// The circle around the corner.
		const half2 = radius * radius - (row - y) * (row - y);
		if (half2 >= 0) {
			const half = Math.sqrt(half2);
			left = Math.min(left, x - half);
			right = Math.max(right, x + half);
		}
		// The two lines beside the edge.
		if (dy !== 0) {
			for (let side = -1; side <= 1; side += 2) {
				const off = side * radius / length;
				const along = (row - y - dx * off) / dy;
				if (along >= 0 && along <= 1) {
					const at = x - dy * off + dx * along;
					left = Math.min(left, at);
					right = Math.max(right, at);
				}
			}
		}
	}
	return { left, right };
}

/**
 * How much of a pixel the brush covers, by its distance from the way of the brush's middle.
 * @param {Brush} brush
 * @param {Edge} way
 * @param {number} px the middle of the pixel
 * @param {number} py
 */
function coverage_at({ radius, fade }, { x, y, dx, dy, length }, px, py) {
	const along = length && Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (length * length)));
	const distance = Math.hypot(px - x - along * dx, py - y - along * dy);
	if (radius === 0.5 && distance > 0.4 && distance <= 0.5) {
		// WHY not the same as the bigger ones: a flat line of 1 px, halfway between two rows,
		// would get holes there. (As Windows 11 Paint's where it can be told: 0.55 at 0.45.)
		return 1 - distance;
	}
	const t = Math.max(0, Math.min(1, (radius - distance) / fade));
	return t * t * (3 - 2 * t); // (a smooth step, as there)
}

/**
 * Raises the coverage (0-255) of the pixels that the brush touches on its way
 * from `a` to `b`, in a map `width` wide.
 * WHY by rows: with a 248 px brush nearly every pixel is well inside; only those at
 * the edge need their distance.
 * @param {Uint8Array} coverage
 * @param {number} width
 * @param {number} height
 * @param {Brush} brush
 * @param {Point} a
 * @param {Point} b
 * @returns {Box | null} the box around them
 */
function cover(coverage, width, height, brush, a, b) {
	const { center, radius, fade, nib } = brush;
	const from = { x: a.x + center, y: a.y + center };
	const to = { x: b.x + center, y: b.y + center };
	const way = edges_of([from, to]);
	// What the nib sweeps: full pixels, only its two ends are soft.
	const swept = nib && edges_of([
		{ x: from.x - nib.x, y: from.y - nib.y }, { x: to.x - nib.x, y: to.y - nib.y },
		{ x: to.x + nib.x, y: to.y + nib.y }, { x: from.x + nib.x, y: from.y + nib.y },
	]);
	// The pixels exactly on its right edge are the next piece's, as on a GPU. (The tiny number:
	// not for a rounding error to decide.) WHY a pixel more if the nib does not move, or nearly
	// along itself: it has no thickness, and Windows 11 Paint leaves gaps there.
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const is_thin = nib && Math.abs(dx * nib.y - dy * nib.x) * 2 < Math.max(1, Math.abs(dx), Math.abs(dy));
	const right_edge = is_thin ? 1 + 1e-6 : -1e-6;
	const y1 = Math.max(0, Math.floor(Math.min(from.y, to.y) - radius));
	const y2 = Math.min(height, Math.ceil(Math.max(from.y, to.y) + radius));
	let x1 = width;
	let x2 = 0;
	for (let y = y1; y < y2; y++) {
		// (Pixel x is inside if its middle, x + 0.5, is.)
		const touched = row_inside(way, radius, y + 0.5);
		const full = row_inside(way, radius - fade, y + 0.5);
		if (swept) {
			const { left, right } = row_inside(swept, 0, y + 0.5);
			for (const range of [touched, full]) {
				range.left = Math.max(range.left, left - 1e-6);
				range.right = Math.min(range.right, right + right_edge);
			}
		}
		const start = Math.max(0, Math.ceil(touched.left - 0.5));
		const end = Math.min(width, Math.floor(touched.right - 0.5) + 1);
		if (end <= start) {
			continue;
		}
		const full_start = Math.min(end, Math.max(start, Math.ceil(full.left - 0.5)));
		const full_end = Math.max(full_start, Math.min(end, Math.floor(full.right - 0.5) + 1));
		x1 = Math.min(x1, start);
		x2 = Math.max(x2, end);
		const row = y * width;
		coverage.fill(255, row + full_start, row + full_end);
		for (let x = start; x < end; x++) {
			if (x === full_start) {
				x = full_end;
				if (x >= end) {
					break;
				}
			}
			const value = Math.round(coverage_at(brush, way[0], x + 0.5, y + 0.5) * 255);
			if (value > coverage[row + x]) {
				coverage[row + x] = value;
			}
		}
	}
	return x2 > x1 ? { x1, y1, x2, y2 } : null;
}

/**
 * Puts a part of the coverage on a canvas, as opaque to see-through white.
 * (Written, never read: Brave changes what a page reads from a canvas, D-063.)
 * @param {CanvasRenderingContext2D} ctx
 * @param {Uint8Array} coverage
 * @param {number} width of the map
 * @param {Box} box
 */
function put_coverage(ctx, coverage, width, { x1, y1, x2, y2 }) {
	const image = new ImageData(x2 - x1, y2 - y1);
	const pixels = new Uint32Array(image.data.buffer);
	let i = 0;
	for (let y = y1; y < y2; y++) {
		for (let x = x1; x < x2; x++) {
			pixels[i++] = coverage[y * width + x] << 24 | 0xffffff;
		}
	}
	ctx.putImageData(image, x1, y1);
}

/** The last stamp: the brush cursor is drawn in every frame, mostly the same. */
const stamp = { key: "", canvas: make_canvas(1, 1) };

/**
 * Shows what the ribbon has painted since the last time.
 * @param {PixelCanvas} mask_canvas
 * @param {Uint8Array} coverage
 */
function put_ribbon(mask_canvas, coverage) {
	if (ribbon.box) {
		put_coverage(mask_canvas.ctx, coverage, mask_canvas.width, ribbon.box);
		ribbon.box = null;
	}
}

/** The stroke of a brush with a texture (D-078), while it is drawn. @type {Ribbon | null} */
let ribbon = null;

/** What tools.js uses instead of the full pixels of Windows 98 while Just is shown. */
const soft_brush = {
	/** A new stroke. */
	begin() {
		ribbon = null;
	},
	/**
	 * How far around the pointer it paints, as a size. (What fades out after a ribbon's end is as
	 * far away as the corner of a square.)
	 * @param {{ shape: BrushShape, size: number }} brush
	 */
	reach: ({ shape, size }) => (shape in RIBBONS ? Math.max(size, ribbon?.size ?? 0) * 1.5 : size),
	/**
	 * Paints a piece of a stroke on its mask.
	 * @param {PixelCanvas} mask_canvas
	 * @param {Uint8Array} coverage of the whole stroke so far, a byte for each pixel of the mask
	 * @param {Point} from
	 * @param {Point} to
	 * @param {{ shape: BrushShape, size: number }} brush
	 */
	paint(mask_canvas, coverage, from, to, { shape, size }) {
		const { width, height } = mask_canvas;
		if (shape in RIBBONS) {
			ribbon ??= new Ribbon(shape, size, from);
			ribbon.move(coverage, width, height, to);
			put_ribbon(mask_canvas, coverage);
			return;
		}
		const brush = make_brush(shape, size);
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const pieces = Math.ceil(Math.hypot(dx, dy) / Math.max(PIECE, size)) || 1;
		const at = (/** @type {number} */ i) => ({ x: from.x + dx * i / pieces, y: from.y + dy * i / pieces });
		for (let i = 0; i < pieces; i++) {
			const box = cover(coverage, width, height, brush, at(i), at(i + 1));
			if (box) {
				put_coverage(mask_canvas.ctx, coverage, width, box);
			}
		}
	},
	/**
	 * The stroke is over.
	 * @param {PixelCanvas} mask_canvas
	 * @param {Uint8Array} coverage
	 * @returns {boolean} whether anything was drawn: a click with a ribbon draws nothing
	 */
	end(mask_canvas, coverage) {
		if (!ribbon) {
			return true;
		}
		const drawn = ribbon.end(coverage, mask_canvas.width, mask_canvas.height);
		put_ribbon(mask_canvas, coverage);
		ribbon = null;
		return drawn;
	},
	/**
	 * Draws the brush once, at a point (the brush cursor, the size preview); one with a texture as a circle.
	 * @param {CanvasRenderingContext2D} ctx
	 * @param {Point} point
	 * @param {{ shape: BrushShape, size: number }} brush
	 */
	stamp(ctx, point, { shape, size }) {
		const reach = Math.ceil(size / 2) + 2;
		const key = `${shape} ${size}`;
		if (stamp.key !== key) {
			stamp.key = key;
			const width = 2 * reach + 1;
			const middle = { x: reach, y: reach };
			// (Also clears it.)
			stamp.canvas.width = stamp.canvas.height = width;
			const coverage = new Uint8Array(width * width);
			const box = cover(coverage, width, width, make_brush(shape, size), middle, middle);
			if (box) {
				put_coverage(stamp.canvas.ctx, coverage, width, box);
			}
		}
		ctx.drawImage(stamp.canvas, point.x - reach, point.y - reach);
	},
};

export { row_inside, soft_brush };
