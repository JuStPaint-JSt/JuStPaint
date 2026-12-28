// @ts-check
/* global fill_color, localize, monochrome, stroke_color, stroke_size */
// How the Just UI draws shapes, and those of Windows 11 Paint that Windows 98 did not have (D-077).
// These are tools like the engine's (tools.js), but not in its list: the Win98 Tool Box shows that one.
// The engine's own shapes keep their drawing for the Win98 UI and get this one in Just (D-080 Am. 2).
import { get_tool_by_id } from "../functions.js";
import { free_canvas, get_rgba_from_color, make_canvas, turn } from "../helpers.js";
import { get_ui_family } from "../theme.js";
import { TOOL_CURVE, TOOL_ELLIPSE, TOOL_LINE, TOOL_POLYGON, TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, set_up_tool } from "../tools.js";
import { row_inside } from "./just-brush.js";
import { shape_textures } from "./just-ribbon.js";
import { close_open_shape } from "./just-open-shape.js";

/**
 * The outlines in a box of 100 x 100, measured in Windows 11 Paint. SVG paths, so that the
 * toolbar can show them as they are; get_lines() knows M, L, C and Z. Each starts where Paint's
 * does and goes around the same way: some textures begin and end there (D-080 Am. 1).
 * @type {Record<string, string>}
 */
const SHAPE_PATHS = {
	"Triangle": "M50,0 100,100 0,100Z",
	"Right triangle": "M0,0 100,100 0,100Z",
	"Diamond": "M50,0 100,50 50,100 0,50Z",
	"Pentagon": "M50,0 0,38 19,100 81,100 100,38Z",
	"Hexagon": "M50,0 0,25 0,75 50,100 100,75 100,25Z",
	"Right arrow": "M50,0 50,25 0,25 0,75 50,75 50,100 100,50Z",
	"Left arrow": "M0,50 50,100 50,75 100,75 100,25 50,25 50,0Z",
	"Up arrow": "M50,0 0,50 25,50 25,100 75,100 75,50 100,50Z",
	"Down arrow": "M0,50 50,100 100,50 75,50 75,0 25,0 25,50Z",
	"Four-point star": "M0,50 38,38 50,0 62,38 100,50 62,62 50,100 38,62Z",
	"Five-point star": "M50,0 38,38 0,39 30,62 19,100 50,78 81,100 70,62 100,39 62,38Z",
	"Six-point star": "M50,0 68,25 100,25 84,50 100,75 68,75 50,100 32,75 0,75 16,50 0,25 32,25Z",
	"Rounded rectangular callout": "M17,0L83,0C93,0 100,7 100,17L100,71C100,81 93,88 83,88L40,88 28,100 16,88C7,88 0,81 0,71L0,17C0,7 7,0 17,0Z",
	"Oval callout": "M22,100 20,79C7.5,71 0,58 0,44C0,19.7 22.4,0 50,0C77.6,0 100,19.7 100,44C100,68.3 77.6,88 50,88C46.6,88 43.3,87.7 40,87Z",
	// Eleven arcs that go on a little inside each other, and three bubbles. (Each begins on or
	// inside the one before it, or the fill has holes there.)
	"Cloud callout": "M10.4,31C7.4,13.6 23.7,.4 35.5,12.9M33.2,11C37.8,.7 47.8,1.6 51.8,6.8M50.8,9C53.5,.9 62.2,-4.3 69.4,4.8M68.1,6.8C72.3,-2.5 86.3,-3.8 89.6,13.2M89,11C97.5,15.2 101.9,26.9 93.5,35.8M96.7,30.6C104.3,43.2 97.7,58.1 87,59M79.2,45.5C95.1,55.1 83.9,82.6 67.1,72.9M67.8,69C67.1,87.5 44.4,93.2 37.1,74.5M38.1,76.5C31.7,83.9 17,82.4 12.1,71M17.6,69.7C7.5,75.7 -2,60.1 6.2,51M10.1,51.9C-3.9,51.5 -2.7,28.3 10.4,29.4M14.3,86C14.3,78 27.4,78 27.4,86C27.4,94 14.3,94 14.3,86ZM11.1,93.5C11.1,88.8 18.2,88.8 18.2,93.5C18.2,98.2 11.1,98.2 11.1,93.5ZM7.2,97.6C7.2,94.4 13,94.4 13,97.6C13,100.8 7.2,100.8 7.2,97.6Z",
	"Heart": "M50,100C20,84.5 0,55 0,29.3C0,-5 36.7,-12.7 50,26C63.3,-12.7 100,-5 100,29.3C100,55 80,84.5 50,100Z",
	"Lightning": "M39,0 59,28 52,32 76,55 68,59 100,100 47,69 56,64 24,45 35,39 0,19Z",
};

