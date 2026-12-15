// @ts-check
/* global magnification, main_canvas */
// Rulers and gridlines of the Just UI (D-037 D7), as in Windows 11 Paint
// (measured from the VM screenshots `captures/reference/just/grid*.png`).
// Display only: drawn on canvases of their own over or beside the canvas
// area, never on the picture. Each is drawn once per frame at most, for
// what is in view, at device pixels (sharp lines at any zoom and screen).
import { el } from "./just-ui.js";

/** The rulers' thickness (CSS px; ~18 in the VM). */
const RULER_SIZE = 18;
/** The smallest distance between two ruler labels (screen px, VM). */
const LABEL_SPACING = 80;
/** Ruler divisions between two labels (VM). */
const DIVISIONS = 10;
/** Grid cells (picture px) below the pixel grid, smallest first (VM). */
const GRID_CELLS = [5, 10, 20, 100];
/** The smallest grid cell (screen px, VM: 10 at 50 %, 100 % and 200 %). */
const GRID_SPACING = 10;
/** From this zoom on, a line between every two picture pixels (VM). */
const PIXEL_GRID_FROM = 4;

/**
 * The picture px between two ruler labels: 1, 2 or 5 x 10^n, at least
 * LABEL_SPACING screen px apart (VM: 500 at 21.5 %, 100 at 100 %, 20 at
 * 400 %, 10 at 800 %).
 * @param {number} scale
 */
const label_step = (scale) => {
	for (let step = 1; ; step *= 10) {
		for (const factor of [1, 2, 5]) {
			if (step * factor * scale >= LABEL_SPACING) {
				return step * factor;
			}
		}
	}
};

/**
 * The grid cell (picture px) at a zoom (VM: 100 at 21.5 %, 20 at 50 %, 10
 * at 100 %, 5 at 200 %, 1 at 400 %).
 * @param {number} scale
 */
const grid_cell = (scale) => {
	if (scale >= PIXEL_GRID_FROM) {
		return 1;
	}
	return GRID_CELLS.find((cell) => cell * scale >= GRID_SPACING) ?? GRID_CELLS[GRID_CELLS.length - 1];
};

/**
 * Sizes a canvas to its element's box at device pixels.
 * @param {HTMLCanvasElement} canvas
 * @param {number} width CSS px
 * @param {number} height
 */
const fit_canvas = (canvas, width, height) => {
	const w = Math.max(1, Math.round(width * window.devicePixelRatio));
	const h = Math.max(1, Math.round(height * window.devicePixelRatio));
	if (canvas.width !== w || canvas.height !== h) {
		canvas.width = w;
		canvas.height = h;
	}
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;
};

/**
 * Builds the rulers and the grid into the canvas area's parent.
 * @param {HTMLElement} app the .jspaint element (its theme colors)
 * @param {HTMLElement} canvas_area
 * @returns {{ elements: HTMLElement[], set: (rulers: boolean, gridlines: boolean) => void, update: () => void }}
 */
