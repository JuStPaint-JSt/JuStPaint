// @ts-check
// Soft edges for the brushes of the Just UI (D-070): a pixel at the edge of a
// stroke gets as much of the color as the brush covers of it, as in Windows 11
// Paint. The Win98 UI paints full pixels only (tools.js).
//
// WHY not the canvas's own anti-aliasing: a stroke is drawn piece by piece as
// the pointer moves, and where two pieces meet, a canvas adds up their
// half-covered pixels: the edge gets hard and bumpy. Here the highest coverage
// counts, so a stroke looks the same however many pieces it had.
import { make_canvas } from "../helpers.js";

/** @typedef {import("../picture-snapshots.js").PictureBox} Box */
/** @typedef {{ x: number, y: number }} Point the pointer's: whole pixels */

/** A longer move is painted in pieces of this length (px), or of the brush's size: the box around a long slanted line is nearly all empty. */
const PIECE = 128;

/**
 * The brush as a line from one point to another (the same for a circle), and how
 * far around it reaches. The calligraphy brushes are slanted lines, 1 px thick.
 * @param {BrushShape} shape
 * @param {number} size
 * @returns {{ from: Point, to: Point, radius: number }}
 */
function nib_of(shape, size) {
	// On the middle of the pointer's pixel, an even size on its corner: straight strokes stay
	// sharp. (WHY not exactly where the pointer is, between pixels: Windows 11 Paint's strokes
	// also turn and end on whole pixels.)
	const center = size % 2 === 0 ? 0 : 0.5;
	const half = shape === "circle" ? 0 : (size - 1) / 2;
	const slope = shape === "reverse_diagonal" ? -1 : 1;
	return {
		from: { x: center - half, y: center - half * slope },
		to: { x: center + half, y: center + half * slope },
		radius: shape === "circle" ? size / 2 : 0.5,
	};
}

/** @typedef {{ x: number, y: number, dx: number, dy: number, length: number }} Edge from a corner to the next one */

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
 * The distance from a point to the nearest edge.
 * @param {Edge[]} edges
 * @param {number} px
 * @param {number} py
 */
function distance_to_edge(edges, px, py) {
	let nearest = Infinity;
	for (const { x, y, dx, dy, length } of edges) {
		const along = length && Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (length * length)));
		const off_x = px - x - along * dx;
		const off_y = py - y - along * dy;
		nearest = Math.min(nearest, off_x * off_x + off_y * off_y);
	}
	return Math.sqrt(nearest);
}

/**
 * Raises the coverage (0-255) of the pixels that the brush touches on its way
 * from `a` to `b`, in a map `width` wide.
 * WHY by rows: with a 248 px brush nearly every pixel is well inside; only those at
 * the edge need their distance.
 * @param {Uint8Array} coverage
 * @param {number} width
 * @param {number} height
 * @param {{ from: Point, to: Point, radius: number }} nib
 * @param {Point} a
 * @param {Point} b
 * @returns {Box | null} the box around them
 */
function cover(coverage, width, height, nib, a, b) {
	// What the brush sweeps: a parallelogram, or a line if it is round.
	const corners = [a, b].map((point) => [point.x + nib.from.x, point.y + nib.from.y]);
	if (nib.to.x !== nib.from.x) {
		corners.push(...[b, a].map((point) => [point.x + nib.to.x, point.y + nib.to.y]));
	}
	const edges = corners.map(([x, y], i) => {
		const [next_x, next_y] = corners[(i + 1) % corners.length];
		return { x, y, dx: next_x - x, dy: next_y - y, length: Math.hypot(next_x - x, next_y - y) };
	});
	const reach = nib.radius + 0.5;
	const y1 = Math.max(0, Math.floor(Math.min(...corners.map(([, y]) => y)) - reach));
	const y2 = Math.min(height, Math.ceil(Math.max(...corners.map(([, y]) => y)) + reach));
	let x1 = width;
	let x2 = 0;
	for (let y = y1; y < y2; y++) {
		// (Pixel x is inside if its middle, x + 0.5, is.)
		const touched = row_inside(edges, reach, y + 0.5);
		const full = row_inside(edges, nib.radius - 0.5, y + 0.5);
		const start = Math.max(0, Math.ceil(touched.left - 0.5));
		const end = Math.min(width, Math.floor(touched.right - 0.5) + 1);
		const full_start = Math.min(end, Math.max(start, Math.ceil(full.left - 0.5)));
		const full_end = Math.max(full_start, Math.min(end, Math.floor(full.right - 0.5) + 1));
		if (end <= start) {
			continue;
		}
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
			const value = Math.round((reach - distance_to_edge(edges, x + 0.5, y + 0.5)) * 255);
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

/** What tools.js uses instead of the full pixels while Just is shown. */
const soft_brush = {
	/**
	 * Paints a piece of a stroke on its mask.
	 * @param {PixelCanvas} mask_canvas
	 * @param {Uint8Array} coverage of the whole stroke so far, a byte for each pixel of the mask
	 * @param {Point} from
	 * @param {Point} to
	 * @param {{ shape: BrushShape, size: number }} brush
	 */
	paint(mask_canvas, coverage, from, to, { shape, size }) {
		const nib = nib_of(shape, size);
		const { width, height } = mask_canvas;
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const pieces = Math.ceil(Math.hypot(dx, dy) / Math.max(PIECE, size)) || 1;
		const at = (/** @type {number} */ i) => ({ x: from.x + dx * i / pieces, y: from.y + dy * i / pieces });
		for (let i = 0; i < pieces; i++) {
			const box = cover(coverage, width, height, nib, at(i), at(i + 1));
			if (box) {
				put_coverage(mask_canvas.ctx, coverage, width, box);
			}
		}
	},
	/**
	 * Draws the brush once, at a point (the brush cursor, the size preview).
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
			const box = cover(coverage, width, width, nib_of(shape, size), middle, middle);
			if (box) {
				put_coverage(stamp.canvas.ctx, coverage, width, box);
			}
		}
		ctx.drawImage(stamp.canvas, point.x - reach, point.y - reach);
	},
};

export { soft_brush };
