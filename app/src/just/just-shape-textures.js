// @ts-check
// Outlines and fills of the shapes with a texture, as in Windows 11 Paint (D-080). Loaded when the
// first one is chosen. Like the brushes' (just-ribbon.js) the textures are our own noise, tuned to
// what was measured there: how much they cover, how much that varies, and over which distance.
// Marker has none: it is a solid outline or fill, see-through (MARKER).
import { make_noise, make_random, smooth } from "./just-ribbon.js";

/** @typedef {{ x: number, y: number }} Point */
/** A corner of a piece of the ribbon, and its place in the texture: `u` along, `v` across. @typedef {{ x: number, y: number, u: number, v: number }} Corner */
/** A cut across the ribbon: its middle, half of its width as a vector to its right side, and how far along it is. @typedef {{ x: number, y: number, across_x: number, across_y: number, along: number, is_half_way: boolean }} Section */
/** `data`: coverage from 0 to 255, `rows` from the left side to the right one, `columns` along. @typedef {{ data: Uint8Array, rows: number, columns: number }} Level */
/** What is painted: coverage, a byte per pixel. `tiles`: which squares of TILE px have something. @typedef {{ coverage: Uint8Array, width: number, height: number, tiles: Uint8Array }} CoverageMap */

/** How much of the paper Marker covers. */
const MARKER = 0.753;
/** The side of a tile (px). WHY tiles: most of what is inside the outline of a big shape is empty. */
const TILE = 128;

// #region Outlines
/** The finest level of a texture. (The smallest spot is 6 of its pixels: a wider outline just gets them bigger.) */
const ROWS = 128;
/** A texture that repeats does so after this many widths. */
const REPEAT = 4;

/** From 0 to 1: how far from the nearer side of the ribbon. @param {number} v */
const depth = (v) => Math.min(v, 1 - v) * 2;
/** 0 up to a border, then rising. @param {number} distance past it @param {number} whole where it is 1 */
const over = (distance, whole) => Math.max(0, distance) / whole;

/**
 * Round spots, light and dark, on a map whose edges fit each other: 0 on average, mostly between -2 and 2.
 * WHY not make_noise(): its spots stand in rows and columns, which shows where they are small.
 * @param {number} seed
 * @param {number} width
 * @param {number} height
 * @param {number} radius of the spots, about (px)
 */
function make_spots(seed, width, height, radius) {
	let from = Float32Array.from({ length: width * height }, make_random(seed));
	let to = new Float32Array(width * height);
	// (The mean of the neighbors, three times over: nearly a Gaussian blur.)
	for (let pass = 0; pass < 3; pass++) {
		for (const [length, step, lines, next_line] of [[width, 1, height, width], [height, width, width, 1]]) {
			for (let line = 0; line < lines; line++) {
				const start = line * next_line;
				let sum = 0;
				for (let i = -radius; i <= radius; i++) {
					sum += from[start + (i + length) % length * step];
				}
				for (let i = 0; i < length; i++) {
					to[start + i * step] = sum;
					sum += from[start + (i + radius + 1) % length * step] - from[start + (i - radius + length) % length * step];
				}
			}
			[from, to] = [to, from];
		}
	}
	const mean = from.reduce((sum, value) => sum + value, 0) / from.length;
	const spread = Math.sqrt(from.reduce((sum, value) => sum + (value - mean) ** 2, 0) / from.length);
	return from.map((value) => (value - mean) / spread);
}

/**
 * How much an outline covers, from 0 to 1, at a place along (0 to 1) and across it (0: left, 1: right);
 * `i`: that place on a map of ROWS * REPEAT x ROWS.
 * `stretched`: one picture over the whole length of the outline, else it repeats.
 * @type {Record<string, { stretched?: boolean, make: () => (u: number, v: number, i: number) => number }>}
 */
