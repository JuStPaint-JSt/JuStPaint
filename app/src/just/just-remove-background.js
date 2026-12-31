// @ts-check
/* global transparency:writable */
/* global current_history_node, localize, main_canvas, main_ctx, pointer_active, selection */
// Remove background (D-105): no model, but the colors of the picture's rim, inwards. Loaded with the first click.
import { cancel, deselect, get_late_text, undoable } from "../functions.js";
import { free_canvas, make_canvas } from "../helpers.js";
import { apply_image_transformation } from "../image-manipulation.js";
import { get_layers } from "../layers.js";
import { showMessageBox } from "../msgbox.js";

/** What a pixel is. */
const OBJECT = 0;
const BACKGROUND = 1;
/** Not of the picture: outside of a free-form selection, or around what is on the layer. */
const OUTSIDE = 2;
/** The border between object and background, two pixels deep. */
const RIM = 3;
const RIM_INNER = 4;

/** The distance between black and white. */
const FULL = 441.7;
/** How far a closed part may be from the background's color, to be the same (squared). */
const SAME = (0.04 * FULL) ** 2;

/** @param {number} r @param {number} g @param {number} b */
const squared = (r, g, b) => r * r + g * g + b * b;

/**
 * The picture's outermost pixels, what colors the background has there, and how uneven it is.
 * @param {ImageData} image
 * @param {Uint8Array} kinds
 */
