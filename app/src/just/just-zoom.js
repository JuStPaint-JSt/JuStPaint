// @ts-check
/* global $canvas_area, magnification, main_canvas */
// Zoom of the Just UI (D-036, D-037): Windows 11 Paint zooms from 10 % to
// 1000 %, steps through presets with the buttons and Ctrl+PageUp/PageDown,
// fits a picture that is too big when it opens, and keeps the point under
// the cursor (or the middle of the view) in place. The Win98 family keeps
// upstream's zoom (app.js, menus.js).
import { set_magnification } from "../functions.js";

const ZOOM_MIN = 0.1;
const ZOOM_MAX = 10;
/** Zoom steps of the zoom in / zoom out buttons, keys and presets (inventory section 9). */
const ZOOM_STEPS = [0.1, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Room left around a fitted picture (px), so that no scroll bars appear. */
const FIT_MARGIN = 40;

/** @param {number} scale */
const clamp_zoom = (scale) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, scale));

/**
 * The canvas point under a client point, unrounded.
 * WHY not to_canvas_coords(): it rounds to whole canvas pixels, so at high
 * zoom the anchor would jump by up to one magnified pixel on each step.
 * @param {number} clientX
 * @param {number} clientY
 */
function canvas_point(clientX, clientY) {
	const rect = window.canvas_bounding_client_rect;
	return {
		x: (clientX - rect.left) / rect.width * main_canvas.width,
		y: (clientY - rect.top) / rect.height * main_canvas.height,
	};
}

/** The canvas point in the middle of the visible canvas area. */
function view_center() {
	const rect = $canvas_area[0].getBoundingClientRect();
	return canvas_point(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

/**
 * Zooms to a scale within the Just range.
 * @param {number} scale
 * @param {{ clientX: number, clientY: number }} [anchor] stays in place; default: the middle of the view
 */
function zoom_to(scale, anchor) {
	const point = anchor ? canvas_point(anchor.clientX, anchor.clientY) : view_center();
	set_magnification(clamp_zoom(scale), point);
}

/** @param {1 | -1} direction */
function zoom_step(direction) {
	const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
	const next = steps.find((step) => direction > 0 ? step > magnification + 1e-9 : step < magnification - 1e-9);
	if (next) {
		zoom_to(next);
	}
}

/** The scale at which the whole picture fits the canvas area. */
function fit_scale() {
	const rect = $canvas_area[0].getBoundingClientRect();
	const fit = Math.min((rect.width - FIT_MARGIN) / main_canvas.width, (rect.height - FIT_MARGIN) / main_canvas.height);
	return clamp_zoom(Math.floor(fit * 1000) / 1000);
}

/** Zooms so that the whole picture fits the canvas area (Ctrl+1). */
function zoom_to_fit() {
	zoom_to(fit_scale());
}

/**
 * The view of a picture just opened or created: 100 %, or fitted when it
 * does not fit at 100 % (Windows 11 Paint, checked in the VM: a 100x100
 * picture opens at 100 %).
 */
function reset_zoom() {
	set_magnification(Math.min(1, fit_scale()));
}

/**
 * Windows 11 Paint's zoom keys; Ctrl+PageUp / PageDown reach the page only
 * in an app window (D-032), Ctrl+0 and Ctrl+1 in a tab too.
 * @param {KeyboardEvent} event
 * @returns {boolean} handled
 */
function handle_zoom_key(event) {
	if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
		return false;
	}
	switch (event.code) {
		case "PageUp": zoom_step(1); return true;
		case "PageDown": zoom_step(-1); return true;
		case "Digit0": case "Numpad0": zoom_to(1); return true;
		case "Digit1": case "Numpad1": zoom_to_fit(); return true;
		default: return false;
	}
}

/**
 * Ctrl+wheel and touchpad pinch (which arrives as Ctrl+wheel with small,
 * fractional deltas): the same factor as the Win98 family, Just's range.
 * @param {WheelEvent} event
 */
function zoom_by_wheel(event) {
	const factor = 1 + Math.min(0.5, Math.abs(event.deltaY) / 100);
	zoom_to(event.deltaY < 0 ? magnification * factor : magnification / factor, event);
}

export { ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS, clamp_zoom, handle_zoom_key, reset_zoom, zoom_by_wheel, zoom_step, zoom_to, zoom_to_fit };
