// @ts-check
/* global main_canvas */
// The picture as the undo history keeps it (D-047): whole, or only the part
// that changed since another state. WHY: a whole copy of a 3072x2048 picture
// takes 25 MB, and there is one per stroke; what a stroke changes is mostly
// 100 times smaller. Canvases, not ImageData (D-035): drawImage copies on the
// GPU, while reading pixels back froze the app after every stroke, and Brave
// adds noise to them.
import { make_canvas } from "./helpers.js";

/**
 * A part of the picture, in picture pixels (x2, y2 exclusive).
 * @typedef {{ x1: number, y1: number, x2: number, y2: number }} PictureBox
 */
/**
 * What an operation changed: a part of the picture, null for nothing, or
 * undefined when it does not know (always safe).
 * @typedef {PictureBox | null | undefined} Changed
 */
/**
 * `image` lies at x, y over the state `base`; without a base it is the whole
 * picture (`depth`: how many states lie under it).
 * @typedef {{ image: HTMLCanvasElement | ImageBitmap, x: number, y: number, base: PictureSnapshot | null, depth: number, width: number, height: number }} PictureSnapshot
 */

/**
 * The box around both parts.
 * @param {PictureBox | null} a
 * @param {PictureBox | null} b
 * @returns {PictureBox | null}
 */
const union = (a, b) => (!a ? b : !b ? a : {
	x1: Math.min(a.x1, b.x1),
	y1: Math.min(a.y1, b.y1),
	x2: Math.max(a.x2, b.x2),
	y2: Math.max(a.y2, b.y2),
});

/** What changed on the picture outside a step of the history. @type {PictureBox | null} */
let noted = null;
/**
 * For a change that is no step of its own (an option of the selection): the next step has it too.
 * @param {PictureBox} box
 */
function note_change(box) {
	noted = union(noted, box);
}

/** After this many parts in a row a whole copy: restoring draws them all. */
const MAX_DEPTH = 100;

/**
 * The part of the picture within `size` of the points.
 * @param {{ x: number, y: number }[]} points
 * @param {number} size the width of what is drawn, centered on them
 * @returns {PictureBox}
 */
function box_around(points, size) {
	const reach = Math.ceil(size / 2) + 2;
	const xs = points.map(({ x }) => x);
	const ys = points.map(({ y }) => y);
	return {
		x1: Math.floor(Math.min(...xs)) - reach,
		y1: Math.floor(Math.min(...ys)) - reach,
		x2: Math.ceil(Math.max(...xs)) + reach + 1,
		y2: Math.ceil(Math.max(...ys)) + reach + 1,
	};
}

/**
 * The part a selection or a text box covers.
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @returns {PictureBox}
 */
const box_of = ({ x, y, width, height }) => ({
	x1: Math.floor(x),
	y1: Math.floor(y),
	x2: Math.ceil(x + width),
	y2: Math.ceil(y + height),
});

/**
 * @param {HTMLCanvasElement | ImageBitmap} image
 * @returns {PictureSnapshot}
 */
const whole_picture = (image) => ({ image, x: 0, y: 0, base: null, depth: 0, width: image.width, height: image.height });

/**
 * A see-through picture that takes no memory: an empty layer (D-094).
 * @param {number} width
 * @param {number} height
 * @returns {PictureSnapshot}
 */
const empty_picture = (width, height) => ({ image: make_canvas(1, 1), x: 0, y: 0, base: null, depth: 0, width, height });

/**
 * Keeps the picture as it is now.
 * @param {PictureSnapshot | null} [base] the state before the operation
 * @param {Changed} [changed] since then
 * @returns {PictureSnapshot}
 */