function look_at_edge({ data, width, height }, kinds) {
	/** @type {number[]} */
	const edge = [];
	let [left, right, top, bottom] = [width, 0, height, 0];
	const has_outside = kinds.includes(OUTSIDE);
	for (let y = 0; y < height; y++) {
		const step = has_outside || y === 0 || y === height - 1 ? 1 : Math.max(1, width - 1); // (a whole picture: only its sides)
		for (let x = 0; x < width; x += step) {
			const p = y * width + x;
			if (kinds[p] !== OUTSIDE && (x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
				kinds[p - 1] === OUTSIDE || kinds[p + 1] === OUTSIDE || kinds[p - width] === OUTSIDE || kinds[p + width] === OUTSIDE)) {
				edge.push(p);
				left = Math.min(left, x);
				right = Math.max(right, x);
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
	}
	/** Colors that are nearly the same, together. @typedef {{ sum: number[], count: number, sides: number[] }} Bin */
	/** @type {Map<number, Bin>} */
	const bins = new Map();
	/** @type {number[]} */
	const steps = [];
	let on_sides = 0;
	for (const p of edge) {
		const i = p * 4;
		const x = p % width;
		const y = (p - x) / width;
		const key = data[i] >> 4 << 8 | data[i + 1] >> 4 << 4 | data[i + 2] >> 4;
		const bin = bins.get(key) ?? { sum: [0, 0, 0], count: 0, sides: [0, 0, 0, 0] };
		bins.set(key, bin);
		bin.count++;
		[0, 1, 2].forEach((c) => { bin.sum[c] += data[i + c]; });
		[x === left, x === right, y === top, y === bottom].forEach((is_there, side) => { bin.sides[side] += Number(is_there); });
		on_sides += Number(x === left || x === right || y === top || y === bottom);
		// The pixel beside it, along the edge where that is straight.
		const beside = [p + 1, p + width];
		const q = (y === top || y === bottom ? beside : beside.reverse()).find((q) => q < kinds.length && (q !== p + 1 || x < width - 1) && kinds[q] !== OUTSIDE && data[q * 4 + 3] > 127);
		if (q !== undefined) {
			steps.push(squared(data[i] - data[q * 4], data[i + 1] - data[q * 4 + 1], data[i + 2] - data[q * 4 + 2]));
		}
	}
	steps.sort((a, b) => a - b);
	const sorted = [...bins.values()].sort((a, b) => b.count - a.count).map((bin) => ({ ...bin, color: bin.sum.map((sum) => sum / bin.count) }));
	// The most frequent color, what it goes over to (a gradient), and what is on every side (a pattern). WHY not any color that is
	// frequent: a person whom the lower edge cuts off has a lot of it, too.
	const everywhere = sorted.filter(({ sides }) => sides.every((n) => n > edge.length * 0.02));
	const background = new Set([sorted[0], ...everywhere]);
	for (const { color } of background) { // (a Set also goes through what is added meanwhile)
		for (const bin of sorted) {
			if (bin.count >= edge.length * 0.01 && distance(bin.color, 0, [color]) < 48 ** 2) {
				background.add(bin);
			}
		}
	}
	return {
		edge,
		colors: [...background].map(({ color }) => color),
		is_pattern: everywhere.some(({ color }) => distance(color, 0, [sorted[0].color]) > 48 ** 2),
		most: sorted[0].count / edge.length,
		is_box: on_sides > edge.length * 0.6,
		size: Math.min(right - left, bottom - top) + 1,
		noise: Math.sqrt(steps[Math.floor(steps.length * 0.6)] ?? 0) / FULL,
	};
}

/**
 * Marks the background in `kinds`.
 * @param {ImageData} image
 * @param {Uint8Array} kinds
 * @param {boolean} is_chosen whether its outline was drawn by hand
 * @returns {boolean} whether there is one, and something on it
 */
function find_background(image, kinds, is_chosen) {
	const { data, width, height } = image;
	const size = width * height;
	if (!kinds.includes(OBJECT)) {
		return false; // (an empty layer)
	}
	const { edge, colors, is_pattern, most, is_box, size: across, noise } = look_at_edge(image, kinds);
	// Of any other shape: a piece that was turned or pasted, or an object that was cut out before? A background is in one color all around.
	const is_piece = !is_box && !is_chosen;
	if (is_piece && most < 0.75) {
		return false;
	}
	// An even background: little is like it, and its color follows a shadow or a gradient fast. A noisy one: more, and slowly, for the mean.
	const is_even = noise < 0.015;
	const like = ((is_even ? 0.035 : Math.min(0.12, 0.035 + 1.5 * noise)) * FULL) ** 2;
	const slowness = is_even ? 1 : 3;
	// In 16ths, squared. Only what is clearly background moves the color: the blurred rim of an object would lead the fill into it.
	const limit = like * 256;
	const follow = limit / 5;

	// The front of the fill, a ring that grows when it is full: a pixel, and the background's color there (16 times).
	let room = 1 << 16;
	let pixels = new Int32Array(room);
	let locals = new Int16Array(room * 3);
	let head = 0;
	let count = 0;
	const grow = () => {
		const more = new Int32Array(room * 2);
		const more_locals = new Int16Array(room * 6);
		more.set(pixels.subarray(head));
		more.set(pixels.subarray(0, head), room - head);
		more_locals.set(locals.subarray(head * 3));
		more_locals.set(locals.subarray(0, head * 3), (room - head) * 3);
		[pixels, locals, head, room] = [more, more_locals, 0, room * 2];
	};
	/** @param {number} p @param {number} r @param {number} g @param {number} b */
	const push = (p, r, g, b) => {
		if (count === room) {
			grow();
		}
		const at = head + count & room - 1;
		kinds[p] = BACKGROUND;
		pixels[at] = p;
		locals[at * 3] = r;
		locals[at * 3 + 1] = g;
		locals[at * 3 + 2] = b;
		count++;
	};
	/** @param {number} p @param {number} r @param {number} g @param {number} b */
	const visit = (p, r, g, b) => {
		const i = p * 4;
		if (data[i + 3] <= 8) { // (it has no color)
			push(p, r, g, b);
			return;
		}
		const dr = data[i] * 16 - r;
		const dg = data[i + 1] * 16 - g;
		const db = data[i + 2] * 16 - b;
		const d = squared(dr, dg, db);
		if (d <= follow) {
			push(p, r + (dr >> slowness), g + (dg >> slowness), b + (db >> slowness));
		} else if (d <= limit) {
			push(p, r, g, b);
		} else if (is_pattern) {
			start(p, like);
		}
	};
	const spread = () => {
		while (count) {
			const p = pixels[head];
			const r = locals[head * 3];
			const g = locals[head * 3 + 1];
			const b = locals[head * 3 + 2];
			head = head + 1 & room - 1;
			count--;
			const x = p % width;
			if (x > 0 && kinds[p - 1] === OBJECT) visit(p - 1, r, g, b);
			if (x < width - 1 && kinds[p + 1] === OBJECT) visit(p + 1, r, g, b);
			if (p >= width && kinds[p - width] === OBJECT) visit(p - width, r, g, b);
			if (p < size - width && kinds[p + width] === OBJECT) visit(p + width, r, g, b);
		}
	};
	/** @param {number} p @param {number} most */
	const start = (p, most) => {
		const i = p * 4;
		if (kinds[p] === OBJECT && distance(data, i, colors) <= most) {
			push(p, data[i] * 16, data[i + 1] * 16, data[i + 2] * 16);
		}
	};
	for (const p of edge) {
		start(p, like);
	}
	// A busy picture has no color of the edge.
	if (count < edge.length * 0.3) {
		return false;
	}
	spread();
	// Only a thin layer of it: the outline of a drawing that was cut out before.
	if (is_piece && kinds.reduce((sum, kind) => sum + Number(kind === BACKGROUND), 0) < edge.length * across * 0.04) {
		return false;
	}
	if (is_even) {
		for (const p of find_holes(image, kinds, colors)) {
			start(p, SAME);
			spread();
		}
	} else { // (in a photo the same color says nothing)
		drop_specks(kinds, width);
	}
	return kinds.includes(OBJECT);
}

/** Grains of a noisy background that the fill went around. @param {Uint8Array} kinds @param {number} width */
function drop_specks(kinds, width) {
	const SEEN = 5;
	for (let first = 0; first < kinds.length; first++) {
		if (kinds[first] !== OBJECT) {
			continue;
		}
		const speck = [first];
		kinds[first] = SEEN;
		for (let i = 0; i < speck.length; i++) {
			const p = speck[i];
			const x = p % width;
			for (const q of [x > 0 ? p - 1 : p, x < width - 1 ? p + 1 : p, p - width, p + width]) {
				if (kinds[q] === OBJECT) {
					kinds[q] = SEEN;
					speck.push(q);
				}
			}
		}
		if (speck.length < 30) {
			for (const p of speck) {
				kinds[p] = BACKGROUND;
			}
		}
	}
	for (let p = 0; p < kinds.length; p++) {
		if (kinds[p] === SEEN) {
			kinds[p] = OBJECT;
		}
	}
}

/** To the nearest of the colors, squared. @param {ArrayLike<number>} data @param {number} i @param {number[][]} colors */
function distance(data, i, colors) {
	let least = Infinity;
	for (let k = 0; k < colors.length; k++) { // (for every pixel: no iterator)
		const color = colors[k];
		least = Math.min(least, squared(data[i] - color[0], data[i + 1] - color[1], data[i + 2] - color[2]));
	}
	return least;
}

/**
 * @typedef {object} Part what is closed in and of the background's color
 * @property {number} clearest the pixel that is most like the background
 * @property {number} area
 * @property {number} rim how many sides of its pixels are at something else
 * @property {Map<number, number>} touches how many of those are at which shape
 */
/**
 * Closed parts in the background's color: a hole (in an "o", a ring) or a white part of the object (a page, an eye)? Nothing in
 * the part itself says which; the shape around it does. The numbers were measured (D-105).
 * @param {ImageData} image
 * @param {Uint8Array} kinds
 * @param {number[][]} colors
 * @returns {number[]} a pixel of each hole, in the clearest color: at its soft rim the fill would not get away
 */
function find_holes({ data, width, height }, kinds, colors) {
	const size = width * height;
	const [[br, bg, bb]] = colors;
	/** Above 0: a closed part. Below: a shape. @type {Int32Array | undefined} */
	let labels;
		/** @type {Part[]} */
	const parts = [];
	/** @type {number[]} */
	const stack = [];
	for (let first = 0; first < size; first++) {
		if (kinds[first] !== OBJECT || labels?.[first] || distance(data, first * 4, colors) > SAME) {
			continue;
		}
		const map = labels ??= new Int32Array(size);
		/** @type {Part} */
		const part = { clearest: first, area: 0, rim: 0, touches: new Map() };
		const id = parts.push(part);
		let least = Infinity;
		/** @param {number} q */
		const visit = (q) => {
			if (map[q] === id) {
				return;
			}
			if (kinds[q] === OBJECT && distance(data, q * 4, colors) <= SAME) {
				map[q] = id;
				stack.push(q);
			} else {
				part.rim++;
			}
		};
		map[first] = id;
		stack.push(first);
		while (stack.length) {
			const p = /** @type {number} */ (stack.pop());
			const x = p % width;
			const d = distance(data, p * 4, colors);
			if (d < least) {
				least = d;
				part.clearest = p;
			}
			part.area++;
			if (x > 0) visit(p - 1);
			if (x < width - 1) visit(p + 1);
			if (p >= width) visit(p - width);
			if (p < size - width) visit(p + width);
		}
	}
	if (!labels) {
		return [];
	}
	/** On a gradient the color is another one in each place: what the background beside the part has, the nearer the more. */
	const colors_beside = parts.map(({ clearest: p }) => {
		const sums = [0, 0, 0, 0];
		for (const step of [-1, 1, -width, width]) {
			let q = p;
			let far = 0;
			while (kinds[q] === OBJECT && (Math.abs(step) > 1 || q % width !== (step < 0 ? 0 : width - 1))) {
				q += step;
				far++;
			}
			if (kinds[q] === BACKGROUND) {
				[0, 1, 2].forEach((c) => { sums[c] += data[q * 4 + c] / far; });
				sums[3] += 1 / far;
			}
		}
		return sums.slice(0, 3).map((sum) => sum / sums[3]);
	});
	const is_same = parts.map(({ clearest }, i) => distance(data, clearest * 4, [colors_beside[i]]) <= SAME);
	// Hardly any object has another color than white or black in common with its background.
	const is_plain = colors_beside.map((color, i) => is_same[i] && (Math.min(...color) >= 235 || Math.max(...color) <= 20));
	const holes = parts.filter((_, i) => is_same[i] && !is_plain[i]).map(({ clearest }) => clearest);
	if (!is_plain.includes(true)) {
		return holes;
	}

	const shapes = label_shapes(data, width, height, kinds, labels, parts, [br, bg, bb]);
	// The shape around a part is the largest one it touches; the others are islands in it.
	parts.forEach((part, i) => {
		const [around] = [...part.touches.keys()].map((id) => shapes[id]).sort((a, b) => b.width * b.height - a.width * a.height);
		if (is_plain[i]) {
			around?.parts.push(part);
		}
	});
	/** @param {Shape} shape @param {number} id */
	const is_hollow = (shape, id) => {
		const thickness = 2 * shape.area / shape.rim;
		const largest = shape.parts.reduce((a, b) => (b.area > a.area ? b : a));
		const islands = [...largest.touches.keys()].reduce((sum, other) => sum + (other === id ? 0 : shapes[other].area), 0);
		/** How wide it is inside, with what is in there, in thicknesses of the line around it. */
		const opening = 4 * (largest.area + islands) / /** @type {number} */ (largest.touches.get(id)) / thickness;
		if (!shape.one_ink) {
			// A drawing: it keeps its white, but for the loose ones (glasses, a bicycle, an arm on the hip).
			const covered = shape.parts.reduce((sum, { area }) => sum + area, shape.area) / (shape.width * shape.height);
			return covered < 0.62 && opening > 0.64 && shape.parts.every(({ touches }) => touches.size === 1);
		}
		if (opening > 12.5) {
			return false; // A sheet with a thin outline: a sign, a table, a house drawn with the pencil.
		}
		if (opening > 1.1 || thickness < 0.17 * Math.min(shape.width, shape.height)) {
			return true;
		}
		// A white mark on a badge, or a bold letter? Letters have others beside them.
		// (The shapes are in the order of their tops, so the others of a line are not far in the list.)
		let others = 0;
		for (let i = Math.max(1, id - 500); i < shapes.length && i < id + 500 && others < 2; i++) {
			const other = shapes[i];
			if (i !== id && other.is_open && other.one_ink && other.area > 12 && other.height > shape.height / 2.6 && other.height < shape.height * 2.6 &&
				Math.min(other.top + other.height, shape.top + shape.height) - Math.max(other.top, shape.top) > 0.3 * Math.min(shape.height, other.height)) {
				others++;
			}
		}
		return others > 1;
	};
	const queue = [...shapes.keys()].filter((id) => shapes[id]?.is_open);
	for (const id of queue) {
		if (!shapes[id].parts.length || !is_hollow(shapes[id], id)) {
			continue; // (and what is on a part that stays, stays as it is)
		}
		for (const { clearest, touches } of shapes[id].parts) {
			holes.push(clearest);
			for (const island of touches.keys()) {
				if (!shapes[island].is_open) {
					shapes[island].is_open = true;
					queue.push(island);
				}
			}
		}
	}
	return holes;
}

/**
 * @typedef {object} Shape what is connected and not of the background's color
 * @property {number} area
 * @property {number} rim how many sides of its pixels are at something else
 * @property {number} top
 * @property {number} width
 * @property {number} height
 * @property {boolean} is_open whether the background is beside it
 * @property {boolean} one_ink every pixel is a mix of one color and the background, and away from the rim that color
 * @property {Part[]} parts the closed parts in it
 */
/**
 * @param {Uint8ClampedArray} data
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} kinds
 * @param {Int32Array} labels gets minus the shape's number
 * @param {Part[]} parts get the shapes that they touch
 * @param {number[]} background
 * @returns {Shape[]} from 1
 */
function label_shapes(data, width, height, kinds, labels, parts, [br, bg, bb]) {
	const size = width * height;
	/** @type {Shape[]} */
	const shapes = [];
	/** The ink of each: red, green, blue, weight. @type {number[][]} */
	const inks = [];
	/** @type {number[]} */
	const stack = [];
	for (let first = 0; first < size; first++) {
		if (kinds[first] !== OBJECT || labels[first]) {
			continue;
		}
		const id = Math.max(1, shapes.length);
		let [area, rim, left, right, top, bottom, is_open] = [0, 0, width, 0, height, 0, false];
		let [ink_r, ink_g, ink_b, weight] = [0, 0, 0, 0];
		labels[first] = -id;
		stack.push(first);
		while (stack.length) {
			const p = /** @type {number} */ (stack.pop());
			const x = p % width;
			const y = (p - x) / width;
			area++;
			if (x < left) left = x;
			if (x > right) right = x;
			if (y < top) top = y;
			if (y > bottom) bottom = y;
			const i = p * 4;
			const far = squared(data[i] - br, data[i + 1] - bg, data[i + 2] - bb) ** 2; // The strongest color counts, not the soft rim.
			ink_r += data[i] * far;
			ink_g += data[i + 1] * far;
			ink_b += data[i + 2] * far;
			weight += far;
			for (let dy = y ? -1 : 0; dy <= 1 && y + dy < height; dy++) {
				for (let dx = x ? -1 : 0; dx <= 1 && x + dx < width; dx++) {
					const q = p + dy * width + dx;
					if (kinds[q] === OBJECT && !labels[q]) {
						labels[q] = -id;
						stack.push(q);
					} else if (dx && dy) {
						continue;
					} else if (kinds[q] !== OBJECT) {
						rim++;
						is_open = true;
					} else if (labels[q] > 0) {
						rim++;
						const { touches } = parts[labels[q] - 1];
						touches.set(id, (touches.get(id) ?? 0) + 1);
					}
				}
			}
		}
		shapes[id] = { area, rim, top, width: right - left + 1, height: bottom - top + 1, is_open, one_ink: false, parts: [] };
		inks[id] = [ink_r / weight - br, ink_g / weight - bg, ink_b / weight - bb];
	}
	const other = new Uint32Array(shapes.length); // pixels off the line between ink and background
	const inner = new Uint32Array(shapes.length); // pixels with only their own around them
	const light = new Uint32Array(shapes.length); // those of them that are not of the full ink
	for (let p = 0; p < size; p++) {
		const own = labels[p];
		if (own >= 0) {
			continue;
		}
		const [vr, vg, vb] = inks[-own];
		const i = p * 4;
		const r = data[i] - br;
		const g = data[i + 1] - bg;
		const b = data[i + 2] - bb;
		const mix = (r * vr + g * vg + b * vb) / squared(vr, vg, vb);
		if (squared(r - mix * vr, g - mix * vg, b - mix * vb) > 40 ** 2) {
			other[-own]++;
		}
		const x = p % width;
		if (x > 0 && x < width - 1 && labels[p - 1] === own && labels[p + 1] === own &&
			labels[p - width] === own && labels[p - width - 1] === own && labels[p - width + 1] === own &&
			labels[p + width] === own && labels[p + width - 1] === own && labels[p + width + 1] === own) {
			inner[-own]++;
			if (mix < 0.75) {
				light[-own]++;
			}
		}
	}
	shapes.forEach((shape, id) => { shape.one_ink = other[id] <= shape.area * 0.1 && light[id] <= inner[id] * 0.02; });
	return shapes;
}

/** The pixels up to 3 away, and how much each counts. */
const AROUND = [-3, -2, -1, 0, 1, 2, 3].flatMap((dy) => [-3, -2, -1, 0, 1, 2, 3].map((dx) => ({ dx, dy, weight: 1 / (dx * dx + dy * dy) }))).filter(({ dx, dy }) => dx || dy);
/** Those up to 2 away, and the pixel itself. */
const NEAR = [{ dx: 0, dy: 0 }, ...AROUND.filter(({ dx, dy }) => Math.abs(dx) < 3 && Math.abs(dy) < 3)];

/**
 * A pixel at the border is a mix of background and object: how much of it is the object becomes its opacity, and it gets the
 * object's own color, so that no halo is left.
 * @param {ImageData} image
 * @param {Uint8Array} kinds
 * @returns {{ pixels: number[], colors: number[] }} those that change, and their red, green, blue and opacity
 */
function soften({ data, width, height }, kinds) {
	const size = width * height;
	/** @type {number[]} */
	const rim = [];
	/** @param {number} p @param {number} kind */
	const is_beside = (p, kind) => {
		const x = p % width;
		return x > 0 && kinds[p - 1] === kind || x < width - 1 && kinds[p + 1] === kind || p >= width && kinds[p - width] === kind || p < size - width && kinds[p + width] === kind;
	};
	for (let p = 0; p < size; p++) {
		if (kinds[p] === OBJECT && is_beside(p, BACKGROUND)) {
			kinds[p] = RIM;
			rim.push(p);
		}
	}
	for (let i = 0, outer = rim.length; i < outer; i++) {
		const p = rim[i];
		const x = p % width;
		for (const q of [x > 0 ? p - 1 : p, x < width - 1 ? p + 1 : p, p >= width ? p - width : p, p < size - width ? p + width : p]) {
			if (kinds[q] === OBJECT) {
				kinds[q] = RIM_INNER;
				rim.push(q);
			}
		}
	}
	const offsets = Int32Array.from(AROUND, ({ dx, dy }) => dy * width + dx);
	const weights = Float64Array.from(AROUND, ({ weight }) => weight);
	/** @type {number[]} */
	const pixels = [];
	/** @type {number[]} */
	const colors = [];
	for (const p of rim) {
		const x = p % width;
		const y = (p - x) / width;
		const is_inside = x > 2 && y > 2 && x < width - 3 && y < height - 3;
		// The background beside it and the object behind it: the mean of what lies within 3 pixels.
		// (Most of the time goes here on a page of text, so it is written for speed.)
		let br = 0, bg = 0, bb = 0, b_weight = 0, fr = 0, fg = 0, fb = 0, f_weight = 0;
		for (let k = 0; k < AROUND.length; k++) {
			if (!is_inside && (x + AROUND[k].dx < 0 || x + AROUND[k].dx >= width || y + AROUND[k].dy < 0 || y + AROUND[k].dy >= height)) {
				continue;
			}
			const q = p + offsets[k];
			const kind = kinds[q];
			if (kind > BACKGROUND) {
				continue;
			}
			const i = q * 4;
			const weight = weights[k];
			if (data[i + 3] <= 8) {
				continue; // (it has no color)
			}
			if (kind === BACKGROUND) {
				br += data[i] * weight; bg += data[i + 1] * weight; bb += data[i + 2] * weight; b_weight += weight;
			} else {
				fr += data[i] * weight; fg += data[i + 1] * weight; fb += data[i + 2] * weight; f_weight += weight;
			}
		}
		if (!b_weight) {
			continue;
		}
		br /= b_weight; bg /= b_weight; bb /= b_weight;
		const i = p * 4;
		const r = data[i] - br;
		const g = data[i + 1] - bg;
		const b = data[i + 2] - bb;
		let part = 1;
		if (f_weight) {
			fr /= f_weight; fg /= f_weight; fb /= f_weight;
			const length = squared(fr - br, fg - bg, fb - bb);
			if (length >= 100) {
				part = (r * (fr - br) + g * (fg - bg) + b * (fb - bb)) / length;
				if (squared(r - part * (fr - br), g - part * (fg - bg), b - part * (fb - bb)) > 40 ** 2) {
					part = 1; // Off the line between the two: a color of its own (a thin outline), not a mix.
				}
			}
		} else {
			// A line too thin to have an inside: the strongest color near it is its own.
			let best = 1;
			for (let k = 0; k < NEAR.length; k++) {
				const { dx, dy } = NEAR[k];
				if (!is_inside && (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height)) {
					continue;
				}
				const q = p + dy * width + dx;
				if (kinds[q] === BACKGROUND || kinds[q] === OUTSIDE) {
					continue;
				}
				const d = squared(data[q * 4] - br, data[q * 4 + 1] - bg, data[q * 4 + 2] - bb);
				if (d > best) {
					best = d;
					fr = data[q * 4]; fg = data[q * 4 + 1]; fb = data[q * 4 + 2];
				}
			}
			part = Math.sqrt(squared(r, g, b) / best);
		}
		if (part > 0.97) {
			continue;
		}
		part = Math.max(0, part);
		pixels.push(p);
		// What the pixel is without the background: pixel = part * own + (1 - part) * background.
		if (part > 0.1) {
			colors.push(br + r / part, bg + g / part, bb + b / part, part * data[i + 3]);
		} else {
			colors.push(fr, fg, fb, part * data[i + 3]);
		}
	}
	return { pixels, colors };
}

/**
 * What is not of the picture: everything outside of a free-form selection, and what is see-through from the edge on.
 * @param {ImageData} image
 * @param {PixelCanvas | null} shape
 */
function mark_outside({ data, width, height }, shape) {
	const kinds = new Uint8Array(width * height);
	const mask = shape?.ctx.getImageData(0, 0, width, height).data;
	/** @type {number[]} */
	const stack = [];
	/** @param {number} p */
	const visit = (p) => {
		if (kinds[p] === OBJECT && data[p * 4 + 3] <= 8) {
			kinds[p] = OUTSIDE;
			stack.push(p);
		}
	};
	if (mask) {
		for (let p = 0; p < kinds.length; p++) {
			if (mask[p * 4 + 3] === 0) { // (a pixel that the outline goes through is inside)
				kinds[p] = OUTSIDE;
				stack.push(p);
			}
		}
	}
	for (let x = 0; x < width; x++) {
		visit(x);
		visit(kinds.length - 1 - x);
	}
	for (let y = 0; y < height; y++) {
		visit(y * width);
		visit(y * width + width - 1);
	}
	while (stack.length) {
		const p = /** @type {number} */ (stack.pop());
		const x = p % width;
		if (x > 0) visit(p - 1);
		if (x < width - 1) visit(p + 1);
		if (p >= width) visit(p - width);
		if (p < kinds.length - width) visit(p + width);
	}
	return kinds;
}

/**
 * @param {PixelCanvas} canvas stays as it is
 * @param {PixelCanvas | null} shape opaque where it counts; null: everywhere
 * @returns {((ctx: PixelContext) => void) | null} cuts it out; null: no background found
 */
export function find_cut(canvas, shape) {
	const { width, height } = canvas;
	const image = canvas.ctx.getImageData(0, 0, width, height);
	const kinds = mark_outside(image, shape);
	if (!find_background(image, kinds, Boolean(shape))) {
		return null;
	}
	const { pixels, colors } = soften(image, kinds);
	return (ctx) => {
		// WHY a mask and not the pixels themselves: those that were read have Brave's noise in them (D-035).
		const { data } = image;
		data.fill(0);
		for (let p = 0; p < kinds.length; p++) {
			if (kinds[p] === BACKGROUND || kinds[p] === OUTSIDE) { // (outside: a trace of the lasso's soft edge at most)
				data[p * 4 + 3] = 255;
			}
		}
		for (const p of pixels) {
			data[p * 4 + 3] = 255;
		}
		const mask = make_canvas(width, height);
		mask.ctx.putImageData(image, 0, 0);
		ctx.save();
		ctx.globalCompositeOperation = "destination-out";
		ctx.drawImage(mask, 0, 0);
		data.fill(0);
		pixels.forEach((p, i) => { data.set([colors[i * 4], colors[i * 4 + 1], colors[i * 4 + 2], colors[i * 4 + 3]], p * 4); });
		mask.ctx.putImageData(image, 0, 0);
		ctx.globalCompositeOperation = "source-over";
		ctx.drawImage(mask, 0, 0);
		ctx.restore();
		free_canvas(mask);
	};
}

/** Of a free-form selection, whose pixels cannot say it: some may be see-through already. @param {SelectionOutline} outline @param {PixelCanvas} canvas */
function shape_from(outline, { width, height }) {
	const shape = make_canvas(width, height);
	shape.ctx.scale(width / outline.width, height / outline.height);
	shape.ctx.beginPath();
	outline.points.forEach(({ x, y }) => { shape.ctx.lineTo(x, y); });
	shape.ctx.fill();
	return shape;
}

/** The layer that a step cut out: choosing another one is no step. @type {WeakMap<HistoryNode, number>} */
const cut_layers = new WeakMap();

/** Of the selection, or without one of the active layer. */
export async function remove_background() {
	// (Up to a second for a big photo, longer for a big page of text. The cursor is there after a frame.)
	document.documentElement.classList.add("just-busy");
	await new Promise((done) => { requestAnimationFrame(() => { setTimeout(done); }); });
	try {
		remove_now();
	} finally {
		document.documentElement.classList.remove("just-busy");
	}
}
function remove_now() {
	const layers = get_layers();
	if (pointer_active || layers?.list[layers.active].hidden) {
		return; // (a stroke that began while this was loading; a picture that nobody sees)
	}
	if (!selection) {
		deselect(); // (an open shape or text is drawn on the picture first)
		cancel();
		const late_text = get_late_text();
		if (late_text) {
			late_text.then(remove_now);
			return;
		}
	}
	const name = localize("Remove background");
	// (Twice in a row: the color around an object that was just cut out is its own.)
	const active = layers?.active ?? 0;
	const is_done = [name, `${name} (${localize("Selection")})`].includes(current_history_node.name) && (cut_layers.get(current_history_node) ?? active) === active;
	const shape = !is_done && selection?.outline ? shape_from(selection.outline, selection.source_canvas) : null;
	const cut = is_done ? null : find_cut(selection ? selection.source_canvas : main_canvas, shape);
	if (shape) {
		free_canvas(shape);
	}
	if (!cut) {
		showMessageBox({ message: localize("There is no plain background to remove here.") });
		return;
	}
	const meta = { name, icon: "p_blank.png" };
	if (selection) {
		apply_image_transformation(meta, (original_canvas, _original_ctx, _new_canvas, new_ctx) => {
			new_ctx.drawImage(original_canvas, 0, 0);
			cut(new_ctx);
		}, (outline) => outline);
		return;
	}
	undoable(meta, () => { cut(main_ctx); });
	cut_layers.set(current_history_node, active);
	if (!transparency) {
		transparency = current_history_node.transparency = true;
	}
}