const OUTLINES = {
	// Black with small holes, a lace of gray at both sides.
	crayon: {
		make: () => {
			const spots = make_spots(21, ROWS * REPEAT, ROWS, 3);
			const broad = make_spots(22, ROWS * REPEAT, ROWS, 7);
			return (_u, v, i) => 1.1 * smooth(0.06 + spots[i] * 0.16 + broad[i] * 0.07 + 0.7 * smooth(depth(v) / 0.62));
		},
	},
	// Even gray grain, a little paler at the very sides.
	natural_pencil: {
		make: () => {
			const spots = make_spots(23, ROWS * REPEAT, ROWS, 2);
			const broad = make_spots(24, ROWS * REPEAT, ROWS, 20);
			return (_u, v, i) => (0.395 + spots[i] * 0.082 + broad[i] * 0.02) * (0.5 + 0.5 * smooth(depth(v) / 0.12));
		},
	},
	// Long lines; both ends round and a little frayed.
	oil: {
		stretched: true,
		make: () => {
			const lines = make_noise(27, 21, 24, 1, 1);
			const bands = make_noise(28, 10, 9, 1, 1);
			const bristles = make_noise(29, 1, 24, 1, 1);
			return (u, v) => {
				const frayed = (bristles(0, v) - 0.5) * 0.012;
				const from_start = u - frayed - 0.006 - 0.11 * over(0.37 - v, 0.37) ** 3 - 0.1 * over(v - 0.85, 0.15) ** 2;
				const from_end = 1 - u + frayed - 0.005 - 0.09 * over(0.25 - v, 0.25) ** 2 - 0.05 * over(v - 0.85, 0.15) ** 2;
				return smooth(Math.min(from_start, from_end) / 0.006) * smooth(depth(v) / 0.03) *
					(0.89 + (lines(u, v) - 0.5) * 0.23 + (bands(u, v) - 0.5) * 0.07);
			};
		},
	},
	// Wet at first, then the brush runs dry: paler, and off to the left.
	watercolor: {
		stretched: true,
		make: () => {
			const lines = make_noise(30, 85, 47, 1, 1);
			const bands = make_noise(31, 11, 10, 1, 1);
			const bristles = make_noise(32, 1, 19, 1, 1);
			const fringe = make_noise(33, 26, 18, 1, 1);
			return (u, v) => {
				const frayed = (bristles(0, v) - 0.5) * 0.02 + (fringe(u, v) - 0.5) * 0.04;
				const from_start = u - 0.3 * frayed - 0.004 - 0.04 * over(0.5 - v, 0.5) ** 2 - 0.09 * over(v - 0.88, 0.12) ** 2;
				const from_end = 1 - u + 0.3 * frayed - 0.002;
				const left = 0.31 - 0.22 * smooth(u / 0.42) + 0.41 * smooth((u - 0.86) / 0.14) + frayed;
				const right = 1.02 - 0.07 * smooth((u - 0.5) / 0.4) + frayed;
				const strength = (0.35 + 0.49 * v) * (1 - 0.46 * smooth((u - 0.44) / 0.6));
				return smooth(Math.min(from_start, from_end) / 0.01) * smooth((v - left) / 0.085) * smooth((right - v) / 0.085) *
					(strength + (lines(u, v) - 0.5) * 0.16 + (bands(u, v) - 0.5) * 0.14);
			};
		},
	},
};

/**
 * The same with half as many rows, and columns: the mean of the neighbors.
 * WHY: an outline narrower than the texture would pick single spots of it, and look like sand.
 * @param {Level} level
 * @param {boolean} along not only across
 * @returns {Level}
 */
function halve({ data, rows, columns }, along) {
	const step = along ? 2 : 1;
	const half = { rows: rows / 2, columns: columns / step, data: new Uint8Array(rows / 2 * columns / step) };
	for (let row = 0, i = 0; row < half.rows; row++) {
		for (let at = 2 * row * columns; at < (2 * row + 1) * columns; at += step, i++) {
			half.data[i] = (data[at] + data[at + step - 1] + data[at + columns] + data[at + columns + step - 1] + 2) >> 2;
		}
	}
	return half;
}