/** @typedef {[x: number, y: number]} Point */
/** @typedef {{ x: number, y: number, dx: number, dy: number, length: number }} Edge */
/** The pixels to paint in each row of the picture, from ... to (without it). @typedef {Map<number, [from: number, to: number][]>} Rows */

/** @param {Point[]} points */
const length_of = (points) => points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0);

/**
 * The lines of a path in a box of the picture, with the curves as many short ones.
 * @param {string} path
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @returns {Point[][]}
 */
function get_lines(path, x, y, width, height) {
	/** @type {Point[][]} */
	const lines = [];
	for (const [, command, list] of path.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
		const points = (list.match(/[^ ]+/g) ?? []).map((point) => {
			const [px, py] = point.split(",").map(Number);
			// (Multiplied first: 3.5 / 100 * 100 is a little more than 3.5, which is another pixel.)
			return /** @type {Point} */ ([x + px * width / 100, y + py * height / 100]);
		});
		if (command === "M") {
			lines.push([]);
		}
		const line = lines[lines.length - 1];
		if (command === "Z") {
			line.push(line[0]);
		} else if (command === "C") {
			for (let i = 0; i < points.length; i += 3) {
				const curve = [line[line.length - 1], ...points.slice(i, i + 3)];
				// (Never more than a third of a pixel away from the curve.)
				const steps = Math.ceil(Math.sqrt(length_of(curve))) + 1;
				for (let step = 1; step <= steps; step++) {
					const t = step / steps;
					const shares = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3];
					const at = (/** @type {0 | 1} */ axis) => shares.reduce((sum, share, k) => sum + share * curve[k][axis], 0);
					line.push([at(0), at(1)]);
				}
			}
		} else {
			line.push(...points);
		}
	}
	return lines;
}

/** @param {Point} from @param {Point} to @returns {Edge} */
const edge_between = ([x, y], [x2, y2]) => ({ x, y, dx: x2 - x, dy: y2 - y, length: Math.hypot(x2 - x, y2 - y) });

/**
 * What a row has so far.
 * @template T
 * @param {Map<number, T[]>} rows
 * @param {number} row
 * @returns {T[]}
 */
function in_row(rows, row) {
	let list = rows.get(row);
	if (!list) {
		list = [];
		rows.set(row, list);
	}
	return list;
}

/**
 * The pixels (their middles) inside the lines. Those without an end of their own (the cloud's
 * arcs) go on in the next one.
 * @param {Point[][]} lines
 */
function fill_rows(lines) {
	/** Where a row meets an edge, and whether that one goes down (1) or up (-1). @type {Map<number, [number, number][]>} */
	const crossings = new Map();
	const is_closed = (/** @type {Point[]} */ line) => line[0] === line[line.length - 1];
	for (const line of [lines.filter((line) => !is_closed(line)).flat(), ...lines.filter(is_closed)]) {
		line.forEach((point, i) => {
			const next = line[(i + 1) % line.length];
			const { x, y, dx, dy } = edge_between(point, next);
			// (WHY not y + dy: it can differ from where the next edge begins in the last digit, and a
			// row that goes through there would get one of the two, not both or none.)
			const end = Math.max(y, next[1]) - 0.5;
			for (let row = Math.ceil(Math.min(y, next[1]) - 0.5); row < end; row++) {
				in_row(crossings, row).push([x + (row + 0.5 - y) * dx / dy, Math.sign(dy)]);
			}
		});
	}
	/** @type {Rows} */
	const rows = new Map();
	for (const [row, edges] of crossings) {
		edges.sort(([a], [b]) => a - b);
		let winding = 0;
		edges.forEach(([x, direction], i) => {
			winding += direction;
			if (winding !== 0) {
				in_row(rows, row).push([Math.ceil(x - 0.5), Math.ceil(edges[i + 1][0] - 0.5)]);
			}
		});
	}
	return rows;
}

