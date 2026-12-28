// @ts-check
/* global $canvas_area, magnification, shift_lock */
import { get_ui_family } from "./theme.js";
import { $G, E, get_canvas_padding, make_css_cursor, to_canvas_coords, turn } from "./helpers.js";

/** The main pointer is a finger (D-093). */
const FOR_FINGERS = matchMedia("(pointer: coarse)");

/**
 * Handles for resizable, draggable, on-canvas objects.
 * @param {object} options
 * @param {JQuery} options.$handles_container the object's element; for the canvas itself: the canvas area
 * @param {number} [options.outset=0]
 * @param {boolean | (() => boolean)} [options.size_only=false] only the right/bottom handles resize
 * (a function: asked again at every update; the Just UI resizes the canvas on all sides, D-037)
 * @param {() => { x: number, y: number, width: number, height: number }} options.get_rect
 * @param {(rect: { x: number, y: number, width: number, height: number }) => void} options.set_rect
 * @param {(rect: { x: number, y: number, width: number, height: number }, x_axis: -1 | 0 | 1, y_axis: -1 | 0 | 1) => { x: number, y: number, width: number, height: number }} [options.constrain_rect]
 * @param {boolean} [options.thick]
 * @param {(rect: { x: number, y: number, width: number, height: number } | null) => void} [options.on_drag]
 * the rect while a handle is dragged; null when it is released
 * @param {() => number} [options.get_angle] of an object that is turned around its middle (radians, clockwise)
 * @constructor
 * @property {HTMLElement[]} handles
 * @property {() => void} hide
 * @property {() => void} show
 * @property {() => void} destroy
 */
