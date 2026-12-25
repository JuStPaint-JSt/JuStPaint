// @ts-check
// The brushes of Windows 11 Paint that leave a ribbon with a texture along the way (D-078): Oil
// brush, Crayon, Marker, Natural pencil and Watercolor brush. Like the soft Brush (just-brush.js)
// they write into the coverage of the stroke's mask, a byte per pixel.
//
// The textures are our own, made of noise when a brush is first used: nothing to download, and
// nothing taken from Paint. Tuned to what was measured there: how much they cover on average,
// how much that varies, and how the edges look.

/** @typedef {import("../picture-snapshots.js").PictureBox} Box */
/** @typedef {{ x: number, y: number }} Point */
/** A corner of the ribbon: `u` px along it, `v` from its left side (0) to its right one (1). @typedef {{ x: number, y: number, u: number, v: number }} Corner */
/** @typedef {{ left: Corner, right: Corner }} Section */
/**
 * @typedef {object} Texture
 * @property {Uint8Array[]} levels coverage: ROWS from the left side to the right one, COLUMNS along; then
 *   the same at a half and at a quarter of that
 * @property {Float32Array | null} starts where each row begins, in sizes from the start of the stroke; null: all at once
 * @property {number} fade how far the ribbon goes on after its end, fading out, in sizes
 */

/** The texture is as wide as the ribbon, and repeats after 8 widths. */
const ROWS = 64;
const COLUMNS = 512;
/** The shortest piece of a ribbon (px). WHY not each move of the pointer: it goes by whole pixels, so a step of 1 px has only 8 directions. */
const MIN_STEP = 3;

/** @param {number} t */
const smooth = (t) => {
	const s = Math.max(0, Math.min(1, t));
	return s * s * (3 - 2 * s);
};

/**
 * Random numbers from 0 to 1, the same ones every time (mulberry32, a small generator with a seed).
 * @param {number} seed
 */
const make_random = (seed) => () => {
	seed = seed + 0x6d2b79f5 | 0;
	let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
	t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
	return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
};

/**
 * Smooth noise from 0 to 1, the same every time.
 * @param {number} seed
 * @param {number} along how many spots on the texture's length
 * @param {number} across and on its width
 * @returns {(column: number, row: number) => number}
 */
function make_noise(seed, along, across) {
	const values = Float32Array.from({ length: along * (across + 1) }, make_random(seed));
	return (column, row) => {
		const x = column / COLUMNS * along;
		const y = row / ROWS * across;
		const x1 = Math.floor(x);
		const y1 = Math.floor(y);
		const across_x = smooth(x - x1);
		const across_y = smooth(y - y1);
		const at = (/** @type {number} */ i, /** @type {number} */ j) => values[j * along + i % along];
		const top = at(x1, y1) + (at(x1 + 1, y1) - at(x1, y1)) * across_x;
		const bottom = at(x1, y1 + 1) + (at(x1 + 1, y1 + 1) - at(x1, y1 + 1)) * across_x;
		return top + (bottom - top) * across_y;
	};
}

/**
 * How each texture covers the paper: from 0 to 1, at a column and a row (0 to ROWS).
 * @type {Record<string, { make: () => (column: number, row: number) => number, start?: (v: number, random: number) => number, fade?: number }>}
 */
const RIBBONS = {
	// Flat: 75 %.
	marker: { make: () => () => 0.753 },
	// Lines along the way, some lighter; soft sides. The tip is low on the right side.
	oil: {
		make: () => {
			const broad = make_noise(1, 5, 9);
			const fine = make_noise(2, 9, 26);
			return (column, row) => {
				const side = Math.min(row, ROWS - row) / ROWS;
				return smooth((side + 0.02) / 0.06) * Math.min(0.97, 0.85 + (broad(column, row) * 0.5 + fine(column, row) * 0.5 - 0.5) * 0.55);
			};
		},
		start: (v, random) => (v < 0.65 ? 2.6 * ((0.65 - v) / 0.65) ** 3 : 1.1 * ((v - 0.65) / 0.35) ** 3) + random * 0.2,
		fade: 0.5,
	},
	// Many thin lines, paler; the left side is frayed and leaves a fifth of the width free.
	watercolor: {
		make: () => {
			const broad = make_noise(3, 5, 3);
			const lines = make_noise(4, 11, 50);
			const fringe = make_noise(5, 14, 30);
			return (column, row) => smooth((row / ROWS - 0.2 - (fringe(column, row) - 0.5) * 0.05) / 0.08) *
				(0.54 + row / ROWS * 0.2 + (broad(column, row) - 0.5) * 0.16 + (lines(column, row) - 0.5) * 0.24);
		},
		start: (v, random) => (v < 0.88 ? 6.5 * ((0.88 - v) / 0.88) ** 3.4 : 0.5 * ((v - 0.88) / 0.12) ** 2) + random * 0.18,
		fade: 0.5,
	},
	// Black spots with holes, thinning out to both sides.
	crayon: {
		make: () => {
			const spots = make_noise(6, 72, 9);
			const grain = make_noise(7, 180, 22);
			return (column, row) => {
				const side = Math.min(row, ROWS - row) / ROWS;
				return smooth((spots(column, row) * 0.5 + grain(column, row) * 0.5 + Math.min(1, side / 0.34) * 0.75 - 0.7) / 0.6);
			};
		},
	},
	// Gray grain, a few holes at the sides.
	natural_pencil: {
		make: () => {
			const spots = make_noise(8, 90, 11);
			const grain = make_noise(9, 210, 26);
			return (column, row) => {
				const side = Math.min(row, ROWS - row) / ROWS;
				const value = spots(column, row) * 0.5 + grain(column, row) * 0.5;
				return smooth((side + value * 0.18 - 0.075) / 0.05) * Math.max(0.02, 0.35 + (value - 0.5) * 0.6);
			};
		},
	},
};