/**
 * The pixels of an outline: within half its size of the lines, so the corners are round, as in
 * Windows 11 Paint; at 1 px one pixel per column of a flat line, or row of a steep one.
 * @param {Point[][]} lines
 * @param {number} size
 */
function outline_rows(lines, size) {
	/** @type {Rows} */
	const rows = new Map();
	const add = (/** @type {number} */ row, /** @type {number} */ from, /** @type {number} */ to) => {
		const spans = in_row(rows, row);
		const last = spans[spans.length - 1];
		// (Pieces of a curve that follow each other: one span, or a thick outline has too many.)
		if (last && from <= last[1] && to >= last[0]) {
			last[0] = Math.min(last[0], from);
			last[1] = Math.max(last[1], to);
		} else {
			spans.push([from, to]);
		}
	};
	for (const line of lines) {
		let last_heading = "";
		for (let i = 1; i < line.length; i++) {
			const edge = edge_between(line[i - 1], line[i]);
			const { x, y, dx, dy } = edge;
			if (size > 1) {
				const both_ways = [edge, edge_between(line[i], line[i - 1])];
				// (An edge that goes exactly through the middle of pixels: they count at the upper left, not at
				// the lower right, or 8 px would be 9. The tiny number: not for a rounding error to decide.)
				const end = Math.max(y, y + dy) + size / 2 - 0.5 - 1e-6;
				for (let row = Math.ceil(Math.min(y, y + dy) - size / 2 - 0.5 - 1e-6); row < end; row++) {
					const { left, right } = row_inside(both_ways, size / 2, row + 0.5);
					const [from, to] = [Math.ceil(left - 0.5 - 1e-6), Math.ceil(right - 0.5 - 1e-6)];
					if (from < to) {
						add(row, from, to);
					}
				}
				continue;
			}
			const steep = Math.abs(dy) > Math.abs(dx);
			const [start, length, other, slope] = steep ? [y, dy, x, dx / dy] : [x, dx, y, dy / dx];
			const add_pixel = (/** @type {number} */ along, /** @type {number} */ across) => {
				const [column, row] = (steep ? [across, along] : [along, across]).map(Math.floor);
				add(row, column, column + 1);
			};
			// (Where a line turns, neither of the two may meet the middle of the corner's pixel.)
			const heading = `${steep} ${Math.sign(length)}`;
			if (heading !== last_heading) {
				add_pixel(start, other);
				last_heading = heading;
			}
			const end = Math.max(start, start + length);
			for (let at = Math.ceil(Math.min(start, start + length) - 0.5) + 0.5; at <= end; at++) {
				add_pixel(at, other + ((at - start) * slope || 0)); // (a shape 1 px wide has lines of no length)
			}
		}
	}
	return rows;
}

/**
 * WHY rows of whole pixels: no pixel of Windows 11 Paint's shapes is half covered, and a canvas
 * cannot draw lines without that.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Rows} rows
 */
function paint_rows(ctx, rows) {
	for (const [row, spans] of rows) {
		spans.sort(([a], [b]) => a - b);
		let [left, right] = spans[0];
		for (const [from, to] of spans) {
			if (from > right) {
				ctx.fillRect(left, row, right - left, 1);
				left = from;
			}
			right = Math.max(right, to);
		}
		ctx.fillRect(left, row, right - left, 1);
	}
}