function build_guides(app, canvas_area) {
	const container = /** @type {HTMLElement} */ (canvas_area.parentElement);
	const top_ruler = el("canvas", "jspaint-just just-ruler just-ruler-top");
	const left_ruler = el("canvas", "jspaint-just just-ruler just-ruler-left");
	const corner = el("div", "jspaint-just just-ruler-corner");
	const grid = el("canvas", "jspaint-just just-gridlines");
	for (const part of [top_ruler, left_ruler, corner, grid]) {
		part.setAttribute("aria-hidden", "true");
	}
	let rulers_on = false;
	let grid_on = false;
	let queued = false;
	/** @type {CanvasPattern[] | null} [vertical, horizontal] dashes, for one device pixel ratio */
	let dashes = null;
	let dashes_ratio = 0;

	/**
	 * The dashes of a grid line: 2 px gray, 2 px half as strong (VM:
	 * #808080, then 191 on white).
	 * @param {CanvasRenderingContext2D} ctx
	 */
	const make_dashes = (ctx) => {
		const ratio = window.devicePixelRatio;
		if (dashes && dashes_ratio === ratio) {
			return dashes;
		}
		const dash = Math.max(1, Math.round(2 * ratio));
		const tile = document.createElement("canvas");
		tile.width = 1;
		tile.height = 2 * dash;
		const tctx = /** @type {CanvasRenderingContext2D} */ (tile.getContext("2d"));
		tctx.fillStyle = "rgb(128 128 128)";
		tctx.fillRect(0, 0, 1, dash);
		tctx.fillStyle = "rgb(128 128 128 / 0.5)";
		tctx.fillRect(0, dash, 1, dash);
		const vertical = /** @type {CanvasPattern} */ (ctx.createPattern(tile, "repeat"));
		const turned = document.createElement("canvas");
		turned.width = 2 * dash;
		turned.height = 1;
		const rctx = /** @type {CanvasRenderingContext2D} */ (turned.getContext("2d"));
		rctx.rotate(-Math.PI / 2);
		rctx.drawImage(tile, -1, 0);
		const horizontal = /** @type {CanvasPattern} */ (ctx.createPattern(turned, "repeat"));
		dashes = [vertical, horizontal];
		dashes_ratio = ratio;
		return dashes;
	};

	/**
	 * @param {DOMRect} view the canvas area's inside (no scroll bars), client px
	 * @param {DOMRect} picture the picture, client px
	 */
	const draw_grid = (view, picture) => {
		const frame = container.getBoundingClientRect();
		grid.style.left = `${view.left - frame.left - container.clientLeft}px`;
		grid.style.top = `${view.top - frame.top - container.clientTop}px`;
		fit_canvas(grid, view.width, view.height);
		const ctx = /** @type {CanvasRenderingContext2D} */ (grid.getContext("2d"));
		ctx.clearRect(0, 0, grid.width, grid.height);
		const ratio = window.devicePixelRatio;
		const scale = magnification;
		const cell = grid_cell(scale);
		// Picture px <-> device px of this canvas.
		const left = (picture.left - view.left) * ratio;
		const top = (picture.top - view.top) * ratio;
		const step = cell * scale * ratio;
		// Within the picture and the view.
		const x1 = Math.max(0, Math.round(left));
		const y1 = Math.max(0, Math.round(top));
		const x2 = Math.min(grid.width, Math.round(left + main_canvas.width * scale * ratio));
		const y2 = Math.min(grid.height, Math.round(top + main_canvas.height * scale * ratio));
		if (x2 <= x1 || y2 <= y1) {
			return;
		}
		const line = Math.max(1, Math.round(ratio));
		const [vertical, horizontal] = make_dashes(ctx);
		// WHY anchored at the picture: the dashes then move with it when it
		// scrolls, instead of crawling along the lines.
		vertical.setTransform(new DOMMatrix().translate(0, Math.round(top)));
		horizontal.setTransform(new DOMMatrix().translate(Math.round(left), 0));
		ctx.fillStyle = vertical;
		for (let k = Math.max(0, Math.ceil((x1 - left) / step)); ; k++) {
			const x = Math.round(left + k * step);
			if (x >= x2 || k * cell >= main_canvas.width) {
				break;
			}
			ctx.fillRect(x, y1, line, y2 - y1);
		}
		ctx.fillStyle = horizontal;
		for (let k = Math.max(0, Math.ceil((y1 - top) / step)); ; k++) {
			const y = Math.round(top + k * step);
			if (y >= y2 || k * cell >= main_canvas.height) {
				break;
			}
			ctx.fillRect(x1, y, x2 - x1, line);
		}
	};

	/**
	 * One ruler: labels and divisions in picture px, 0 at the picture's edge.
	 * @param {HTMLCanvasElement} canvas
	 * @param {boolean} vertical the left ruler
	 * @param {number} length CSS px
	 * @param {number} origin where the picture starts, CSS px from the ruler's start
	 * @param {CSSStyleDeclaration} style the app's computed style
	 */
	const draw_ruler = (canvas, vertical, length, origin, style) => {
		fit_canvas(canvas, vertical ? RULER_SIZE : length, vertical ? length : RULER_SIZE);
		const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
		const ratio = window.devicePixelRatio;
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		const color = style.getPropertyValue("--just-text-secondary").trim() || "gray";
		ctx.fillStyle = color;
		ctx.font = `11px ${style.getPropertyValue("--just-font").trim() || "sans-serif"}`;
		ctx.textBaseline = "middle";
		const scale = magnification;
		const step = label_step(scale);
		const minor = step / DIVISIONS;
		const one = 1 / ratio; // one device pixel
		/**
		 * A line across the ruler, from its inner edge (next to the picture).
		 * @param {number} at CSS px along the ruler
		 * @param {number} reach CSS px across
		 */
		const tick = (at, reach) => {
			const p = Math.round(at * ratio) / ratio;
			if (vertical) {
				ctx.fillRect(RULER_SIZE - reach, p, reach, one);
			} else {
				ctx.fillRect(p, RULER_SIZE - reach, one, reach);
			}
		};
		// The edge next to the canvas area.
		if (vertical) {
			ctx.fillRect(RULER_SIZE - one, 0, one, length);
		} else {
			ctx.fillRect(0, RULER_SIZE - one, length, one);
		}
		const first = Math.floor(-origin / scale / minor) * minor;
		const last = (length - origin) / scale;
		for (let value = first; value <= last; value += minor) {
			// (Rounded: sums of a fraction would drift off the labels.)
			const v = Math.round(value / minor) * minor;
			const at = origin + v * scale;
			if (Math.round(v / minor) % DIVISIONS !== 0) {
				tick(at, 4);
				continue;
			}
			tick(at, RULER_SIZE);
			const label = String(v);
			if (vertical) {
				// Read bottom to top, below the line (VM).
				ctx.save();
				ctx.translate(RULER_SIZE / 2 - 2, at + 3 + ctx.measureText(label).width);
				ctx.rotate(-Math.PI / 2);
				ctx.fillText(label, 0, 0);
				ctx.restore();
			} else {
				ctx.fillText(label, at + 3, RULER_SIZE / 2 - 2);
			}
		}
	};

	const draw = () => {
		queued = false;
		if (!rulers_on && !grid_on) {
			return;
		}
		const area = canvas_area.getBoundingClientRect();
		// The inside: without the border and the scroll bars.
		const view = new DOMRect(
			area.left + canvas_area.clientLeft,
			area.top + canvas_area.clientTop,
			canvas_area.clientWidth,
			canvas_area.clientHeight,
		);
		const picture = main_canvas.getBoundingClientRect();
		if (grid_on) {
			draw_grid(view, picture);
		}
		if (rulers_on) {
			// (The rulers start after the corner, at the container's inside.)
			const frame = container.getBoundingClientRect();
			const left = frame.left + container.clientLeft + RULER_SIZE;
			const top = frame.top + container.clientTop + RULER_SIZE;
			const style = getComputedStyle(app);
			draw_ruler(top_ruler, false, container.clientWidth - RULER_SIZE, picture.left - left, style);
			draw_ruler(left_ruler, true, container.clientHeight - RULER_SIZE, picture.top - top, style);
		}
	};
	/** Redraws in the next frame (once, however often it is asked for). */
	const update = () => {
		if (!queued && (rulers_on || grid_on)) {
			queued = true;
			requestAnimationFrame(draw);
		}
	};
	canvas_area.addEventListener("scroll", update, { passive: true });

	return {
		elements: [top_ruler, left_ruler, corner, grid],
		set(rulers, gridlines) {
			rulers_on = rulers;
			grid_on = gridlines;
			top_ruler.hidden = left_ruler.hidden = corner.hidden = !rulers;
			grid.hidden = !gridlines;
			// The memory goes with them.
			if (!rulers) {
				fit_canvas(top_ruler, 0, 0);
				fit_canvas(left_ruler, 0, 0);
			}
			if (!gridlines) {
				fit_canvas(grid, 0, 0);
			}
			update();
		},
		update,
	};
}

export { RULER_SIZE, build_guides, grid_cell, label_step };