/** From the coarsest to the finest. @type {Record<string, Level[]>} */
const textures = {};
/** @param {string} name of OUTLINES */
function get_levels(name) {
	if (!textures[name]) {
		const { make, stretched = false } = OUTLINES[name];
		const cover = make();
		const columns = ROWS * REPEAT;
		const data = new Uint8Array(ROWS * columns);
		for (let row = 0, i = 0; row < ROWS; row++) {
			for (let column = 0; column < columns; column++, i++) {
				data[i] = Math.round(255 * Math.max(0, Math.min(1, cover(column / columns, (row + 0.5) / ROWS, i))));
			}
		}
		/** @type {Level[]} */
		const levels = [{ data, rows: ROWS, columns }];
		while (levels[0].rows > 4) {
			levels.unshift(halve(levels[0], !stretched));
		}
		textures[name] = levels;
	}
	return textures[name];
}

/** The last one: a shape is drawn again and again while it is open. */
let strip = { key: "", level: /** @type {Level | null} */ (null) };
/**
 * A texture as wide as an outline, a row for each of its pixels. WHY: then a pixel needs only one look into it.
 * Wider outlines than the finest level share one strip: while the Size slider is dragged, a new one for each
 * size took as long as the drawing.
 * @param {string} name
 * @param {number} outline_size
 * @returns {Level}
 */
function get_strip(name, outline_size) {
	const size = outline_size > ROWS ? 2 * ROWS : outline_size;
	const key = `${name} ${size}`;
	if (strip.key !== key) {
		const levels = get_levels(name);
		const { stretched } = OUTLINES[name];
		const from = levels.find(({ rows }) => rows >= size) ?? levels[levels.length - 1];
		const columns = stretched ? from.columns : size * REPEAT;
		const data = new Uint8Array(size * columns);
		/** Where the middle of a pixel is, between two of `most`. @param {number} at @param {number} scale @param {number} most @param {boolean} [around] */
		const between = (at, scale, most, around) => {
			const place = Math.max(0, (at + 0.5) * scale - 0.5);
			const first = Math.min(most - 1, Math.floor(place));
			return [first, first + 1 < most ? first + 1 : around ? 0 : first, place - first];
		};
		const along = Array.from({ length: columns }, (_, column) => between(column, from.columns / columns, from.columns, true));
		for (let row = 0, i = 0; row < size; row++) {
			const [upper, lower, down] = between(row, from.rows / size, from.rows);
			const [top, bottom] = [upper * from.columns, lower * from.columns];
			for (let column = 0; column < columns; column++, i++) {
				const [left, right, share] = along[column];
				const above = from.data[top + left] + (from.data[top + right] - from.data[top + left]) * share;
				const below = from.data[bottom + left] + (from.data[bottom + right] - from.data[bottom + left]) * share;
				data[i] = above + (below - above) * down + 0.5;
			}
		}
		strip = { key, level: { data, rows: size, columns } };
	}
	return strip.level;
}

/** Where a line turns more than this (radians), it has a corner; less is a bend. */
const CORNER = 0.4;
/** Around a corner the ribbon is cut across here, in its widths: before it, then turned half of the way, then all of it. */
const [BEFORE, HALF_WAY, AFTER] = [0.15, 0.16, 0.3];

/**
 * The cuts across a ribbon that follows a line, as Windows 11 Paint turns it.
 * WHY not cut each corner along its middle: the texture would be pulled out toward the tip, the more the wider it is.
 * @param {Point[]} points
 * @param {number} size
 * @param {boolean} is_ring it goes on at its end as at its start
 * @returns {Section[]}
 */