/**
 * The mean of each four neighbors. WHY: a narrow ribbon would pick single spots of a texture
 * that is wider than itself, and look like sand.
 * @param {Uint8Array} data
 * @param {number} rows of the result
 * @param {number} columns
 */
const halve = (data, rows, columns) => Uint8Array.from({ length: rows * columns }, (_, i) => {
	const at = Math.floor(i / columns) * 4 * columns + i % columns * 2;
	return (data[at] + data[at + 1] + data[at + 2 * columns] + data[at + 2 * columns + 1] + 2) >> 2;
});

/** @type {Record<string, Texture>} */
const textures = {};
/** @param {string} name @returns {Texture} */
function get_texture(name) {
	if (!textures[name]) {
		const { make, start, fade = 0 } = RIBBONS[name];
		const cover = make();
		const data = new Uint8Array(ROWS * COLUMNS);
		for (let row = 0; row < ROWS; row++) {
			for (let column = 0; column < COLUMNS; column++) {
				data[row * COLUMNS + column] = Math.round(255 * Math.max(0, Math.min(1, cover(column, row + 0.5))));
			}
		}
		// (Two rows are a bristle: they begin together.)
		const bristles = make_noise(10, 1, ROWS / 2);
		const starts = start ? Float32Array.from({ length: ROWS }, (_, row) => {
			const bristle = Math.floor(row / 2);
			return Math.max(0, start((bristle + 0.5) * 2 / ROWS, bristles(0, bristle * 2) - 0.5));
		}) : null;
		const half = halve(data, ROWS / 2, COLUMNS / 2);
		textures[name] = { levels: [data, half, halve(half, ROWS / 4, COLUMNS / 4)], starts, fade };
	}
	return textures[name];
}

/**
 * Where an edge meets the middle of a row. WHY always from its upper end: the triangle on the
 * other side of it must get the same number, to the last digit.
 * @param {Point} a
 * @param {Point} b
 * @param {number} y
 */
function crossing(a, b, y) {
	const [upper, lower] = a.y < b.y || (a.y === b.y && a.x < b.x) ? [a, b] : [b, a];
	return upper.x + (y - upper.y) * (lower.x - upper.x) / (lower.y - upper.y);
}

/**
 * @param {Section} from
 * @param {Section} to
 * @param {number} t from 0 to 1
 * @returns {Section}
 */
function section_between(from, to, t) {
	const between = (/** @type {Corner} */ a, /** @type {Corner} */ b) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, u: a.u + (b.u - a.u) * t, v: a.v });
	return { left: between(from.left, to.left), right: between(from.right, to.right) };
}

