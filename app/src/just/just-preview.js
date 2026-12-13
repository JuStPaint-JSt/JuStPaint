// @ts-check
/* global $canvas_area, magnification, main_canvas */
// How the Just UI shows the picture below 100 % (D-037), without dropping
// thin lines: at 1 device pixel per picture pixel and above, sharp pixels
// (upstream CSS); from 0.5 to 1 the browser's smooth scaling (CSS
// `image-rendering: auto`); below 0.5 a downscaled copy drawn with
// `imageSmoothingQuality: "high"` over the canvas, which stays underneath
// (invisible) for the pointer events. Display only: the picture's pixels
// never change. The Win98 family keeps upstream's display.
import { set_canvas_render_hook, update_helper_layer } from "../functions.js";
import { $G } from "../helpers.js";

/**
 * Below this many device pixels per picture pixel, sharp (nearest
 * neighbor) scaling drops whole rows and columns of the picture.
 */
const SMOOTH_BELOW = 1;
/**
 * Below this, the browser's smooth scaling drops thin lines too (Brave
 * test: gone at 25 %); a drawImage() with "high" quality keeps them (still
 * there at 10 %).
 */
const PREVIEW_BELOW = 0.5;

const preview = document.createElement("canvas");
preview.className = "just-canvas-preview";
const preview_ctx = /** @type {CanvasRenderingContext2D} */ (preview.getContext("2d"));

/**
 * Room drawn around the visible part (CSS px), so that scrolling does not
 * show an empty strip for the frame before the preview catches up.
 */
const MARGIN = 64;

let active = false;
let preview_shown = false;
/**
 * The part of the picture the preview holds, in picture pixels.
 * WHY only the visible part: the drawing time grows with the pixels drawn
 * (software canvas, 4000x3000 picture at 49 %: about 75 ms for the whole
 * picture), and a big picture rarely fits the view.
 */
const crop = { x: 0, y: 0, width: 0, height: 0 };

/**
 * The visible part of the picture, in picture pixels, snapped outwards to
 * device pixels.
 * @param {number} margin CSS px
 */
function visible_part(margin) {
	const area = $canvas_area[0];
	const dots = magnification * window.devicePixelRatio;
	/**
	 * @param {number} scroll
	 * @param {number} view
	 * @param {number} offset
	 * @param {number} size picture pixels
	 */
	const range = (scroll, view, offset, size) => {
		const from = Math.max(0, Math.floor((scroll - margin - offset) * window.devicePixelRatio) / dots);
		const to = Math.min(size, Math.ceil((scroll + view + margin - offset) * window.devicePixelRatio) / dots);
		return [from, Math.max(0, to - from)];
	};
	const [x, width] = range(area.scrollLeft, area.clientWidth, main_canvas.offsetLeft, main_canvas.width);
	const [y, height] = range(area.scrollTop, area.clientHeight, main_canvas.offsetTop, main_canvas.height);
	return { x, y, width, height };
}

/**
 * Picks the display for the current zoom, and keeps the preview over the
 * canvas.
 * @param {boolean} redraw whether the picture may have changed; otherwise
 * (a zoom step) the preview is only redrawn if it does not cover the view,
 * else stretched until the next frame redraws it
 */
function refresh_canvas_view(redraw) {
	const dots = magnification * window.devicePixelRatio;
	const smooth = active && dots < SMOOTH_BELOW;
	const use_preview = active && dots < PREVIEW_BELOW;
	$canvas_area[0].classList.toggle("just-view-smooth", smooth);
	$canvas_area[0].classList.toggle("just-view-preview", use_preview);
	if (use_preview) {
		if (!preview.isConnected) {
			main_canvas.after(preview);
		}
		if (redraw || !preview_shown || !covers_view()) {
			draw_preview();
		}
		place_preview();
	} else if (preview_shown) {
		// Frees the copy's memory.
		preview.width = 0;
		preview.height = 0;
	}
	preview_shown = use_preview;
}

function covers_view() {
	const view = visible_part(0);
	return view.x >= crop.x && view.y >= crop.y &&
		view.x + view.width <= crop.x + crop.width &&
		view.y + view.height <= crop.y + crop.height;
}

function draw_preview() {
	Object.assign(crop, visible_part(MARGIN));
	const dots = magnification * window.devicePixelRatio;
	const pixel_width = Math.round(crop.width * dots);
	const pixel_height = Math.round(crop.height * dots);
	if (preview.width !== pixel_width || preview.height !== pixel_height) {
		// (Resizing clears the canvas and resets the context.)
		preview.width = pixel_width;
		preview.height = pixel_height;
	} else {
		preview_ctx.clearRect(0, 0, pixel_width, pixel_height);
	}
	preview_ctx.imageSmoothingEnabled = true;
	preview_ctx.imageSmoothingQuality = "high";
	preview_ctx.drawImage(main_canvas, crop.x, crop.y, crop.width, crop.height, 0, 0, pixel_width, pixel_height);
}

/** Puts the preview over its part of the canvas, at the current zoom. */
function place_preview() {
	preview.style.left = `${main_canvas.offsetLeft + crop.x * magnification}px`;
	preview.style.top = `${main_canvas.offsetTop + crop.y * magnification}px`;
	preview.style.width = `${crop.width * magnification}px`;
	preview.style.height = `${crop.height * magnification}px`;
}

// WHY on history changes too: undo, redo and the Image menu change the
// picture without a pointer event; update_helper_layer() redraws in the
// next frame (once per frame however many changes).
const on_history_change = () => { update_helper_layer(); };

/** @param {boolean} on whether the Just UI is shown */
function set_canvas_view_active(on) {
	active = on;
	set_canvas_render_hook(on ? () => { refresh_canvas_view(true); } : null);
	$G.off("session-update", on_history_change);
	if (on) {
		$G.on("session-update", on_history_change);
	}
	refresh_canvas_view(false);
	if (!on) {
		preview.remove();
	}
}

export { refresh_canvas_view, set_canvas_view_active };