function get_sections(points, size, is_ring) {
	const sides = points.slice(1).map(({ x, y }, i) => {
		const [dx, dy] = [x - points[i].x, y - points[i].y];
		const length = Math.hypot(dx, dy);
		return { x: dx / length, y: dy / length, length };
	});
	/** @type {Section[]} */
	const sections = [];
	let along = 0;
	/**
	 * @param {Point} point
	 * @param {Point} way the direction the cut looks to
	 * @param {Point} side the direction of `off`
	 * @param {number} off from the point
	 */
	const cut = (point, way, side = way, off = 0) => {
		sections.push({ x: point.x + side.x * off, y: point.y + side.y * off, across_x: -way.y * size / 2, across_y: way.x * size / 2, along: along + off, is_half_way: way !== side });
	};
	points.forEach((point, i) => {
		const before = sides[i - 1] ?? (is_ring ? sides[sides.length - 1] : null);
		const after = sides[i] ?? (is_ring ? sides[0] : null);
		if (!before || !after) {
			cut(point, before ?? after);
		} else {
			const angle = Math.atan2(before.x * after.y - before.y * after.x, before.x * after.x + before.y * after.y);
			const [cos, sin] = [Math.cos(angle / 2), Math.sin(angle / 2)];
			const half_way = { x: before.x * cos - before.y * sin, y: before.x * sin + before.y * cos };
			if (Math.abs(angle) < CORNER) {
				cut(point, half_way);
			} else {
				// (Of a short side at most its half, for the corners at both of its ends.)
				const most = after.length / 2 / AFTER;
				const turned = () => { cut(point, after, after, AFTER * Math.min(size, most)); };
				if (i > 0) {
					cut(point, before, before, -Math.min(BEFORE * size, before.length / 2));
					cut(point, half_way, after, HALF_WAY * Math.min(size, most));
				}
				turned();
			}
		}
		along += sides[i]?.length ?? 0;
	});
	return sections;
}

/** The edges of the piece that is painted, up to four: x and y of the upper end, how far to the lower one, and its y. */
const edges = new Float64Array(4 * 5);

/**
 * Paints a piece of the ribbon over what is there. Its corners lie around it in a row; the first three say how the texture lies.
 * @param {CoverageMap} map
 * @param {Level} level
 * @param {Corner[]} corners
 */
function fill_piece({ coverage, width, height, tiles }, { data, rows, columns }, corners) {
	const [a, b, c] = corners;
	const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
	if (area > -1e-9) {
		return; // (nothing, or a piece of the ribbon that is turned over)
	}
	/** How `u` or `v` changes from pixel to pixel. @param {"u" | "v"} key */
	const slopes = (key) => [
		((b[key] - a[key]) * (c.y - a.y) - (c[key] - a[key]) * (b.y - a.y)) / area,
		((c[key] - a[key]) * (b.x - a.x) - (b[key] - a[key]) * (c.x - a.x)) / area,
	];
	const [u_x, u_y] = slopes("u");
	const [v_x, v_y] = slopes("v");
	let [highest, lowest] = [Infinity, -Infinity];
	corners.forEach((p, i) => {
		// WHY always from the upper end: the piece on the other side of the edge must get the same
		// crossings, to the last digit.
		const q = corners[(i + 1) % corners.length];
		const [upper, lower] = p.y < q.y || (p.y === q.y && p.x < q.x) ? [p, q] : [q, p];
		edges.set([upper.x, upper.y, lower.x - upper.x, lower.y - upper.y, lower.y], i * 5);
		highest = Math.min(highest, p.y);
		lowest = Math.max(lowest, p.y);
	});
	const end = corners.length * 5;
	const last = Math.min(height, Math.ceil(lowest - 0.5));
	const tile_columns = Math.ceil(width / TILE);
	for (let y = Math.max(0, Math.ceil(highest - 0.5)); y < last; y++) {
		const middle = y + 0.5;
		let from = Infinity;
		let to = -Infinity;
		// (A piece can be a few pixels wide and hundreds high: this runs as often as the loop below.)
		for (let edge = 0; edge < end; edge += 5) {
			if (middle >= edges[edge + 1] && middle < edges[edge + 4]) {
				const x = edges[edge] + (middle - edges[edge + 1]) * edges[edge + 2] / edges[edge + 3];
				if (x < from) { from = x; }
				if (x > to) { to = x; }
			}
		}
		const x1 = Math.max(0, Math.ceil(from - 0.5));
		const x2 = Math.min(width, Math.ceil(to - 0.5));
		let u = (a.u + (x1 + 0.5 - a.x) * u_x + (middle - a.y) * u_y) % columns;
		let v = a.v + (x1 + 0.5 - a.x) * v_x + (middle - a.y) * v_y;
		for (let i = y * width + x1; i < y * width + x2; i++, u += u_x, v += v_x) {
			if (u < 0) {
				u += columns;
			} else if (u >= columns) {
				u -= columns;
			}
			// Between the two nearest rows: on a slant the sides would have steps. (Along it changes more slowly.)
			const place = v < 0.5 ? 0 : v - 0.5 < rows - 1 ? v - 0.5 : rows - 1;
			const row = place | 0;
			const at = row * columns + (u | 0);
			const paint = place === row ? data[at] : data[at] + (data[at + columns] - data[at]) * (place - row) + 0.5 | 0;
			const before = coverage[i];
			coverage[i] = before ? before + paint - (before * paint + 255 >> 8) : paint;
		}
		for (let x = x1; x < x2; x = (x / TILE | 0) * TILE + TILE) {
			tiles[(y / TILE | 0) * tile_columns + (x / TILE | 0)] = 1;
		}
	}
}