/** The stroke that is being drawn. */
class Ribbon {
	/**
	 * @param {string} name
	 * @param {number} size
	 * @param {Point} start
	 */
	constructor(name, size, start) {
		this.texture = get_texture(name);
		this.size = size;
		/** On the middle of the pointer's pixel, an even size on its corner: as the Brush. */
		this.center = size % 2 === 0 ? 0 : 0.5;
		this.at = start;
		this.pointer = start;
		/** Length so far. */
		this.u = 0;
		/** @type {Point | null} */
		this.direction = null;
		/** The end of what is painted. @type {Section | null} */
		this.section = null;
		/** The part painted since the last look. @type {Box | null} */
		this.box = null;
		/** Its whole length, where that is known before: then it thins out toward its end too. */
		this.length = Infinity;
		/** How much longer than a brush's its thin ends are: 2 for an outline, as in Paint. */
		this.taper = 1;
		/** How much the paint adds up where it goes over itself: 1 for a brush, 0 for an outline. */
		this.adds = 1;
	}
	/**
	 * The ribbon's two sides at a point of its way.
	 * @param {Point} point
	 * @returns {Section}
	 */
	section_at({ x, y }) {
		const { center, size, u, direction } = this;
		const across = { x: -direction.y * size / 2, y: direction.x * size / 2 };
		return {
			left: { x: x + center - across.x, y: y + center - across.y, u, v: 0 },
			right: { x: x + center + across.x, y: y + center + across.y, u, v: 1 },
		};
	}
	/**
	 * Turns toward a direction, smoothly.
	 * @param {Point} heading
	 * @param {number} length of the step
	 */
	turn(heading, length) {
		const { x, y } = this.direction;
		const angle = Math.atan2(x * heading.y - y * heading.x, x * heading.x + y * heading.y);
		// WHY a limit: a ribbon that turns faster goes backward on its inner side, over what it
		// has just painted, and leaves dark stripes there.
		const most = 2 * length * Math.max(0.35, Math.cos(angle)) / this.size;
		const turned = Math.max(-most, Math.min(most, angle * (1 - Math.exp(-length * 3 / this.size))));
		const cos = Math.cos(turned);
		const sin = Math.sin(turned);
		this.direction = { x: x * cos - y * sin, y: x * sin + y * cos };
	}
	/**
	 * Goes on to a point.
	 * @param {Uint8Array} coverage
	 * @param {number} width of the mask
	 * @param {number} height
	 * @param {Point} to
	 * @param {number} [shortest] what is nearer waits for the next move
	 */
	move(coverage, width, height, to, shortest = MIN_STEP) {
		this.pointer = to;
		const dx = to.x - this.at.x;
		const dy = to.y - this.at.y;
		const length = Math.hypot(dx, dy);
		if (length === 0 || length < shortest) {
			return;
		}
		const heading = { x: dx / length, y: dy / length };
		const ahead = this.direction ? this.direction.x * heading.x + this.direction.y * heading.y : 0;
		// (A step to the side or back, or the first one, may be a trembling hand: a wide ribbon would
		// paint over itself, or begin at a slant.)
		if (ahead < 0.7 && length < Math.min(this.size / 4, 12) && shortest) {
			return;
		}
		if (ahead < -0.3) {
			this.section = null; // (it turned back: a new piece, or the ribbon would twist around itself)
			this.direction = null;
		}
		// WHY in steps: the ribbon turns in a bend at the corner, not all the way to the next point.
		const steps = Math.ceil(length / Math.max(MIN_STEP, this.size / 5));
		const from = this.at;
		for (let step = 1; step <= steps; step++) {
			if (!this.direction) {
				this.direction = heading;
				this.section = this.section_at(from);
			} else {
				this.turn(heading, length / steps);
			}
			this.u += length / steps;
			this.join(coverage, width, height, this.section_at({ x: from.x + dx * step / steps, y: from.y + dy * step / steps }));
		}
		this.at = to;
	}
	/**
	 * The last bit, up to the pointer, and what fades out after it.
	 * @param {Uint8Array} coverage
	 * @param {number} width
	 * @param {number} height
	 * @returns {boolean} whether there is a stroke at all: not after a click
	 */
	end(coverage, width, height) {
		this.move(coverage, width, height, this.pointer, 0);
		if (!this.direction) {
			return false;
		}
		const past = this.texture.fade * this.size;
		if (past) {
			const end = this.u;
			this.u += past;
			this.join(coverage, width, height, this.section_at({ x: this.at.x + this.direction.x * past, y: this.at.y + this.direction.y * past }), end);
		}
		return true;
	}
	/**
	 * Along a whole line with corners, at once: the outline of a shape (D-080).
	 * @param {Uint8Array} coverage
	 * @param {number} width
	 * @param {number} height
	 * @param {Point[]} points
	 * @param {boolean} is_closed the last point is the first one again
	 * @param {(box: Box) => void} [on_piece] what a piece of it has painted
	 */
	follow(coverage, width, height, points, is_closed, on_piece) {
		const steps = points.slice(1).map((to, i) => {
			const from = points[i];
			const length = Math.hypot(to.x - from.x, to.y - from.y);
			return { x: (to.x - from.x) / length, y: (to.y - from.y) / length, length };
		});
		this.length = steps.reduce((sum, { length }) => sum + length, 0);
		points.forEach((point, i) => {
			const before = steps[i - 1] ?? steps[is_closed ? steps.length - 1 : 0];
			const after = steps[i] ?? steps[is_closed ? 0 : steps.length - 1];
			// At a corner the two sides meet between the two directions. (A sharp one would reach far out.)
			const middle = { x: before.x + after.x, y: before.y + after.y };
			const length = Math.hypot(middle.x, middle.y);
			const { x, y } = length < 1e-6 ? before : { x: middle.x / length, y: middle.y / length };
			const reach = this.size / 2 / Math.max(0.5, x * before.x + y * before.y);
			const { u } = this;
			const section = {
				left: { x: point.x + y * reach, y: point.y - x * reach, u, v: 0 },
				right: { x: point.x - y * reach, y: point.y + x * reach, u, v: 1 },
			};
			if (i === 0) {
				this.section = section;
			} else {
				// (A long side in pieces, for on_piece: of a slanting one the box has much that is empty.)
				const from = this.section;
				const pieces = on_piece ? Math.ceil(steps[i - 1].length / 64) : 1;
				for (let piece = 1; piece <= pieces; piece++) {
					this.join(coverage, width, height, piece === pieces ? section : section_between(from, section, piece / pieces));
					if (this.box) {
						on_piece?.(this.box);
						this.box = null;
					}
				}
			}
			this.u += steps[i]?.length ?? 0;
		});
	}
	/**
	 * Paints from the last section to the next one.
	 * @param {Uint8Array} coverage
	 * @param {number} width
	 * @param {number} height
	 * @param {Section} next
	 * @param {number} [fade_from] from this length on it fades out
	 */
	join(coverage, width, height, next, fade_from = Infinity) {
		const { left, right } = this.section;
		this.fill_triangle(coverage, width, height, [left, right, next.left], fade_from);
		this.fill_triangle(coverage, width, height, [right, next.right, next.left], fade_from);
		this.section = next;
	}
	/**
	 * @param {Uint8Array} coverage
	 * @param {number} width
	 * @param {number} height
	 * @param {Corner[]} corners
	 * @param {number} fade_from
	 */
	fill_triangle(coverage, width, height, corners, fade_from) {
		const [a, b, c] = corners;
		const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
		if (Math.abs(area) < 1e-9) {
			return;
		}
		const { size, length, taper, adds, texture: { levels, starts, fade } } = this;
		// The smallest that is not much narrower than the ribbon.
		const level = size > ROWS * 0.6 ? 0 : size > ROWS * 0.3 ? 1 : 2;
		const data = levels[level];
		const rows = ROWS >> level;
		/** How `u` or `v` changes from pixel to pixel. @param {"u" | "v"} key */
		const slopes = (key) => [
			((b[key] - a[key]) * (c.y - a.y) - (c[key] - a[key]) * (b.y - a.y)) / area,
			((c[key] - a[key]) * (b.x - a.x) - (b[key] - a[key]) * (c.x - a.x)) / area,
		];
		const [u_x, u_y] = slopes("u");
		const [v_x, v_y] = slopes("v");
		const scale = rows / size;
		const y1 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y) - 0.5));
		const y2 = Math.min(height, Math.ceil(Math.max(a.y, b.y, c.y) - 0.5));
		for (let y = y1; y < y2; y++) {
			const middle = y + 0.5;
			let from = Infinity;
			let to = -Infinity;
			for (let i = 0; i < 3; i++) {
				const p = corners[i];
				const q = corners[(i + 1) % 3];
				if (Math.min(p.y, q.y) <= middle && middle < Math.max(p.y, q.y)) {
					const x = crossing(p, q, middle);
					from = Math.min(from, x);
					to = Math.max(to, x);
				}
			}
			const x1 = Math.max(0, Math.ceil(from - 0.5));
			const x2 = Math.min(width, Math.ceil(to - 0.5));
			if (x2 <= x1) {
				continue;
			}
			let u = a.u + (x1 + 0.5 - a.x) * u_x + (middle - a.y) * u_y;
			let v = a.v + (x1 + 0.5 - a.x) * v_x + (middle - a.y) * v_y;
			for (let i = y * width + x1; i < y * width + x2; i++, u += u_x, v += v_x) {
				const place = Math.max(0, Math.min(1, v));
				let value = sample(data, rows, Math.max(0, u * scale - 0.5), Math.max(0, place * rows - 0.5));
				if (starts) {
					const begun = Math.min(u, length - u) / size / taper - starts[Math.min(ROWS - 1, place * ROWS | 0)];
					if (begun < 0.12) {
						value *= Math.max(0, begun / 0.12);
					}
				}
				if (u > fade_from) {
					value *= Math.max(0, 1 - (u - fade_from) / (fade * size));
				}
				const before = coverage[i];
				coverage[i] = adds === 1 ?
					before + Math.round(value * (255 - before) / 255) :
					Math.round(Math.max(value, before) + adds * Math.min(value, before) * (255 - Math.max(value, before)) / 255);
			}
			const { box } = this;
			this.box = box ? { x1: Math.min(box.x1, x1), y1: Math.min(box.y1, y), x2: Math.max(box.x2, x2), y2: Math.max(box.y2, y + 1) } : { x1, y1: y, x2, y2: y + 1 };
		}
	}
}