// #region Outlines and fills with a texture (D-080)
/** just-shape-textures.js: only once a texture is chosen. @type {typeof import("./just-shape-textures.js") | null} */
let textures = null;
async function load_shape_textures() {
	textures ??= await import("./just-shape-textures.js");
}
/** The pointer will go over the Fill list, and show each of them on a shape. */
async function prepare_fills() {
	await load_shape_textures();
	textures.make_fills_ahead();
}
/** What is in use. (The Win98 UI and the black and white mode have none, as with the brushes, D-078.) */
const get_textures = () => (monochrome || !textures || get_ui_family() !== "just" ? { stroke: "", fill: "" } : shape_textures);

/**
 * Puts a color on a canvas, as much of it as is covered.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import("./just-shape-textures.js").CoverageMap} map
 * @param {string} color
 */
function put_coverage(ctx, { coverage, width, height, tiles }, color) {
	const { TILE } = textures;
	const [r, g, b, a] = get_rgba_from_color(color);
	const colors = Uint32Array.from({ length: 256 }, (_, covered) => Math.round(covered * a / 255) << 24 | b << 16 | g << 8 | r);
	const columns = Math.ceil(width / TILE);
	tiles.forEach((is_painted, tile) => {
		if (!is_painted) {
			return;
		}
		const left = tile % columns * TILE;
		const top = Math.floor(tile / columns) * TILE;
		const image = new ImageData(Math.min(TILE, width - left), Math.min(TILE, height - top));
		const pixels = new Uint32Array(image.data.buffer);
		for (let y = 0, i = 0; y < image.height; y++) {
			for (let from = (top + y) * width + left, to = from + image.width; from < to; from++, i++) {
				pixels[i] = colors[coverage[from]];
			}
		}
		ctx.putImageData(image, left, top);
	});
}
/** The last one, as a shape is drawn again and again while it is open. @type {{ key: string, pattern: CanvasPattern } | null} */
let last_fill = null;
/**
 * @param {CanvasRenderingContext2D} ctx its fillStyle becomes the texture in that color
 * @param {string} texture
 * @param {number} x where the shape begins, and the texture with it
 * @param {number} y
 */
function set_textured_fill(ctx, texture, x, y) {
	const color = String(ctx.fillStyle);
	const key = `${texture} ${color}`;
	if (last_fill?.key !== key) {
		const { FILL_SIZE: size, TILE, get_fill } = textures;
		const canvas = make_canvas(size, size);
		put_coverage(canvas.ctx, { coverage: get_fill(texture), width: size, height: size, tiles: new Uint8Array((size / TILE) ** 2).fill(1) }, color);
		last_fill = { key, pattern: ctx.createPattern(canvas, "repeat") };
	}
	last_fill.pattern.setTransform(new DOMMatrix([1, 0, 0, 1, Math.round(x), Math.round(y)]));
	ctx.fillStyle = last_fill.pattern;
}
/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Point[][]} lines
 * @param {string} texture
 */
function draw_textured_outline(ctx, lines, texture) {
	const all = lines.flat();
	const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
	// (What is outside the picture is left out.)
	const left = Math.max(0, Math.floor(Math.min(...xs) - stroke_size) - 1);
	const top = Math.max(0, Math.floor(Math.min(...ys) - stroke_size) - 1);
	const width = Math.min(ctx.canvas.width, Math.ceil(Math.max(...xs) + stroke_size) + 1) - left;
	const height = Math.min(ctx.canvas.height, Math.ceil(Math.max(...ys) + stroke_size) + 1) - top;
	if (width <= 0 || height <= 0) {
		return;
	}
	const in_map = lines.map((line) => {
		const points = line.map(([x, y]) => ({ x: x - left, y: y - top }));
		if (line[0] === line[line.length - 1]) {
			points[points.length - 1] = points[0]; // (still closed)
		}
		return points;
	});
	const canvas = make_canvas(width, height);
	put_coverage(canvas.ctx, textures.paint_outline(width, height, in_map, texture, stroke_size), String(ctx.strokeStyle));
	ctx.drawImage(canvas, left, top);
	free_canvas(canvas);
}
// #endregion

/**
 * Draws a shape into a box of the picture, never outside of it, or turned around its middle.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} path
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {{ fill?: boolean, stroke?: boolean }} style
 * @param {number} [angle] radians, clockwise
 */