/**
 * Paints the ribbon along its cuts.
 * @param {CoverageMap} map
 * @param {Level} level
 * @param {Section[]} sections
 * @param {number} start how far along the texture the line begins (px)
 * @param {number} scale from picture pixels to the texture's
 */
function fill_ribbon(map, level, sections, start, scale) {
	/** A point of a cut: from its left side (-1) to its right one (1). @param {Section} cut @param {number} at */
	const corner = ({ x, y, across_x, across_y, along }, at) => ({ x: x + across_x * at, y: y + across_y * at, u: (start + along) * scale, v: level.rows * (1 + at) / 2 });
	const turn_between = (/** @type {Section} */ a, /** @type {Section} */ b) => a.across_x * b.across_y - a.across_y * b.across_x;
	for (let i = 1; i < sections.length; i++) {
		const from = sections[i - 1];
		// (A corner is one turn, from the cut before it to the one after it.)
		const last = sections[i].is_half_way && sections[i + 1] ? i + 1 : i;
		const to = sections[last];
		const turn = turn_between(from, to);
		const [dx, dy] = [to.x - from.x, to.y - from.y];
		// Where the two cuts cross each other, on each of them.
		const [on_from, on_to] = [(dx * to.across_y - dy * to.across_x) / turn, (dx * from.across_y - dy * from.across_x) / turn];
		if (turn && Math.abs(on_from) < 1 && Math.abs(on_to) < 1) {
			// A sharp turn: the texture goes around that point. Beyond it the ribbon would go backward.
			const [a, b] = [corner(from, on_from), corner(to, on_to)];
			const middle = { ...a, u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 };
			const outer = turn > 0 ? -1 : 1;
			for (; i <= last; i++) {
				const [one, next] = [corner(sections[i - 1], outer), corner(sections[i], outer)];
				fill_piece(map, level, turn > 0 ? [one, middle, next] : [middle, one, next]);
			}
			i--;
			continue;
		}
		const [left, right, next_left, next_right] = [corner(from, -1), corner(from, 1), corner(sections[i], -1), corner(sections[i], 1)];
		if (turn_between(from, sections[i])) {
			fill_piece(map, level, [left, right, next_left]);
			fill_piece(map, level, [right, next_right, next_left]);
		} else {
			fill_piece(map, level, [left, right, next_right, next_left]);
		}
	}
}

/**
 * Paints the outline of a shape.
 * @param {number} width of the map around it
 * @param {number} height
 * @param {Point[][]} lines in the map; closed if the last point is the first one
 * @param {string} name of OUTLINES
 * @param {number} size
 * @returns {CoverageMap}
 */