/**
 * The texture at a place between four of its spots.
 * @param {Uint8Array} data
 * @param {number} rows
 * @param {number} column
 * @param {number} row
 */
function sample(data, rows, column, row) {
	const columns = rows * (COLUMNS / ROWS);
	const x = column | 0;
	const y = Math.min(rows - 1, row | 0);
	const line = y * columns;
	const next_line = Math.min(rows - 1, y + 1) * columns;
	const x1 = x % columns;
	const x2 = (x + 1) % columns;
	const top = data[line + x1] + (data[line + x2] - data[line + x1]) * (column - x);
	const bottom = data[next_line + x1] + (data[next_line + x2] - data[next_line + x1]) * (column - x);
	return top + (bottom - top) * (row - y);
}

/** A fill repeats after this many pixels. */
const FILL_SIZE = 512;
/**
 * The fills of shapes (D-080): short strokes from left to right, one beside the other, as if
 * somebody had painted the shape with that brush. Tuned to Paint's: how much they cover, how
 * much that varies, also from row to row. `apart`: from one stroke to the one under it;
 * `trembles`: how far a stroke is off that; `adds`: see Ribbon; `strength`: of all of it;
 * `least`: what the gaps between the strokes have, from 0 to 255.
 * @type {Record<string, { size: number, apart: number, trembles: number, adds: number, strength: number, least: number }>}
 */