function Handles(options) {
	const { $handles_container } = options; // required
	const outset = options.outset || 0;
	/** Where the picture's corner is in the canvas area. */
	const get_canvas_corner = () => {
		const { left, top } = get_canvas_padding();
		return { left: left + 1, top: top + 1 };
	};
	const size_only = typeof options.size_only === "function" ? options.size_only : () => !!options.size_only;

	/** @type {-1 | 0 | 1} */
	const HANDLE_MIDDLE = 0;
	/** @type {-1 | 0 | 1} */
	const HANDLE_START = -1;
	/** @type {-1 | 0 | 1} */
	const HANDLE_END = 1;
	const HANDLE_LEFT = HANDLE_START;
	const HANDLE_RIGHT = HANDLE_END;
	const HANDLE_TOP = HANDLE_START;
	const HANDLE_BOTTOM = HANDLE_END;

	const $resize_ghost = $(E("div")).addClass("resize-ghost");
	if (options.thick) {
		$resize_ghost.addClass("thick");
	}
	/** @type {HTMLElement[]} */
	const handles = [];
	/** Per handle: whether its look follows `size_only`, its size, its place. */
	/** @type {{ show_use: () => void, get_size: () => number, place: (size: number, x: number, y: number) => void }[]} */
	const parts = [];
	[
		[HANDLE_TOP, HANDLE_RIGHT], // ↗
		[HANDLE_TOP, HANDLE_MIDDLE], // ↑
		[HANDLE_TOP, HANDLE_LEFT], // ↖
		[HANDLE_MIDDLE, HANDLE_LEFT], // ←
		[HANDLE_BOTTOM, HANDLE_LEFT], // ↙
		[HANDLE_BOTTOM, HANDLE_MIDDLE], // ↓
		[HANDLE_BOTTOM, HANDLE_RIGHT], // ↘
		[HANDLE_MIDDLE, HANDLE_RIGHT], // →
	].forEach(([y_axis, x_axis]) => {
		const $h = $(E("div")).addClass("handle");
		$h.appendTo($handles_container);
		const $grab_region = $(E("div")).addClass("grab-region").appendTo($handles_container);
		if (y_axis === HANDLE_MIDDLE || x_axis === HANDLE_MIDDLE) {
			$grab_region.addClass("is-middle");
		}

		$h.add($grab_region).css("touch-action", "none");

		let rect;
		/** Its size when it was grabbed. */
		let first = { width: 1, height: 1 };
		let dragged = false;
		const resizes_height = y_axis !== HANDLE_MIDDLE;
		const resizes_width = x_axis !== HANDLE_MIDDLE;
		const is_start = y_axis === HANDLE_TOP || x_axis === HANDLE_LEFT;
		// (Whether it is useless can change: see options.size_only.)
		const useless = () => size_only() && is_start;
		/** With Shift, as in Windows 11 Paint (D-097): the corners of a selection and an open shape, not of the picture or a text box. */
		const keeps_proportions = () => resizes_height && resizes_width && !options.constrain_rect && get_ui_family() === "just";
		{ // (the handle's dragging; a useless handle ignores it)

			let cursor_fname;
			if ((x_axis === HANDLE_LEFT && y_axis === HANDLE_TOP) || (x_axis === HANDLE_RIGHT && y_axis === HANDLE_BOTTOM)) {
				cursor_fname = "nwse-resize";
			} else if ((x_axis === HANDLE_RIGHT && y_axis === HANDLE_TOP) || (x_axis === HANDLE_LEFT && y_axis === HANDLE_BOTTOM)) {
				cursor_fname = "nesw-resize";
			} else if (resizes_width) {
				cursor_fname = "ew-resize";
			} else if (resizes_height) {
				cursor_fname = "ns-resize";
			}

			let fallback_cursor = "";
			if (y_axis === HANDLE_TOP) { fallback_cursor += "n"; }
			if (y_axis === HANDLE_BOTTOM) { fallback_cursor += "s"; }
			if (x_axis === HANDLE_LEFT) { fallback_cursor += "w"; }
			if (x_axis === HANDLE_RIGHT) { fallback_cursor += "e"; }

			fallback_cursor += "-resize";
			let cursor = make_css_cursor(cursor_fname, [16, 16], fallback_cursor);
			$grab_region.css({ cursor });
			$h.data("cursor", cursor);
			if (options.get_angle) {
				// (Every eighth of a turn another arrow; they repeat after a half.)
				const names = ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"];
				$handles_container.on("update", () => {
					const name = names[(names.indexOf(cursor_fname) + Math.round(options.get_angle() / (Math.PI / 4)) + 8) % 4];
					cursor = make_css_cursor(name, [16, 16], name);
					$grab_region.css({ cursor });
				});
			}

			const drag = (event) => {
				if (!$h[0].isConnected) { return; } // (its object went away: Delete, Escape, Undo)
				$resize_ghost.appendTo($canvas_area);
				dragged = true;

				rect = options.get_rect();
				let m = to_canvas_coords(event);
				const angle = options.get_angle?.() ?? 0;
				const middle = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
				if (angle) {
					// Where the pointer would be if nothing was turned.
					m = turn(m, middle, -angle);
				}
				let delta_x = 0;
				let delta_y = 0;
				let width, height;
				// @TODO: decide between Math.floor/Math.ceil/Math.round for these values
				if (x_axis === HANDLE_RIGHT) {
					delta_x = 0;
					width = ~~(m.x - rect.x);
				} else if (x_axis === HANDLE_LEFT) {
					delta_x = ~~(m.x - rect.x);
					width = ~~(rect.x + rect.width - m.x);
				} else {
					width = ~~(rect.width);
				}
				if (y_axis === HANDLE_BOTTOM) {
					delta_y = 0;
					height = ~~(m.y - rect.y);
				} else if (y_axis === HANDLE_TOP) {
					delta_y = ~~(m.y - rect.y);
					height = ~~(rect.y + rect.height - m.y);
				} else {
					height = ~~(rect.height);
				}
				let new_rect = {
					x: rect.x + delta_x,
					y: rect.y + delta_y,
					width: width,
					height: height,
				};

				new_rect.width = Math.max(1, new_rect.width);
				new_rect.height = Math.max(1, new_rect.height);

				if ((event.shiftKey || shift_lock) && keeps_proportions()) {
					// (A thin strip made wide would get longer than a canvas can be.)
					const limit = Math.max(1, 16384 / Math.max(first.width, first.height));
					const scale = Math.min(limit, Math.max(new_rect.width / first.width, new_rect.height / first.height));
					new_rect.width = Math.max(1, Math.round(first.width * scale));
					new_rect.height = Math.max(1, Math.round(first.height * scale));
				}
				if (options.constrain_rect) {
					new_rect = options.constrain_rect(new_rect, x_axis, y_axis);
				} else {
					// The side across from the handle stays, however far the pointer goes.
					if (x_axis === HANDLE_LEFT) {
						new_rect.x = rect.x + rect.width - new_rect.width;
					}
					if (y_axis === HANDLE_TOP) {
						new_rect.y = rect.y + rect.height - new_rect.height;
					}
				}
				if (angle) {
					// It turns around its new middle from now on; the side across from the handle stays.
					const new_middle = turn({ x: new_rect.x + new_rect.width / 2, y: new_rect.y + new_rect.height / 2 }, middle, angle);
					new_rect.x = new_middle.x - new_rect.width / 2;
					new_rect.y = new_middle.y - new_rect.height / 2;
				}

				options.on_drag?.(new_rect);
				const corner = get_canvas_corner();
				$resize_ghost.css({
					position: "absolute",
					left: magnification * new_rect.x + corner.left,
					top: magnification * new_rect.y + corner.top,
					width: magnification * new_rect.width - 2,
					height: magnification * new_rect.height - 2,
					rotate: `${angle}rad`,
				});
				rect = new_rect;
			};
			$h.add($grab_region).on("pointerdown", (event) => {
				if (useless()) {
					return;
				}
				dragged = false;
				const { width, height } = options.get_rect();
				first = { width, height };
				if (event.button === 0) {
					$G.on("pointermove", drag);
					$("body").css({ cursor }).addClass("cursor-bully");
				}
				$G.one("pointerup", () => {
					$G.off("pointermove", drag);
					$("body").css({ cursor: "" }).removeClass("cursor-bully");

					$resize_ghost.remove();
					options.on_drag?.(null);
					if (dragged && $h[0].isConnected) {
						options.set_rect(rect);
					}
					$handles_container.trigger("update");
				});
			});
			$h.on("mousedown selectstart", (event) => {
				event.preventDefault();
			});
		}

		/** @type {boolean | undefined} */
		let was_useless;
		const show_use = () => {
			const is_useless = useless();
			if (is_useless !== was_useless) {
				was_useless = is_useless;
				$h.toggleClass("useless-handle", is_useless);
				$h.css({ cursor: is_useless ? "" : $h.data("cursor") });
				$grab_region.css({ display: is_useless ? "none" : "" });
			}
		};
		/**
		 * @param {number} hs the handle's size
		 * @param {number} x where the rect starts in the container
		 * @param {number} y
		 */
		const place = (hs, x, y) => {
			// (Not jQuery's css(): this runs for 8 handles in every frame of a zoom.)
			/**
			 * @param {HTMLElement} element
			 * @param {string} key
			 * @param {number} px
			 */
			const set = (element, key, px) => {
				element.style[key] = `${px}px`;
			};
			const rect = options.get_rect();
			const grab_size = 32;
			const for_fingers = FOR_FINGERS.matches && get_ui_family() === "just";
			for (const { len_key, pos_key, region, offset } of [
				{ len_key: "width", pos_key: "left", region: x_axis, offset: x },
				{ len_key: "height", pos_key: "top", region: y_axis, offset: y },
			]) {
				let middle_start = Math.max(
					rect[len_key] * magnification / 2 - grab_size / 2,
					Math.min(
						grab_size / 2,
						rect[len_key] * magnification / 3
					)
				);
				let middle_end = rect[len_key] * magnification - middle_start;
				if (middle_end - middle_start < magnification) {
					// give middle region min size of one (1) canvas pixel
					middle_start = 0;
					middle_end = magnification;
				}
				// How far a handle reaches out: for a finger further, but the picture's own not over the margin around it
				// (the view would scroll). Into a small box less: there it is moved.
				const start_start = -(for_fingers ? Math.min(28, offset ? offset - 2 : 28) : grab_size / 2);
				const start_end = Math.min(
					grab_size / 2,
					middle_start,
					for_fingers ? rect[len_key] * magnification / 4 : Infinity
				);
				const end_start = rect[len_key] * magnification - start_end;
				const end_end = rect[len_key] * magnification - start_start;
				if (size_only()) {
					// For main canvas handles, where only the right/bottom handles are interactive,
					// extend the middle regions left/up into the unused space of the useless handles.
					// (This must be after middle_start is used above.)
					middle_start = Math.max(-offset, Math.min(middle_start, middle_end - grab_size));
				}
				if (region === HANDLE_START) {
					set($h[0], pos_key, offset - outset);
					set($grab_region[0], pos_key, offset + start_start);
					set($grab_region[0], len_key, start_end - start_start);
				} else if (region === HANDLE_MIDDLE) {
					set($h[0], pos_key, offset + (rect[len_key] * magnification - hs) / 2);
					set($grab_region[0], pos_key, offset + middle_start);
					set($grab_region[0], len_key, middle_end - middle_start);
				} else if (region === HANDLE_END) {
					set($h[0], pos_key, offset + (rect[len_key] * magnification - hs / 2));
					set($grab_region[0], pos_key, offset + end_start);
					set($grab_region[0], len_key, end_end - end_start);
				}
			}
		};

		parts.push({ show_use, get_size: () => $h.width(), place });
		handles.push($h[0], $grab_region[0]);
	});

	// WHY everything measured first, then everything placed: reading a size
	// after a change makes the browser lay out the page at once. Handle by
	// handle that was 6 layouts per zoom step, now 1.
	// And the sizes only once (D-053): the theme's CSS sets them.
	/** @type {number[] | null} */
	let sizes = null;
	const update_handles = () => {
		for (const { show_use } of parts) {
			show_use();
		}
		if (!sizes?.every(Boolean)) {
			sizes = parts.map(({ get_size }) => get_size());
		}
		const { left, top } = $handles_container.is($canvas_area) ? get_canvas_corner() : { left: 0, top: 0 };
		parts.forEach(({ place }, i) => { place(sizes[i], left, top); });
	};
	const on_theme_load = () => {
		sizes = null;
		update_handles();
	};
	$handles_container.on("update resize scroll", update_handles);
	$G.on("resize", update_handles);
	$G.on("theme-load", on_theme_load);
	setTimeout(update_handles, 50);

	this.handles = handles;

	// It shouldn't scroll when hiding/showing handles, so don't use jQuery hide/show or CSS display.
	this.hide = () => { $(handles).css({ opacity: 0, pointerEvents: "none" }); };
	this.show = () => { $(handles).css({ opacity: "", pointerEvents: "" }); };
	/** WHY: the window would keep the object, with its canvases, as long as the app runs. */
	this.destroy = () => {
		$G.off("resize", update_handles);
		$G.off("theme-load", on_theme_load);
		$resize_ghost.remove();
	};
}

export { Handles };