function draw_path(ctx, path, x, y, width, height, { fill, stroke }, angle = 0) {
	// Always upright, whichever corner the drag started from.
	[x, y, width, height] = [Math.min(x, x + width), Math.min(y, y + height), Math.abs(width), Math.abs(height)];
	// (Smaller than its outline is thick: all of it has the outline's color, as the Oval.)
	const all_outline = stroke && Math.min(width, height) < stroke_size;
	const inset = stroke && !all_outline ? stroke_size / 2 : 0;
	// (Paint draws through the middle of the pixels, but for a rectangle, whose sides are whole ones.)
	const middle = inset && path !== RECTANGLE && stroke_size % 2 === 0 ? 0.5 : 0;
	const get_turned_lines = (/** @type {string} */ path, /** @type {number} */ inset) => {
		const lines = get_lines(path, x + inset + middle, y + inset + middle, width - 2 * inset, height - 2 * inset);
		return angle ? turn_lines(lines, { x: x + width / 2, y: y + height / 2 }, angle) : lines;
	};
	const lines = get_turned_lines(path, inset);
	if (all_outline) {
		ctx.save();
		ctx.fillStyle = ctx.strokeStyle;
		paint_rows(ctx, fill_rows(lines));
		ctx.restore();
	} else {
		// (A rectangle's corners stay sharp: what is between two of them, the inner one the other way around.)
		// (Nothing is between the sides of a small one.)
		const has_inside = Math.min(width, height) > 2 * stroke_size;
		const ring = path === RECTANGLE && stroke_size > 1 ? () => [...get_turned_lines(path, 0), ...(has_inside ? get_turned_lines(RECTANGLE_BACKWARD, stroke_size) : [])] : null;
		draw_lines(ctx, lines, { fill, stroke }, x, y, ring);
	}
}
/**
 * The fill, then the outline, each with its texture.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Point[][]} lines
 * @param {{ fill?: boolean, stroke?: boolean }} style
 * @param {number} [x] where the shape begins, and the texture of its fill
 * @param {number} [y]
 * @param {(() => Point[][]) | null} [ring] the area of a solid outline, where it is not the usual one
 */
function draw_lines(ctx, lines, { fill, stroke }, x, y, ring) {
	const { fill: fill_texture, stroke: outline_texture } = get_textures();
	const alpha = ctx.globalAlpha;
	ctx.save();
	if (fill) {
		if (fill_texture === "marker") {
			ctx.globalAlpha = alpha * textures.MARKER;
		} else if (fill_texture) {
			set_textured_fill(ctx, fill_texture, x, y);
		}
		paint_rows(ctx, fill_rows(lines));
		ctx.globalAlpha = alpha;
	}
	if (stroke && outline_texture && outline_texture !== "marker") {
		draw_textured_outline(ctx, lines, outline_texture);
	} else if (stroke) {
		ctx.globalAlpha = outline_texture ? alpha * textures.MARKER : alpha;
		ctx.fillStyle = ctx.strokeStyle;
		paint_rows(ctx, ring ? fill_rows(ring()) : outline_rows(lines, stroke_size));
	}
	ctx.restore();
}

/**
 * @param {Point[][]} lines
 * @param {{ x: number, y: number }} middle
 * @param {number} angle
 * @returns {Point[][]}
 */
const turn_lines = (lines, middle, angle) => lines.map((line) => {
	const turned = line.map(([x, y]) => {
		const point = turn({ x, y }, middle, angle);
		return /** @type {Point} */ ([point.x, point.y]);
	});
	if (line[0] === line[line.length - 1]) {
		turned[turned.length - 1] = turned[0]; // (still closed, see fill_rows)
	}
	return turned;
});

const RECTANGLE = "M0,0 100,0 100,100 0,100Z";
const RECTANGLE_BACKWARD = "M0,0 0,100 100,100 100,0Z";
const OVAL = "M100,50C100,77.6 77.6,100 50,100C22.4,100 0,77.6 0,50C0,22.4 22.4,0 50,0C77.6,0 100,22.4 100,50Z";
/** Paint's corners: 1/6 of the sides. They grow with the box and are stretched with it (D-077 Am. 1). */
const ROUNDED_RECTANGLE = "M0,16.5C0,7.4 7.4,0 16.5,0L82.5,0C91.6,0 99,7.4 99,16.5L99,82.5C99,91.6 91.6,99 82.5,99L16.5,99C7.4,99 0,91.6 0,82.5Z";