function paint_outline(width, height, lines, name, size) {
	const map = { coverage: new Uint8Array(width * height), width, height, tiles: new Uint8Array(Math.ceil(width / TILE) * Math.ceil(height / TILE)) };
	const { stretched = false } = OUTLINES[name];
	const level = get_strip(name, size);
	const all = lines.map((line) => {
		const points = line.filter(({ x, y }, i) => i === 0 || Math.hypot(x - line[i - 1].x, y - line[i - 1].y) > 1e-3);
		// (One with two ends starts and stops at the corner.)
		const is_ring = !stretched && points.length > 2 && line[0] === line[line.length - 1];
		return points.length > 1 ? get_sections(points, size, is_ring) : [];
	});
	const lengths = all.map((sections) => sections[sections.length - 1]?.along ?? 0);
	const total = lengths.reduce((sum, length) => sum + length, 0);
	const scale = stretched ? (level.columns - 0.01) / total : level.rows / size;
	let start = 0;
	all.forEach((sections, line) => {
		fill_ribbon(map, level, sections, start, scale);
		start += lengths[line];
	});
	return map;
}
// #endregion

// #region Fills
/** A fill repeats after this many pixels, as Paint's. */
const FILL_SIZE = 512;

/**
 * The fills are strokes from left to right, one over the other, as if somebody had painted the shape
 * with that brush. `height`: of a stroke; `apart`: from one row of them to the next; `layers`: how many
 * times over; `length`: the shortest, and how much longer they can be; `slant`: how far at most a stroke
 * goes down or up; `least`: what is under all of them; `grain`: the radius of its spots, see make_spots;
 * `stroke`: a new one: how much it covers (0 to 1) at a place along it, in its row; `rows`: those of the
 * stroke, each with a few random numbers of its own.
 * @type {Record<string, { height: number, apart: number, layers: number, length: [number, number], slant: number, least: number, grain?: number,
 *   stroke: (strength: number, length: number, rows: number[][]) => (x: number, row: number, spot: number) => number }>}
 */
const FILLS = {
	// Each begins sharp and thins out in long streaks.
	oil: {
		height: 12,
		apart: 9,
		layers: 3,
		length: [55, 100],
		slant: 0.05,
		least: 0.42,
		stroke: (_strength, length, rows) => (x, row) => {
			const [starts, tone, thins, end] = rows[row];
			const nose = ((row - 6) / 6.5) ** 2 * 4 + starts * 2.5;
			const from = thins * 0.3;
			return x < nose ? 0 : (0.45 + tone * 0.42) * (1 - (1 - end * 0.3) * smooth((x / length - from) / (1 - from))) * (row === 0 || row === 11 ? 0.5 : 1);
		},
	},
	// The same with thinner paint: most of it where a stroke begins.
	watercolor: {
		height: 11,
		apart: 7.5,
		layers: 3,
		length: [45, 95],
		slant: 0.05,
		least: 0.12,
		grain: 1,
		stroke: (strength, length, rows) => (x, row, spot) => {
			const [starts, tone] = rows[row];
			return x < ((row - 5) / 5.5) ** 4 * 2.5 + starts * 1.5 ? 0 :
				(0.24 + strength * 0.2) * (0.6 + tone * 0.8 + spot * 0.08) * (1.35 - 0.35 * smooth((x - 6) / 12) - 0.5 * smooth(x / length)) * (row === 0 || row === 10 ? 0.6 : 1);
		},
	},
	// Bands of grain, pale where two of them do not meet.
	crayon: {
		height: 12,
		apart: 8.8,
		layers: 1,
		length: [35, 95],
		slant: 0,
		least: 0.17,
		grain: 1,
		stroke: (strength) => (_x, row, spot) =>
			(0.72 + strength * 0.28) * smooth(0.13 + spot * 0.26 + 0.66 * smooth(depth((row + 0.5) / 12) / 0.75)),
	},
	natural_pencil: {
		height: 8,
		apart: 7,
		layers: 2,
		length: [35, 95],
		slant: 0,
		least: 0.02,
		grain: 0,
		stroke: (strength, _length, rows) => (_x, row, spot) => (0.15 + strength * 0.12) * (0.75 + rows[row][0] * 0.5 + spot * 0.48),
	},
};