function take_snapshot(base, changed) {
	const { width, height } = main_canvas;
	if (changed !== undefined) {
		changed = union(changed, noted);
	}
	noted = null;
	if (!base || changed === undefined || base.width !== width || base.height !== height) {
		return whole_picture(make_canvas(main_canvas));
	}
	const x = Math.max(0, changed?.x1 ?? 0);
	const y = Math.max(0, changed?.y1 ?? 0);
	const w = Math.min(width, changed?.x2 ?? 0) - x;
	const h = Math.min(height, changed?.y2 ?? 0) - y;
	if (w <= 0 || h <= 0) {
		return base;
	}
	if (base.depth >= MAX_DEPTH || w * h > width * height / 2) {
		return whole_picture(make_canvas(main_canvas));
	}
	const image = make_canvas(w, h);
	image.ctx.drawImage(main_canvas, x, y, w, h, 0, 0, w, h);
	return { image, x, y, base, depth: base.depth + 1, width, height };
}

/**
 * Keeps the picture again for a state that goes on (a selection moved or
 * smeared further): what changed is added to what the state has already.
 * @param {PictureSnapshot | null} snapshot the state's
 * @param {PictureSnapshot | null} previous the state's before it
 * @param {Changed} changed since `snapshot`
 * @returns {PictureSnapshot}
 */
function extend_snapshot(snapshot, previous, changed) {
	if (!snapshot || !changed || !snapshot.base || snapshot === previous) {
		return take_snapshot(snapshot, changed);
	}
	const { image, x, y, base } = snapshot;
	return take_snapshot(base, union({ x1: x, y1: y, x2: x + image.width, y2: y + image.height }, changed));
}

/**
 * What two states of the same picture do not share: the parts since the last state they have in common.
 * @param {PictureSnapshot} a
 * @param {PictureSnapshot} b
 * @returns {Changed}
 */
function changed_between(a, b) {
	/** @type {PictureBox | null} */
	let changed = null;
	while (a !== b) {
		if (a.depth < b.depth) {
			[a, b] = [b, a];
		}
		const { image, x, y, base } = a;
		if (!base) {
			return undefined;
		}
		changed = union(changed, { x1: x, y1: y, x2: x + image.width, y2: y + image.height });
		a = base;
	}
	return changed;
}

/** @param {PictureSnapshot} snapshot @returns {PictureSnapshot[]} the whole picture first, then what lies over it */
function parts_of(snapshot) {
	const parts = [];
	for (let part = snapshot; part; part = part.base) {
		parts.unshift(part);
	}
	return parts;
}

/** @param {CanvasRenderingContext2D} ctx @param {PictureSnapshot} part */
function draw_part(ctx, { image, x, y, base, width, height }) {
	ctx.clearRect(x, y, base ? image.width : width, base ? image.height : height); // (empty_picture is bigger than its image)
	ctx.drawImage(image, x, y);
}

/**
 * Makes the canvas show a state again, at its size.
 * @param {PixelContext} ctx
 * @param {PictureSnapshot} snapshot
 */
function draw_snapshot(ctx, snapshot) {
	const [whole, ...parts] = parts_of(snapshot);
	if (ctx.canvas === main_canvas) {
		noted = null;
	}
	if (whole.image.width === whole.width && whole.image.height === whole.height) {
		ctx.copy(whole.image);
	} else { // (empty_picture)
		ctx.canvas.width = whole.width;
		ctx.canvas.height = whole.height;
		ctx.disable_image_smoothing();
	}
	parts.forEach((part) => { draw_part(ctx, part); });
}

/**
 * Makes a part of the canvas show a state of the same size again.
 * @param {CanvasRenderingContext2D} ctx
 * @param {PictureSnapshot} snapshot
 * @param {PictureBox} box
 */
function draw_part_of_snapshot(ctx, snapshot, { x1, y1, x2, y2 }) {
	ctx.save();
	ctx.beginPath();
	ctx.rect(x1, y1, x2 - x1, y2 - y1);
	ctx.clip();
	for (const part of parts_of(snapshot)) {
		if (!part.base || (part.x < x2 && part.y < y2 && part.x + part.image.width > x1 && part.y + part.image.height > y1)) {
			draw_part(ctx, part);
		}
	}
	ctx.restore();
}

export { box_around, box_of, changed_between, draw_part_of_snapshot, draw_snapshot, empty_picture, extend_snapshot, note_change, take_snapshot, union, whole_picture };
