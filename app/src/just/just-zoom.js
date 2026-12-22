// @ts-check
/* global $canvas_area, magnification, main_canvas */
// Zoom of the Just UI (D-036, D-037): as Windows 11 Paint up to 1000 %, but
// from 1 % (there 10 %, D-061). It steps through presets with the buttons and
// Ctrl+PageUp/PageDown, fits a picture that is too big when it opens, and keeps
// the point under the cursor (or the middle of the view) in place, animating
// each change unless Settings > "Animations" is off. The Win98 family keeps
// upstream's zoom (app.js, menus.js).
import { set_magnification } from "../functions.js";
import { animations_on } from "./just-ui.js";

const ZOOM_MIN = 0.01;
const ZOOM_MAX = 10;
/** Zoom steps of the zoom in / zoom out buttons, keys and presets (inventory section 9). */
const ZOOM_STEPS = [0.01, 0.05, 0.1, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Room left around a fitted picture (px), so that no scroll bars appear. */
const FIT_MARGIN = 40;
/**
 * Length of one zoom animation (D-037: about 200 ms, decelerating, measured
 * frame by frame from a recording of Windows 11 Paint).
 */
const ANIMATION_MS = 200;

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

/** @typedef {{ clientX: number, clientY: number }} ClientPoint */

/** The middle of the visible canvas area. @returns {ClientPoint} */
function view_center() {
	const rect = $canvas_area[0].getBoundingClientRect();
	return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
}

/**
 * The running zoom animation: from one scale to another, keeping a canvas
 * point at a client point.
 * @type {{ from: number, to: number, start: number | null, point: { x: number, y: number }, client: ClientPoint, shown: number } | null}
 */
let animation = null;
let animation_frame = 0;

function stop_zoom_animation() {
	animation = null;
	cancelAnimationFrame(animation_frame);
	animation_frame = 0;
}

const is_zooming = () => animation !== null;

/** The zoom being reached: the end of a running animation, else the current zoom. */
const target_zoom = () => animation ? animation.to : magnification;

/**
 * Zooms to a scale within the Just range. Animated, unless `animate` is
 * false or Settings > "Animations" is off. A zoom asked for while
 * one is running takes it over from where it is (a series of wheel notches
 * runs as one movement), as in Windows 11 Paint.
 * @param {number} scale
 * @param {ClientPoint} [anchor] stays in place; default: the middle of the view
 * @param {boolean} [animate]
 */
function zoom_to(scale, anchor, animate = true) {
	const client = anchor ? { clientX: anchor.clientX, clientY: anchor.clientY } : view_center();
	const point = canvas_point(client.clientX, client.clientY);
	scale = clamp_zoom(scale);
	if (!animate || !animations_on()) {
		stop_zoom_animation();
		set_magnification(scale, point, { client });
		return;
	}
	if (Math.abs(scale - magnification) < 1e-9) {
		stop_zoom_animation();
		return;
	}
	animation = { from: magnification, to: scale, start: null, point, client, shown: magnification };
	animation_frame ||= requestAnimationFrame(animation_step);
}

function animation_step() {
	animation_frame = 0;
	// WHY not the frame's timestamp: after an idle spell Brave (headless at
	// least) hands the first frame a stale time, and the animation jumped
	// most of the way in one frame.
	const now = performance.now();
	const step = animation;
	// Stopped, or the zoom was set by something else meanwhile (touch pinch,
	// the Magnifier, an opened picture): that wins.
	if (!step || magnification !== step.shown) {
		animation = null;
		return;
	}
	// WHY one frame in: the first frame (and every takeover by the next
	// wheel notch) should already move, not repeat the current zoom.
	step.start ??= now - 1000 / 60;
	const t = Math.min(1, (now - step.start) / ANIMATION_MS);
	const eased = 1 - (1 - t) ** 3;
	// WHY geometric: equal times give equal zoom ratios, so 10 % -> 20 %
	// moves as fast as 500 % -> 1000 %.
	set_magnification(t < 1 ? step.from * (step.to / step.from) ** eased : step.to, step.point, { client: step.client, moving: t < 1 });
	step.shown = magnification;
	if (t < 1) {
		animation_frame = requestAnimationFrame(animation_step);
	} else {
		animation = null;
	}
}

/** @param {1 | -1} direction */
function zoom_step(direction) {
	const from = target_zoom();
	const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
	const next = steps.find((step) => direction > 0 ? step > from + 1e-9 : step < from - 1e-9);
	if (next) {
		zoom_to(next);
	}
}

/** The Magnifier's levels, in percent: up to `below`, every `step`. */
const MAGNIFIER_LEVELS = [{ below: 5, step: 1 }, { below: 25, step: 5 }, { below: 600, step: 25 }, { below: Infinity, step: 50 }];
/**
 * The Magnifier (D-061; Windows 11 Paint's 10 points per click were too slow):
 * 1, 2 ... 5, 10 ... 25, 50, 75 ... 600, 650 ... 1000 %. From between two levels
 * (a fitted picture) it goes to the next one, so 100 % is always on the way.
 * Quick clicks add up, like wheel notches.
 * @param {boolean} out the right button: the same steps back
 * @param {ClientPoint} [point] where it was pressed
 */
function magnifier_step(out, point) {
	// (Rounded: 0.07 * 100 is not quite 7.)
	const from = Math.round(target_zoom() * 1e5) / 1e3;
	const { step } = MAGNIFIER_LEVELS.find(({ below }) => out ? from <= below : from < below);
	const level = out ? Math.ceil(from / step) - 1 : Math.floor(from / step) + 1;
	zoom_to(level * step / 100, point);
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
	stop_zoom_animation();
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
	// WHY: a wheel notch (deltaY 100 or 120 in Chromium) animates and adds to
	// the running animation's target; a touchpad pinch sends a stream of
	// small fractional deltas and follows the fingers directly.
	const notch = Number.isInteger(event.deltaY) && Math.abs(event.deltaY) >= 50;
	const from = notch ? target_zoom() : magnification;
	zoom_to(event.deltaY < 0 ? from * factor : from / factor, event, notch);
}

export { ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS, clamp_zoom, handle_zoom_key, is_zooming, magnifier_step, reset_zoom, stop_zoom_animation, zoom_by_wheel, zoom_step, zoom_to, zoom_to_fit };