const FILLS = {
	crayon: { size: 13, apart: 8, trembles: 2, adds: 0, strength: 0.91, least: 0 },
	oil: { size: 13, apart: 6, trembles: 4, adds: 0.6, strength: 1, least: 130 },
	natural_pencil: { size: 9, apart: 7, trembles: 4, adds: 1, strength: 1.05, least: 10 },
	watercolor: { size: 11, apart: 4, trembles: 4, adds: 0.3, strength: 0.99, least: 90 },
};
/**
 * How a fill covers the paper: FILL_SIZE x FILL_SIZE, its edges fit each other.
 * @param {string} name
 */
function make_fill(name) {
	const coverage = new Uint8Array(FILL_SIZE * FILL_SIZE);
	if (!FILLS[name]) {
		return coverage.fill(255 * RIBBONS[name].make()(0, 0)); // (the Marker: flat)
	}
	const { size, apart, trembles, adds, strength, least } = FILLS[name];
	const random = make_random(11);
	// (Thin ends lie over the next stroke, straight ones meet it.)
	const over = get_texture(name).starts ? size : 0;
	const lanes = Math.round(FILL_SIZE / apart);
	for (let lane = 0; lane < lanes; lane++) {
		const start = Math.floor(random() * FILL_SIZE);
		for (let x = start; x < start + FILL_SIZE;) {
			const end = x + 45 + 60 * random();
			const y = Math.round(lane * FILL_SIZE / lanes + (random() - 0.5) * 2 * trembles);
			// (What goes over an edge comes in on the other side.)
			for (const left of [x, x - FILL_SIZE]) {
				for (const middle of [y - FILL_SIZE, y, y + FILL_SIZE]) {
					if (middle > -size && middle < FILL_SIZE + size) {
						const ribbon = new Ribbon(name, size, { x: left, y: middle });
						ribbon.adds = adds;
						ribbon.follow(coverage, FILL_SIZE, FILL_SIZE, [{ x: left, y: middle }, { x: left + end - x + over, y: middle }], false);
					}
				}
			}
			x = end;
		}
	}
	return coverage.map((value) => Math.min(255, Math.max(least, value * strength)));
}

/**
 * The outline and the fill that are chosen for all shapes (D-080): a name of RIBBONS, "" for a solid one.
 * @type {{ stroke: string, fill: string }}
 */
const shape_textures = { stroke: "", fill: "" };

export { FILL_SIZE, RIBBONS, Ribbon, make_fill, shape_textures };