/**
 * How a fill covers the paper: FILL_SIZE x FILL_SIZE, its edges fit each other. In about a hundred steps.
 * @param {string} name of FILLS
 * @returns {Generator<undefined, Uint8Array>}
 */
function* make_fill(name) {
	const { height, apart, layers, length: [shortest, more], slant, least, grain, stroke } = FILLS[name];
	const random = make_random(11);
	const spots = grain === undefined ? null : make_spots(12, FILL_SIZE, FILL_SIZE, grain);
	/** (Bigger spots are looked up in steps: rounder than single pixels, and still sharp.) */
	const step = (grain ?? 0) + 1;
	const cover = new Float32Array(FILL_SIZE * FILL_SIZE).fill(least);
	const lanes = Math.round(FILL_SIZE / apart);
	// (Not one lane after the other: that would look like a roof.)
	const order = Array.from({ length: lanes * layers }, (_, lane) => ({ lane, at: random() })).sort((a, b) => a.at - b.at);
	for (const { lane } of order) {
		const start = Math.floor(random() * FILL_SIZE);
		for (let x = start; x < start + FILL_SIZE;) {
			const length = Math.round(shortest + more * random());
			const top = (lane + random() * 0.7) * FILL_SIZE / lanes;
			const down = (random() - 0.5) * 2 * slant;
			const covers = stroke(random(), length, Array.from({ length: height }, () => [random(), random(), random(), random()]));
			// (Each from another place of the spots.)
			const place = Math.floor(random() * cover.length);
			for (let i = 0; i < length; i++) {
				// (What goes over an edge comes in on the other side.)
				const column = (x + i) % FILL_SIZE;
				const first = Math.floor(top + down * i) + FILL_SIZE;
				for (let row = 0; row < height; row++) {
					const at = (first + row) % FILL_SIZE * FILL_SIZE + column;
					const paint = covers(i, row, spots ? spots[(place + (row * FILL_SIZE + i) * step) % cover.length] : 0);
					if (paint > 0) {
						cover[at] += (1 - cover[at]) * Math.min(1, paint);
					}
				}
			}
			x += length;
		}
		yield;
	}
	return Uint8Array.from(cover, (value) => Math.round(255 * value));
}

/** Each one made, or on its way. @type {Record<string, { fill?: Uint8Array, steps: Generator<undefined, Uint8Array> }>} */
const fills = {};
/**
 * WHY all of them are kept (four, 1 MB in all): making one takes 0.1 to 0.4 s, and in the list the pointer goes over
 * every one, back and forth.
 * @param {string} name of FILLS
 * @param {() => boolean} [has_time] else it is returned unfinished: nothing
 */
function get_fill(name, has_time = () => true) {
	const made = fills[name] ??= { steps: make_fill(name) };
	while (!made.fill && has_time()) {
		made.fill = /** @type {Uint8Array | undefined} */ (made.steps.next().value); // (undefined but for the last step)
	}
	return made.fill;
}
/** Makes them while the browser has nothing to do, those at the top of the list first. */
function make_fills_ahead() {
	// WHY a frame first: while nothing moves the browser may not call an idle callback for seconds.
	requestAnimationFrame(() => {
		requestIdleCallback((deadline) => {
			if (!["crayon", "oil", "natural_pencil", "watercolor"].every((name) => get_fill(name, () => deadline.timeRemaining() > 1))) {
				make_fills_ahead();
			}
		});
	});
}
// #endregion

export { FILL_SIZE, FILLS, MARKER, OUTLINES, TILE, get_fill, make_fills_ahead, paint_outline };
