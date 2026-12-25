// @ts-check
/* global localize, stroke_size */
// The shapes of Windows 11 Paint that Windows 98 did not have (D-077). They are tools like the
// engine's (tools.js), but not in its list: the Win98 Tool Box shows that one.
import { get_tool_by_id } from "../functions.js";
import { turn } from "../helpers.js";
import { get_ui_family } from "../theme.js";
import { TOOL_ELLIPSE, TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, set_up_tool } from "../tools.js";
import { row_inside } from "./just-brush.js";
import { close_open_shape } from "./just-open-shape.js";

/**
 * The outlines in a box of 100 x 100, measured in Windows 11 Paint. SVG paths, so that the
 * toolbar can show them as they are; get_lines() knows M, L, C and Z.
 * @type {Record<string, string>}
 */
const SHAPE_PATHS = {
	"Triangle": "M50,0 100,100 0,100Z",
	"Right triangle": "M0,0 100,100 0,100Z",
	"Diamond": "M50,0 100,50 50,100 0,50Z",
	"Pentagon": "M50,0 100,38 81,100 19,100 0,38Z",
	"Hexagon": "M50,0 100,25 100,75 50,100 0,75 0,25Z",
	"Right arrow": "M50,0 100,50 50,100 50,75 0,75 0,25 50,25Z",
	"Left arrow": "M50,0 50,25 100,25 100,75 50,75 50,100 0,50Z",
	"Up arrow": "M50,0 100,50 75,50 75,100 25,100 25,50 0,50Z",
	"Down arrow": "M25,0 75,0 75,50 100,50 50,100 0,50 25,50Z",
	"Four-point star": "M50,0 62,38 100,50 62,62 50,100 38,62 0,50 38,38Z",
	"Five-point star": "M50,0 62,38 100,39 70,62 81,100 50,78 19,100 30,62 0,39 38,38Z",
	"Six-point star": "M50,0 68,25 100,25 84,50 100,75 68,75 50,100 32,75 0,75 16,50 0,25 32,25Z",
	"Rounded rectangular callout": "M28,100 16,88C7,88 0,81 0,71L0,17C0,7 7,0 17,0L83,0C93,0 100,7 100,17L100,71C100,81 93,88 83,88L40,88Z",
	"Oval callout": "M22,100 20,79C7.5,71 0,58 0,44C0,19.7 22.4,0 50,0C77.6,0 100,19.7 100,44C100,68.3 77.6,88 50,88C46.6,88 43.3,87.7 40,87Z",
	// Eleven arcs that go on a little inside each other, and three bubbles. (Each begins on or
	// inside the one before it, or the fill has holes there.)
	"Cloud callout": "M10.4,31C7.4,13.6 23.7,.4 35.5,12.9M33.2,11C37.8,.7 47.8,1.6 51.8,6.8M50.8,9C53.5,.9 62.2,-4.3 69.4,4.8M68.1,6.8C72.3,-2.5 86.3,-3.8 89.6,13.2M89,11C97.5,15.2 101.9,26.9 93.5,35.8M96.7,30.6C104.3,43.2 97.7,58.1 87,59M79.2,45.5C95.1,55.1 83.9,82.6 67.1,72.9M67.8,69C67.1,87.5 44.4,93.2 37.1,74.5M38.1,76.5C31.7,83.9 17,82.4 12.1,71M17.6,69.7C7.5,75.7 -2,60.1 6.2,51M10.1,51.9C-3.9,51.5 -2.7,28.3 10.4,29.4M14.3,86C14.3,78 27.4,78 27.4,86C27.4,94 14.3,94 14.3,86ZM11.1,93.5C11.1,88.8 18.2,88.8 18.2,93.5C18.2,98.2 11.1,98.2 11.1,93.5ZM7.2,97.6C7.2,94.4 13,94.4 13,97.6C13,100.8 7.2,100.8 7.2,97.6Z",
	"Heart": "M50,26C63.3,-12.7 100,-5 100,29.3C100,55 80,84.5 50,100C20,84.5 0,55 0,29.3C0,-5 36.7,-12.7 50,26Z",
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
			return /** @type {Point} */ ([x + px / 100 * width, y + py / 100 * height]);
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
			const { x, y, dx, dy } = edge_between(point, line[(i + 1) % line.length]);
			const end = Math.max(y, y + dy) - 0.5;
			for (let row = Math.ceil(Math.min(y, y + dy) - 0.5); row < end; row++) {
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
				const end = Math.max(y, y + dy) + size / 2 - 0.5;
				for (let row = Math.ceil(Math.min(y, y + dy) - size / 2 - 0.5); row <= end; row++) {
					const { left, right } = row_inside(both_ways, size / 2, row + 0.5);
					if (left <= right) { // (a rounding error can miss the last one)
						add(row, Math.ceil(left - 0.5), Math.floor(right - 0.5) + 1);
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
	// (Smaller than its outline is thick: all of it has the outline's color, as the Oval.)
	const all_outline = stroke && Math.min(width, height) < stroke_size;
	const inset = stroke && !all_outline ? stroke_size / 2 : 0;
	const get_turned_lines = (/** @type {string} */ path, /** @type {number} */ inset) => {
		const lines = get_lines(path, x + inset, y + inset, width - 2 * inset, height - 2 * inset);
		return angle ? turn_lines(lines, { x: x + width / 2, y: y + height / 2 }, angle) : lines;
	};
	const lines = get_turned_lines(path, inset);
	ctx.save();
	if (fill && !all_outline) {
		paint_rows(ctx, fill_rows(lines));
	}
	ctx.fillStyle = ctx.strokeStyle;
	if (all_outline) {
		paint_rows(ctx, fill_rows(lines));
	} else if (stroke && path === RECTANGLE && stroke_size > 1) {
		// (Its corners stay sharp: what is between two rectangles, the inner one the other way around.)
		paint_rows(ctx, fill_rows([...get_turned_lines(path, 0), ...get_turned_lines(RECTANGLE_BACKWARD, stroke_size)]));
	} else if (stroke) {
		paint_rows(ctx, outline_rows(lines, stroke_size));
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

/** Only for what is turned: upright they are the engine's. */
const RECTANGLE = "M0,0 100,0 100,100 0,100Z";
const RECTANGLE_BACKWARD = "M0,0 0,100 100,100 100,0Z";
const OVAL = "M50,0C77.6,0 100,22.4 100,50C100,77.6 77.6,100 50,100C22.4,100 0,77.6 0,50C0,22.4 22.4,0 50,0Z";
/** Paint's corners: 1/6 of the sides. They grow with the box and are stretched with it (D-077 Am. 1). */
const ROUNDED_RECTANGLE = "M16.5,0L82.5,0C91.6,0 99,7.4 99,16.5L99,82.5C99,91.6 91.6,99 82.5,99L16.5,99C7.4,99 0,91.6 0,82.5L0,16.5C0,7.4 7.4,0 16.5,0Z";
const rounded_rectangle = get_tool_by_id(TOOL_ROUNDED_RECTANGLE);
const { shape: win98_rounded_rectangle } = rounded_rectangle;
rounded_rectangle.shape = (ctx, x, y, w, h) => {
	if (get_ui_family() === "just") {
		draw_path(ctx, ROUNDED_RECTANGLE, Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h), rounded_rectangle.$options);
	} else {
		win98_rounded_rectangle.call(rounded_rectangle, ctx, x, y, w, h);
	}
};

/**
 * @param {Tool} tool
 * @param {string} path
 */
const make_turnable = (tool, path) => {
	tool.turned_shape = (ctx, x, y, w, h, angle) => { draw_path(ctx, path, x, y, w, h, tool.$options, angle); };
};
make_turnable(rounded_rectangle, ROUNDED_RECTANGLE);
make_turnable(get_tool_by_id(TOOL_RECTANGLE), RECTANGLE);
make_turnable(get_tool_by_id(TOOL_ELLIPSE), OVAL);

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
		// Always upright, whichever corner the drag starts from.
		shape(ctx, x, y, w, h) {
			draw_path(ctx, path, Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h), $options);
		},
		end: close_open_shape,
		$options,
	};
	set_up_tool(tool);
	make_turnable(tool, path);
	return { name, path, tool };
});

export { path_shapes };