/**
 * @param {Tool} tool
 * @param {string} path
 */
const make_turnable = (tool, path) => {
	tool.turned_shape = (ctx, x, y, w, h, angle) => { draw_path(ctx, path, x, y, w, h, tool.$options, angle); };
};
/**
 * Gives a tool of the engine another drawing while Just is shown.
 * @param {Tool} tool
 * @param {"shape" | "draw_points"} method
 * @param {(ctx: CanvasRenderingContext2D, ...args: any[]) => void} draw
 */
const draw_in_just = (tool, method, draw) => {
	const engines = tool[method];
	tool[method] = (/** @type {CanvasRenderingContext2D} */ ctx, /** @type {any[]} */ ...args) => {
		if (get_ui_family() === "just") {
			draw(ctx, ...args);
		} else {
			engines.call(tool, ctx, ...args);
		}
	};
};
for (const [id, path] of /** @type {const} */ ([[TOOL_RECTANGLE, RECTANGLE], [TOOL_ELLIPSE, OVAL], [TOOL_ROUNDED_RECTANGLE, ROUNDED_RECTANGLE]])) {
	const tool = get_tool_by_id(id);
	make_turnable(tool, path);
	draw_in_just(tool, "shape", (ctx, x, y, w, h) => { draw_path(ctx, path, x, y, w, h, tool.$options); });
}

// Lines, curves and polygons go through the middle of their points' pixels.
const middle_of = (/** @type {{ x: number, y: number }} */ { x, y }) => `${x + 0.5},${y + 0.5}`;
draw_in_just(get_tool_by_id(TOOL_LINE), "shape", (ctx, x, y, w, h) => {
	draw_lines(ctx, [[[x + 0.5, y + 0.5], [x + w + 0.5, y + h + 0.5]]], { stroke: true });
});
draw_in_just(get_tool_by_id(TOOL_CURVE), "draw_points", (ctx, [start, end, bend, second_bend]) => {
	// (Bent once, Windows 11 Paint's curve goes as near to the pointer as with two bends in one place.)
	const path = bend ? `C${[bend, second_bend ?? bend, end].map(middle_of).join(" ")}` : ` ${middle_of(end)}`;
	ctx.strokeStyle = stroke_color;
	draw_lines(ctx, get_lines(`M${middle_of(start)}${path}`, 0, 0, 100, 100), { stroke: true });
});
const polygon_tool = get_tool_by_id(TOOL_POLYGON);
draw_in_just(polygon_tool, "draw_points", (ctx, /** @type {{ x: number, y: number }[]} */ points) => {
	ctx.fillStyle = fill_color;
	ctx.strokeStyle = stroke_color;
	const [left, top] = [Math.min(...points.map(({ x }) => x)), Math.min(...points.map(({ y }) => y))];
	draw_lines(ctx, get_lines(`M${points.map(middle_of).join(" ")}Z`, 0, 0, 100, 100), polygon_tool.$options, left, top);
});

/** Shared with the engine's Rectangle, as the toolbar shows one outline and one fill for all shapes. */
const { $options } = get_tool_by_id(TOOL_RECTANGLE);

/** In the order of the toolbar. */
const path_shapes = Object.entries(SHAPE_PATHS).map(([name, path]) => {
	/** @type {Tool} */
	const tool = {
		id: `TOOL_JUST_${name}`,
		name: localize(name),
		help_icon: "p_poly.gif",
		description: "",
		cursor: ["precise", [16, 16], "crosshair"],
		shape(ctx, x, y, w, h) {
			draw_path(ctx, path, x, y, w, h, $options);
		},
		end: close_open_shape,
		$options,
	};
	set_up_tool(tool);
	make_turnable(tool, path);
	return { name, path, tool };
});

export { load_shape_textures, path_shapes, prepare_fills };
