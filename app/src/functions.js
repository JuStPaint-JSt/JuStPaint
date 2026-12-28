// @ts-check
// eslint-disable-next-line no-unused-vars
/* global $thumbnail_window:writable, canvas_bounding_client_rect:writable, current_history_node:writable, file_format:writable, file_name:writable, helper_layer:writable, history_node_to_cancel_to:writable, magnification:writable, monochrome:writable, palette:writable, pointer:writable, return_to_magnification:writable, return_to_tools:writable, root_history_node:writable, saved:writable, selected_colors:writable, selected_tool:writable, selected_tools:writable, selection:writable, show_grid:writable, show_thumbnail:writable, system_file_handle:writable, textbox:writable, thumbnail_canvas:writable, tool_transparent_mode:writable, transparency:writable, undos:writable */
/* global $canvas_area, $Window, AccessKeys, applyCSSProperties, default_canvas_height, default_canvas_width, default_magnification, default_tool, enable_palette_loading_from_indexed_images, encodeBMP, localize, main_canvas, main_ctx, my_canvas_height, my_canvas_width, new_local_session, parseThemeFileString, pointer_active, pointers, polychrome_palette, redos, systemHooks, text_tool_font, update_fill_and_stroke_colors_and_lineWidth */

import { $DialogWindow } from "./$ToolWindow.js";
import { OnCanvasHelperLayer } from "./OnCanvasHelperLayer.js";
import { OnCanvasSelection, shape_of } from "./OnCanvasSelection.js";
import { OnCanvasTextBox } from "./OnCanvasTextBox.js";
// import { localize } from "./app-localization.js";
import { default_palette } from "./color-data.js";
import { get_color_slots, get_empty_color, select_color_slot } from "./color-slots.js";
import { PROJECT_FORMAT, image_formats, project_formats } from "./file-format-data.js";
import { $G, E, TAU, debounce, free_canvas, from_canvas_coords, get_canvas_padding, load_script, make_canvas, render_access_key, start_in_field, to_canvas_coords } from "./helpers.js";
import { apply_image_transformation, draw_grid, draw_plain_outline, draw_selection_box, flip_horizontal, flip_vertical, invert_monochrome, invert_rgb, is_opaque, rotate, stretch_and_skew, threshold_black_and_white } from "./image-manipulation.js";
import { change_every_layer, get_layers, is_empty, layers_or_one, set_picture, whole_canvas, with_active } from "./layers.js";
import { showMessageBox } from "./msgbox.js";
import { box_of, draw_snapshot, empty_picture, extend_snapshot, take_snapshot, union, whole_picture } from "./picture-snapshots.js";
import { localStore } from "./storage.js";
import { get_ui_family } from "./theme.js";
import { TOOL_CURVE, TOOL_FREE_FORM_SELECT, TOOL_POLYGON, TOOL_SELECT, TOOL_TEXT, tools } from "./tools.js";
// `sessions.js` must be loaded after `app.js`
// This would cause it to be loaded earlier, and error trying to access `undos`
// I'm surprised I haven't been bitten by this sort of bug, and I've
// mostly converted the whole app to ES Modules!
// TODO: make sessions.js export function to initialize it
// import { new_local_session } from "./sessions.js";

/**
 * Lets a UI family place the canvas whenever its displayed size changes.
 * WHY synchronous (D-037): the Just UI centers the canvas with padding; done
 * a frame later, set_magnification() would anchor the zoom to the old
 * position and each zoom frame would jump.
 * WHY two steps (D-053): `place` only writes styles, for the room it is told
 * (CSS px); `follow` may read the layout, once the canvas is in its place.
 * @typedef {{ place: (room_width: number, room_height: number) => void, follow: () => void }} CanvasLayoutHook
 * @type {CanvasLayoutHook | null}
 */
let canvas_layout_hook = null;
/** @param {CanvasLayoutHook | null} hook */
function set_canvas_layout_hook(hook) {
	canvas_layout_hook = hook;
}

/**
 * A UI family's own windows for Image > Attributes and Stretch/Skew (D-037
 * D8: the Just UI's Image Properties and Resize and Skew). Every way in
 * (menus, keys, toolbar) goes through image_attributes() and
 * image_stretch_and_skew(), so they all open the active family's window. The same
 * for Edit > History (D-075).
 * @typedef {{ image_properties: () => void, resize_and_skew: () => void, history: (place?: WindowPlace) => Promise<OSGUI$Window>, news_side: (news: HTMLElement) => Promise<HTMLElement> }} DialogHooks
 * @type {DialogHooks | null}
 */
let dialog_hooks = null;
/** @param {DialogHooks | null} hooks */
function set_dialog_hooks(hooks) {
	dialog_hooks = hooks;
}

/**
 * What the Just UI's Image Properties shows of the file (D-037 D8): when it
 * was last saved (for an opened file: its modification time) and its size,
 * once known; null for a new picture or one restored from the autosave.
 * @type {{ last_saved: Date | null, size: number | null }}
 */
const file_info = { last_saved: null, size: null };
/** @param {Blob | null} blob the file as saved or opened */
function set_file_info(blob) {
	file_info.last_saved = blob ? new Date(blob instanceof File ? blob.lastModified : Date.now()) : null;
	file_info.size = blob ? blob.size : null;
}

/**
 * A UI family's own view of the picture, over the canvas (D-037: the Just UI
 * at the zooms where the canvas itself does not show pixel for pixel).
 * @typedef {object} CanvasView
 * @property {() => void} render called in the frame the helper layer is
 * redrawn. WHY there: upstream redraws the helper layer (and the thumbnail)
 * in the frame after every visible change - strokes, fills, selections,
 * scrolling, zoom.
 * @property {(tool: Tool) => boolean} shows_preview whether the view shows
 * this tool's preview under the grid (a stroke in progress, a shape being
 * dragged, the brush cursor) itself; the helper layer then leaves it out
 * @property {() => boolean} is_shown whether the view is over the canvas now.
 * It then shows the selection and the text box itself too, and the helper
 * layer holds no copy of the picture for the select tools to invert.
 * @property {() => void} objects_changed called when the selection or the
 * text box may have changed
 * @property {(tool: Tool) => void} painted called after a tool painted, from
 * `pointer_previous` to `pointer`
 */
/** @type {CanvasView | null} */
let canvas_view = null;
/** @param {CanvasView | null} view */
function set_canvas_view(view) {
	canvas_view = view;
}
/**
 * For app.js, after a tool painted.
 * @param {Tool} tool
 */
function tool_painted(tool) {
	canvas_view?.painted(tool);
}

/** The canvas area without its scroll bars, when last measured (CSS px). */
const room = { width: 0, height: 0 };
/** Shows the canvas at the current zoom, in its place. */
function size_canvas() {
	main_canvas.style.width = `${main_canvas.width * magnification}px`;
	main_canvas.style.height = `${main_canvas.height * magnification}px`;
	if (!canvas_layout_hook) {
		return;
	}
	// WHY placed for the room as it was, then checked (D-053): each look at the
	// layout after a change makes the browser lay out the page at once, and the
	// room rarely changes (the window's size, scroll bars that come or go).
	canvas_layout_hook.place(room.width, room.height);
	const { clientWidth, clientHeight } = $canvas_area[0];
	if (clientWidth !== room.width || clientHeight !== room.height) {
		room.width = clientWidth;
		room.height = clientHeight;
		canvas_layout_hook.place(clientWidth, clientHeight);
	}
}

function update_magnified_canvas_size() {
	size_canvas();
	canvas_layout_hook?.follow();
	update_canvas_rect();
}

function update_canvas_rect() {
	window.canvas_bounding_client_rect = main_canvas.getBoundingClientRect();

	update_helper_layer();
}

let helper_layer_update_queued = false;
/**
 * for updating the brush preview when the mouse stays in the same place,
 * but its coordinates in the document change due to scrolling or browser zooming (handled with scroll and resize events)
 * @type {{ clientX: number, clientY: number, devicePixelRatio: number }}
 */
let info_for_updating_pointer;
/** @param {{ clientX: number, clientY: number }} [e] */
function update_helper_layer(e) {
	// e should be passed for pointer events, but not scroll or resize events
	// e may be a synthetic event without clientX/Y, so ignore that (using isFinite)
	// e may also be a timestamp from requestAnimationFrame callback; ignore that
	if (e && isFinite(e.clientX)) {
		info_for_updating_pointer = { clientX: e.clientX, clientY: e.clientY, devicePixelRatio };
	} else {
		// (Not a pointer move: maybe the selection or the text box changed.)
		canvas_view?.objects_changed();
	}
	if (helper_layer_update_queued) {
		return;
	}
	helper_layer_update_queued = true;
	requestAnimationFrame(() => {
		helper_layer_update_queued = false;
		update_helper_layer_immediately();
	});
}
function update_helper_layer_immediately() {
	// window.console?.log("Update helper layer NOW");
	if (info_for_updating_pointer) {
		const rescale = info_for_updating_pointer.devicePixelRatio / devicePixelRatio;
		info_for_updating_pointer.clientX *= rescale;
		info_for_updating_pointer.clientY *= rescale;
		info_for_updating_pointer.devicePixelRatio = devicePixelRatio;
		pointer = to_canvas_coords(info_for_updating_pointer);
	}
	// (Also where nothing is drawn below: the picture's context has the colors of the tool from the first move on.)
	update_fill_and_stroke_colors_and_lineWidth(selected_tool);

	if (canvas_view?.is_shown() && !get_tools_to_preview().some((tool) => tool.drawPreviewAboveGrid || (tool.drawPreviewUnderGrid && !left_to_view(tool)))) {
		// The view shows everything itself. WHY the layer goes: drawing and
		// laying out an empty one takes time in every frame, and it holds as
		// many pixels as the screen.
		helper_layer?.destroy();
		helper_layer = null;
	} else {
		draw_helper_layer();
	}

	draw_thumbnail();
	canvas_view?.render();
}

/** (The Just family has gridlines of its own, at every zoom: D-037 D7.) */
const is_grid_visible = () => show_grid && magnification >= 4 && (window.devicePixelRatio * magnification) >= 4 && get_ui_family() !== "just";
/** Whether the tool can show something on the picture now. @param {Tool} tool */
const shows_something = (tool) => pointer_active || Boolean(tool.shows_at_pointer || tool.mask_canvas || tool.shape_canvas || (tool.draw_points && tool.points.length));
/** Whether there was nothing to draw on the helper layer the last time. */
let helper_layer_is_empty = false;
function draw_helper_layer() {
	const scale = magnification * window.devicePixelRatio;

	if (!helper_layer) {
		helper_layer = new OnCanvasHelperLayer(0, 0, 1, 1, false); // (sized below)
	}

	const margin = 15;
	const viewport_x = Math.floor(Math.max($canvas_area.scrollLeft() / magnification - margin, 0));
	const viewport_y = Math.floor(Math.max($canvas_area.scrollTop() / magnification - margin, 0));
	const viewport_x2 = Math.floor(Math.min(viewport_x + $canvas_area.width() / magnification + margin * 2, main_canvas.width));
	const viewport_y2 = Math.floor(Math.min(viewport_y + $canvas_area.height() / magnification + margin * 2, main_canvas.height));
	const viewport_width = viewport_x2 - viewport_x;
	const viewport_height = viewport_y2 - viewport_y;
	// WHY floor: a canvas size is a whole number; a fractional zoom (the Just
	// UI zooms smoothly) made the size check below fail in every frame, so
	// the helper layer was reallocated and cleared each time (D-037).
	const resolution_width = Math.floor(viewport_width * scale);
	const resolution_height = Math.floor(viewport_height * scale);
	if (
		helper_layer.canvas.width !== resolution_width ||
		helper_layer.canvas.height !== resolution_height
	) {
		helper_layer.canvas.width = resolution_width;
		helper_layer.canvas.height = resolution_height;
		helper_layer.canvas.ctx.disable_image_smoothing();
	}
	// (Outside the check: below 1 device pixel per picture pixel the
	// viewport can change while the floored resolution does not.)
	helper_layer.width = viewport_width;
	helper_layer.height = viewport_height;
	helper_layer.x = viewport_x;
	helper_layer.y = viewport_y;
	helper_layer.position();

	// WHY: the pointer over the picture asks for a frame at every move, and with most tools there is nothing to show until
	// a button is pressed. An empty layer that is cleared again is drawn anew on the whole screen.
	const is_empty = !selection && !textbox && !is_grid_visible() && !get_tools_to_preview().some(shows_something);
	if (is_empty && helper_layer_is_empty) {
		return;
	}
	helper_layer_is_empty = is_empty;
	render_canvas_view(helper_layer.canvas, scale, viewport_x, viewport_y, true);
}

function draw_thumbnail() {
	if (thumbnail_canvas && $thumbnail_window.is(":visible")) {
		// The thumbnail can be bigger or smaller than the viewport, depending on the magnification and thumbnail window size.
		// So can the document.
		// Ideally it should show the very corner if scrolled all the way to the corner,
		// so that you can get a thumbnail of any location just by scrolling.
		// But it's impossible if the thumbnail is smaller than the viewport. You have to resize the thumbnail window in that case.
		// (And if the document is smaller than the viewport, there's no scrolling to indicate where you want to get a thumbnail of.)
		// It gets clipped to the top left portion of the viewport if the thumbnail is too small.

		// This works except for if there's a selection, it affects the scrollable area, and it shouldn't affect this calculation.
		// const scroll_width = $canvas_area[0].scrollWidth - $canvas_area[0].clientWidth;
		// const scroll_height = $canvas_area[0].scrollHeight - $canvas_area[0].clientHeight;

		// These padding terms are negligible in comparison to the margin reserved for canvas handles,
		// which I'm not accounting for (except for clamping below).
		const { left: padding_left, top: padding_top } = get_canvas_padding();
		const scroll_width = main_canvas.clientWidth + padding_left - $canvas_area[0].clientWidth;
		const scroll_height = main_canvas.clientHeight + padding_top - $canvas_area[0].clientHeight;
		// Don't divide by less than one, or the thumbnail with disappear off to the top/left (or completely for NaN).
		let scroll_x_fraction = $canvas_area[0].scrollLeft / Math.max(1, scroll_width);
		let scroll_y_fraction = $canvas_area[0].scrollTop / Math.max(1, scroll_height);
		// If the canvas is larger than the document view, but not by much, and you scroll to the bottom or right,
		// the margin for the canvas handles can lead to the thumbnail being cut off or even showing
		// just blank space without this clamping (due to the not quite accurate scrollable area calculation).
		scroll_x_fraction = Math.min(scroll_x_fraction, 1);
		scroll_y_fraction = Math.min(scroll_y_fraction, 1);

		let viewport_x = Math.floor(Math.max(scroll_x_fraction * (main_canvas.width - thumbnail_canvas.width), 0));
		let viewport_y = Math.floor(Math.max(scroll_y_fraction * (main_canvas.height - thumbnail_canvas.height), 0));

		render_canvas_view(thumbnail_canvas, 1, viewport_x, viewport_y, false); // devicePixelRatio?
	}
}

/**
 * The selected tools whose previews are drawn, in drawing order.
 * @returns {Tool[]}
 */
function get_tools_to_preview() {
	let tools_to_preview = [...selected_tools];

	// Don't preview tools while dragging components/component windows
	// (The magnifier preview is especially confusing looking together with the component preview!)
	if ($("body").hasClass("dragging") && !pointer_active) {
		// tools_to_preview.length = 0;
		// Curve and Polygon tools have a persistent state over multiple gestures,
		// which is, as of writing, part of the "tool preview"; it's ugly,
		// but at least they don't have ALSO a brush like preview, right?
		// so we can just allow those thru
		tools_to_preview = tools_to_preview.filter((tool) =>
			tool.id === TOOL_CURVE ||
			tool.id === TOOL_POLYGON
		);
	}

	// the select box previews draw the document canvas onto the preview canvas
	// so they have something to invert within the preview canvas
	// but this means they block out anything earlier, so they come first
	// two select box previews would just invert and cancel each other out
	// so only render one if there's one or more
	const select_box_tool = tools_to_preview.find((tool) => tool.selectBox);
	if (select_box_tool) {
		tools_to_preview = [select_box_tool, ...tools_to_preview.filter((tool) => !tool.selectBox)];
	}
	return tools_to_preview;
}

/**
 * Whether the canvas view, while shown, does without this tool's preview
 * under the grid on the helper layer (see CanvasView).
 * @param {Tool} tool
 */
const left_to_view = (tool) => Boolean(tool.selectBox) || tool.id === TOOL_FREE_FORM_SELECT || canvas_view.shows_preview(tool);

/**
 * Draws the previews of the tools a canvas view shows itself (see
 * CanvasView), at one canvas pixel per picture pixel, with the picture point
 * (x, y) at the context's origin.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 */
function draw_tool_previews(ctx, x, y) {
	if (!canvas_view || !pointer || pointers.length >= 2) {
		return;
	}
	update_fill_and_stroke_colors_and_lineWidth(selected_tool);
	for (const tool of get_tools_to_preview()) {
		if (tool.drawPreviewUnderGrid && canvas_view.shows_preview(tool)) {
			ctx.save();
			ctx.translate(-x, -y);
			tool.drawPreviewUnderGrid(ctx, pointer.x, pointer.y);
			ctx.restore();
		}
	}
}

/**
 * @param {PixelCanvas} hcanvas
 * @param {number} scale
 * @param {number} viewport_x
 * @param {number} viewport_y
 * @param {boolean} is_helper_layer
 */
function render_canvas_view(hcanvas, scale, viewport_x, viewport_y, is_helper_layer) {
	const grid_visible = is_helper_layer && is_grid_visible();

	const hctx = hcanvas.ctx;

	hctx.clearRect(0, 0, hcanvas.width, hcanvas.height);

	if (!is_helper_layer) {
		// Draw the actual document canvas (for the thumbnail)
		// (For the main canvas view, the helper layer is separate from (and overlaid on top of) the document canvas)
		hctx.drawImage(whole_canvas(), viewport_x, viewport_y, hcanvas.width, hcanvas.height, 0, 0, hcanvas.width, hcanvas.height);
	}

	const tools_to_preview = get_tools_to_preview();
	// (See CanvasView.)
	const view_shown = is_helper_layer && Boolean(canvas_view?.is_shown());

	tools_to_preview.forEach((tool) => {
		if (tool.drawPreviewUnderGrid && pointer && pointers.length < 2 && !(view_shown && left_to_view(tool))) {
			hctx.save();
			hctx.scale(scale, scale);
			hctx.translate(-viewport_x, -viewport_y);
			tool.drawPreviewUnderGrid(hctx, pointer.x, pointer.y);
			hctx.restore();
		}
	});

	for (const object of [selection, textbox]) {
		if (!object || view_shown) {
			continue;
		}
		hctx.save();

		hctx.scale(scale, scale);
		hctx.translate(-viewport_x, -viewport_y);

		object.draw_on(hctx);

		hctx.restore();

		if (!is_helper_layer && !object.dragging) {
			// Draw the outline (for the thumbnail)
			// (The main canvas view has the OnCanvasObject, which has its own outline)
			if (object.angle) {
				draw_plain_outline(hctx, object.get_corners(), true, scale, -viewport_x, -viewport_y);
			} else {
				draw_selection_box(hctx, object.x, object.y, object.width, object.height, scale, -viewport_x, -viewport_y);
			}
		}
	}

	if (grid_visible) {
		draw_grid(hctx, scale);
	}

	tools_to_preview.forEach((tool) => {
		if (tool.drawPreviewAboveGrid && pointer && pointers.length < 2) {
			hctx.save();
			tool.drawPreviewAboveGrid(hctx, pointer.x, pointer.y, grid_visible, scale, -viewport_x, -viewport_y, view_shown);
			hctx.restore();
		}
	});
}
function update_disable_aa() {
	const dots_per_canvas_px = window.devicePixelRatio * magnification;
	const round = Math.floor(dots_per_canvas_px) === dots_per_canvas_px;
	$canvas_area.toggleClass("disable-aa-for-things-at-main-canvas-scale", dots_per_canvas_px >= 3 || round);
}

/**
 * @param {number} new_scale
 * @param {{x: number, y: number}} [anchor_point] - uses canvas coordinates; default is the top-left of the $canvas_area viewport
 * @param {object} [options] for the Just UI's animated zoom (D-053)
 * @param {{ clientX: number, clientY: number }} [options.client] - where the anchor belongs; default: where it is now
 * @param {boolean} [options.moving] - one of many steps: what does not show the zoom is updated after the last one
 */
function set_magnification(new_scale, anchor_point, { client, moving = false } = {}) {
	// How this works is, you imagine "what if it was zoomed, where would the anchor point be?"
	// Then to make it end up where it started, you simply shift the viewport by the difference.
	// And actually you don't have to "imagine" zooming, you can just do the zoom.

	anchor_point = anchor_point ?? {
		x: $canvas_area.scrollLeft() / magnification,
		y: $canvas_area.scrollTop() / magnification,
	};
	const anchor_on_page = from_canvas_coords(anchor_point);

	magnification = new_scale;
	if (new_scale !== 1) {
		return_to_magnification = new_scale;
	}
	// WHY this order (D-053): changes, one look at the layout, the scroll, then
	// everything that follows the canvas. Changes and looks in turn made the
	// browser lay out the page 7 times in every frame of an animated zoom.
	size_canvas();
	window.canvas_bounding_client_rect = main_canvas.getBoundingClientRect(); // used by from_canvas_coords()

	// WHY not from_canvas_coords(): it cuts off fractions, and over a dozen
	// steps the anchor would drift.
	const off_client = () => {
		const rect = window.canvas_bounding_client_rect;
		return {
			left: Math.round(rect.left + anchor_point.x / main_canvas.width * rect.width - client.clientX),
			top: Math.round(rect.top + anchor_point.y / main_canvas.height * rect.height - client.clientY),
		};
	};
	let left, top;
	if (client) {
		({ left, top } = off_client());
	} else {
		const anchor_after_zoom = from_canvas_coords(anchor_point);
		left = anchor_after_zoom.clientX - anchor_on_page.clientX;
		top = anchor_after_zoom.clientY - anchor_on_page.clientY;
	}
	if (left || top) {
		// Note: scrollBy() not scrollTo()
		$canvas_area[0].scrollBy({ left, top, behavior: "instant" });
	}
	update_canvas_rect();
	canvas_layout_hook?.follow();

	$G.triggerHandler("resize", [{ zoomed: true }]); // updates handles & grid
	if (client && !moving) {
		// WHY again: next to the picture's right and bottom edge the view can
		// scroll far enough only now, with the handles in their new place.
		// (In an animation they are one small step behind, which is enough.)
		const { width, height } = window.canvas_bounding_client_rect;
		const off = off_client();
		left = width > room.width ? off.left : 0;
		top = height > room.height ? off.top : 0;
		if (left || top) {
			$canvas_area[0].scrollBy({ left, top, behavior: "instant" });
			update_canvas_rect();
		}
	}
	if (!moving) {
		$G.trigger("option-changed"); // updates options area
	}
	$G.trigger("magnification-changed"); // updates custom zoom window
}

/** @type {OSGUI$Window} */
let $custom_zoom_window;

function show_custom_zoom_window() {
	if ($custom_zoom_window) {
		$custom_zoom_window.close();
	}
	const $w = $DialogWindow(localize("Custom Zoom"));
	$custom_zoom_window = $w;
	$w.addClass("custom-zoom-window");

	$w.$main.append(`<div class='current-zoom'>${localize("Current zoom:")} <bdi>${magnification * 100}%</bdi></div>`);
	const update_current_zoom = () => {
		$w.$main.find(".current-zoom bdi").text(`${magnification * 100}%`);
	};
	$G.on("magnification-changed", update_current_zoom);
	$w.on("close", () => {
		$G.off("magnification-changed", update_current_zoom);
	});

	const $fieldset = $(E("fieldset")).appendTo($w.$main);
	$fieldset.append(`
		<legend>${localize("Zoom to")}</legend>
		<div class="fieldset-body">
			<div class="radio-field"><input type="radio" name="custom-zoom-radio" id="zoom-option-1" aria-keyshortcuts="Alt+1 1" value="1"/><label for="zoom-option-1">${render_access_key("&100%")}</label></div>
			<div class="radio-field"><input type="radio" name="custom-zoom-radio" id="zoom-option-2" aria-keyshortcuts="Alt+2 2" value="2"/><label for="zoom-option-2">${render_access_key("&200%")}</label></div>
			<div class="radio-field"><input type="radio" name="custom-zoom-radio" id="zoom-option-4" aria-keyshortcuts="Alt+4 4" value="4"/><label for="zoom-option-4">${render_access_key("&400%")}</label></div>
			<div class="radio-field"><input type="radio" name="custom-zoom-radio" id="zoom-option-6" aria-keyshortcuts="Alt+6 6" value="6"/><label for="zoom-option-6">${render_access_key("&600%")}</label></div>
			<div class="radio-field"><input type="radio" name="custom-zoom-radio" id="zoom-option-8" aria-keyshortcuts="Alt+8 8" value="8"/><label for="zoom-option-8">${render_access_key("&800%")}</label></div>
			<div class="radio-field"><input type="radio" name="custom-zoom-radio" id="zoom-option-really-custom" value="really-custom"/><label for="zoom-option-really-custom"><input type="number" min="10" max="1000" name="really-custom-zoom-input" class="inset-deep no-spinner" value=""/>%</label></div>
		</div>
	`);
	let is_custom = true;
	$fieldset.find("input[type=radio]").get().forEach((/** @type {HTMLInputElement} */ el) => {
		if (parseFloat(el.value) === magnification) {
			el.checked = true;
			el.focus();
			is_custom = false;
		}
	});
	const $really_custom_radio_option = $fieldset.find("input[value='really-custom']");
	const $really_custom_input = /** @type {JQuery<HTMLInputElement>}*/($fieldset.find("input[name='really-custom-zoom-input']"));

	$really_custom_input.closest("label").on("click", (event) => {
		$really_custom_radio_option.prop("checked", true);
		// If the user clicks on the input, let it get focus naturally, placing the caret where you click.
		// If the user clicks outside it on the label, focus the input and select the text.
		if ($(event.target).closest("input").length === 0) {
			// Why does focusing this input programmatically not lead to the input
			// being focused ultimately after the click?
			// I'm working around this by using requestAnimationFrame (setTimeout would lead to a flicker).
			// What am I working around, though? Is it my os-gui.js library? It has code to focus the
			// last focused control in a window. I didn't see that code in the debugger, but I could've missed it.
			// Debugging without time travel is hard. Maybe I should attack this problem with time travel, using replay.io.
			requestAnimationFrame(() => {
				$really_custom_input[0].focus();
				$really_custom_input[0].select();
			});
			// Maybe this would all be a little simpler if I made the label point to the input.
			// I want the label to have a larger click target, but maybe I can do that with CSS.
		}
	});

	if (is_custom) {
		$really_custom_input.val(magnification * 100);
		$really_custom_radio_option.prop("checked", true);
		$really_custom_input.select();
	}

	$really_custom_radio_option.on("keydown", (event) => {
		if (event.key.match(/^[0-9.]$/)) {
			// Can't set number input to invalid number "." or even "0.",
			// but if we don't prevent the default keydown behavior of typing the letter,
			// we can actually change the focus before the letter is typed!
			// $really_custom_input.val(event.key === "." ? "0." : event.key);
			// $really_custom_input.focus(); // should move caret to end
			// event.preventDefault();
			$really_custom_input.val("").focus();
		}
	});

	// If you tab to the number input and type, it should select the radio button
	// so that your input is actually used.
	$really_custom_input.on("input", () => {
		$really_custom_radio_option.prop("checked", true);
	});

	$fieldset.find("label").css({ display: "block" });

	$w.$Button(localize("OK"), () => {
		let option_val = String($fieldset.find("input[name='custom-zoom-radio']:checked").val());
		let mag;
		if (option_val === "really-custom") {
			option_val = $really_custom_input.val();
			if (`${option_val}`.match(/\dx$/)) { // ...you can't actually type an x; oh well...
				mag = parseFloat(option_val);
			} else if (`${option_val}`.match(/\d%?$/)) {
				mag = parseFloat(option_val) / 100;
			}
			if (isNaN(mag)) {
				please_enter_a_number();
				return;
			}
		} else {
			mag = parseFloat(option_val);
		}

		set_magnification(mag);

		$w.close();
	}, { type: "submit" });
	$w.$Button(localize("Cancel"), () => {
		$w.close();
	});

	$w.center();

	handle_keyshortcuts($w);
}


function toggle_grid() {
	show_grid = !show_grid;
	// $G.trigger("option-changed");
	update_helper_layer();
}

function toggle_thumbnail() {
	show_thumbnail = !show_thumbnail;
	if (!show_thumbnail) {
		$thumbnail_window.hide();
	} else {
		if (!thumbnail_canvas) {
			thumbnail_canvas = make_canvas(108, 92);
			thumbnail_canvas.style.width = "100%";
			thumbnail_canvas.style.height = "100%";
		}
		if (!$thumbnail_window) {
			$thumbnail_window = $Window({
				title: localize("Thumbnail"),
				toolWindow: true,
				resizable: true,
				innerWidth: thumbnail_canvas.width + 4, // @TODO: should the border of $content be included in the definition of innerWidth/Height?
				innerHeight: thumbnail_canvas.height + 4,
				minInnerWidth: 52 + 4,
				minInnerHeight: 36 + 4,
				minOuterWidth: 0, // @FIXME: this shouldn't be needed
				minOuterHeight: 0, // @FIXME: this shouldn't be needed
			});
			$thumbnail_window.addClass("thumbnail-window");
			$thumbnail_window.$content.append(thumbnail_canvas);
			$thumbnail_window.$content.addClass("inset-deep");
			$thumbnail_window.$content.css({ marginTop: "1px" }); // @TODO: should this (or equivalent on titlebar) be for all windows?
			new ResizeObserver(([entry]) => {
				const { inlineSize: width, blockSize: height } = entry.devicePixelContentBoxSize[0];
				if (width && height) { // (0 x 0 while the window is hidden, which drawImage refuses)
					thumbnail_canvas.width = width;
					thumbnail_canvas.height = height;
				}
				update_helper_layer_immediately(); // updates thumbnail (but also unnecessarily the helper layer)
			}).observe(thumbnail_canvas, { box: "device-pixel-content-box" });
			$thumbnail_window.on("close", (e) => {
				e.preventDefault();
				$thumbnail_window.hide();
				show_thumbnail = false;
			});
		}
		$thumbnail_window.show();
	}
	// Currently the thumbnail updates with the helper layer. But it's not part of the helper layer, so this is a bit of a misnomer for now.
	update_helper_layer();
}

function reset_selected_colors() {
	selected_colors = {
		foreground: "#000000",
		background: "#ffffff",
		ternary: "",
	};
	// (Which one is selected in the Just UI stays, as in Windows 11 Paint: D-064 Am. 1.)
	$G.trigger("option-changed");
}

function reset_file() {
	set_file_info(null);
	system_file_handle = null;
	file_name = localize(get_ui_family() === "just" ? "Untitled" : "untitled"); // (each as its Paint)
	file_format = "image/png";
	saved = true;
	update_title();
}

function reset_canvas_and_history() {
	undos.length = 0;
	redos.length = 0;
	current_history_node = root_history_node = make_history_node({
		name: localize("New"),
		icon: "p_blank.png",
	});
	history_node_to_cancel_to = null;

	main_canvas.width = Math.max(1, my_canvas_width);
	main_canvas.height = Math.max(1, my_canvas_height);
	main_ctx.disable_image_smoothing();
	main_ctx.fillStyle = get_empty_color();
	main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	transparency = false;

	current_history_node.picture = take_snapshot();
	current_history_node.transparency = false; // (every step looks back for it: see was_transparent)

	$canvas_area.trigger("resize");
	$G.triggerHandler("history-update"); // update history view
}

function reset_document() {
	reset_file();
	reset_selected_colors();
	reset_canvas_and_history(); // (with newly reset colors)
	set_magnification(default_magnification);
}

// TODO: fix inconsistent use of ancestry metaphor (parent vs futures); could use the term "basis" for the parent, or "children" for the futures
/**
 * @param {Partial<HistoryNode>} fields
 * @returns {HistoryNode}
 */
function make_history_node(fields) {
	return /** @type {HistoryNode} */ ({
		parent: null,
		futures: [],
		timestamp: Date.now(),
		soft: false,
		picture: null,
		layers: null,
		selection_image: null,
		selection_outline: null,
		source_png: null,
		text_tool_font: null,
		tool_transparent_mode: false,
		color_slot: "foreground",
		icon: null,
		...fields,
	});
}

function update_title() {
	document.title = `${file_name} - ${localize("Paint")}`;
}

/**
 * Parse text/uri-list format, keeping only local image URIs (data: and blob:).
 * WHY: loading images from web addresses (Load From URL, paste of a URL) was
 * removed - the app never contacts other origins (D-013). Remote URLs are
 * dropped here, so pasting one shows the normal "can't be inserted" message.
 * data: URIs stay: in-app Copy puts the selection on the clipboard as one.
 * @param {string} text
 * @returns {string[]} URLs
 */
function get_uris(text) {
	// get lines, discarding comments
	const lines = text.split(/[\n\r]+/).filter((line) => line[0] !== "#" && line);
	// discard text with too many lines (likely pasted HTML or something) - may want to revisit this
	if (lines.length > 15) {
		return [];
	}
	// parse URLs, discarding anything that parses as a relative URL
	const uris = [];
	for (let i = 0; i < lines.length; i++) {
		// Relative URLs will throw when no base URL is passed to the URL constructor.
		try {
			const url = new URL(lines[i]);
			if (url.protocol === "data:" || url.protocol === "blob:") {
				uris.push(url.href);
			}
		} catch (_error) { /* ignore */ }
	}
	return uris;
}
/**
 * Load an image from a local URI: a data: URI (in-app copy/paste) or a blob:
 * URI of this origin.
 * WHY only these: upstream also downloaded http(s) URLs, falling back to CORS
 * proxies and the Wayback Machine. That was removed (D-013).
 * @param {string} uri one of get_uris(), which lets no other through
 * @returns {Promise<ImageInfo>}
 * @throws {Error & { code?: string }}
 */
async function load_image_from_uri(uri) {
	if (uri.match(/^blob:/i) && uri.indexOf(`blob:${location.origin}`) === -1) {
		const error = new Error("can't load blob: URI from another domain");
		// @ts-ignore
		error.code = "cross-origin-blob-uri";
		throw error;
	}
	const response = await fetch(uri);
	const blob = await response.blob();
	return await new Promise((resolve, reject) => {
		read_image_file(blob, (error, info) => {
			if (error) {
				reject(error);
			} else {
				resolve(info);
			}
		});
	});
}

/**
 * @param {ImageInfo} info
 * @param {() => void} [callback]
 * @param {() => void} [canceled]
 * @param {boolean} [into_existing_session]
 * @param {boolean} [from_session_load]
 * @param {boolean} [without_asking] nothing is lost
 */
function open_from_image_info(info, callback, canceled, into_existing_session, from_session_load, without_asking) {
	const ask = without_asking ? (/** @type {() => void} */ action) => { action(); } : are_you_sure;
	ask(({ canvas_modified_while_loading } = {}) => {
		deselect();
		cancel();

		if (!into_existing_session) {
			new_local_session(); // (stores the drawing that is left)
		}

		reset_document();

		main_ctx.copy(info.image || info.image_data);
		file_format = info.file_format;
		apply_palette_info(info);
		// WHY no readbacks here (D-035): each full-canvas getImageData of a 4K
		// image costs ~105 ms in Brave (farbling) and adds pixel noise.
		transparency = info.opaque ? false : has_any_transparency(main_ctx);
		current_history_node.transparency = transparency;
		$canvas_area.trigger("resize");
		$G.triggerHandler("view-reset"); // a new picture: the Just UI picks its zoom (D-037)

		current_history_node.name = localize("Open");
		const has_layers = info.layers && get_ui_family() === "just"; // (their own pictures are the history's)
		// The decoded bitmap is the canvas, pixel for pixel; undo draws it back.
		current_history_node.picture = has_layers ? info.layers.list[info.layers.active].picture : info.image instanceof ImageBitmap ? whole_picture(info.image) : take_snapshot();
		current_history_node.icon = "p_open.png";
		// While this state is current, the autosave stores the file itself.
		current_history_node.source_png = info.source_is_png ? info.source_blob : null;
		if (has_layers) {
			restore_layers(info.layers);
		}
		if (info.layers) {
			free_canvas(/** @type {PixelCanvas} */ (info.image)); // (all layers in one, made only to be opened)
		}

		if (canvas_modified_while_loading || !from_session_load) {
			// normally we don't want to autosave if we're loading a session,
			// as this is redundant, but if the user has modified the canvas while loading a session,
			// right now how it works is the session would be overwritten, so if you reloaded, it'd be lost,
			// so we'd better save it.
			// (and we want to save if this is a new session being initialized with an image)
			$G.triggerHandler("session-update"); // autosave
		}
		$G.triggerHandler("history-update"); // update history view

		if (info.source_blob instanceof File) {
			set_file_info(info.source_blob);
			file_name = info.source_blob.name;
		}
		if (info.source_file_handle) {
			system_file_handle = info.source_file_handle;
		}
		if (info.layers && get_ui_family() === "win98") {
			// (A project saved from here would have lost its layers.)
			system_file_handle = null;
			file_name = file_name.replace(/\.paint$/i, "");
			file_format = "image/png";
			if (info.layers.list.length > 1) {
				showMessageBox({ message: localize("The classic interface has no layers, so this is a copy with all of them in one picture. The file was not changed.") });
			}
		}
		saved = true;
		update_title();

		callback?.();
	}, canceled, from_session_load);
}

// Note: This function is part of the API.
/**
 * @param {Blob} file
 * @param {UserFileHandle} [source_file_handle] - none for drag and drop
 */
function open_from_file(file, source_file_handle) {
	// The browser isn't very smart about MIME types.
	// It seems to look at the file extension, but not the actual file contents.
	// This is particularly problematic for files with no extension, where file.type gives an empty string.
	// And the File Access API currently doesn't let us automatically append a file extension,
	// so the user is likely to end up with files with no extension.
	// It's better to look at the file content to determine file type.
	// We do this for image files in read_image_file, and palette files in AnyPalette.js.

	if (file instanceof File && file.name.match(/\.theme(pack)?$/i)) {
		Promise.all([file.text(), load_script("lib/os-gui/parse-theme.js")]).then(([text]) => { load_theme_from_text(text); }, (error) => {
			show_error_message(localize("Paint cannot open this file."), error);
		});
		return;
	}
	// Try loading as an image file first, then as a palette file, but show a combined error message if both fail.
	read_image_file(file, (as_image_error, image_info) => {
		if (as_image_error) {
			load_script("lib/anypalette-0.6.0.js").then(() => {
				AnyPalette.loadPalette(file, (as_palette_error, new_palette) => {
					if (as_palette_error) {
						show_file_format_errors({ as_image_error, as_palette_error });
						return;
					}
					palette = new_palette.map((color) => color.toString());
					$G.triggerHandler("palette-changed");
					window.console?.log(`Loaded palette: ${palette.map(() => "%c\u2588").join("")}`, ...palette.map((color) => `color: ${color};`));
				});
			}, (as_palette_error) => {
				show_file_format_errors({ as_image_error, as_palette_error });
			});
			return;
		}
		image_info.source_file_handle = source_file_handle;
		open_from_image_info(image_info);
	});
}

/**
 * @param {ImageInfo} info
 */
function apply_palette_info(info) {
	if (!enable_palette_loading_from_indexed_images) {
		return;
	}

	if (info.palette) {
		window.console?.log(`Loaded palette from image file: ${info.palette.map(() => "%c\u2588").join("")}`, ...info.palette.map((color) => `color: ${color};`));
		palette = info.palette;
		selected_colors.foreground = palette[0];
		selected_colors.background = palette.length === 14 * 2 ? palette[14] : palette[1]; // first in second row for default sized palette, else second color (debatable behavior; should it find a dark and a light color?)
		$G.trigger("option-changed");
	} else if (monochrome && !info.monochrome) {
		palette = default_palette;
		reset_selected_colors();
	}
	$G.triggerHandler("palette-changed");

	monochrome = info.monochrome;
}

/**
 * @param {string} fileText
 */
function load_theme_from_text(fileText) {
	var cssProperties = parseThemeFileString(fileText);
	if (!cssProperties) {
		show_error_message(localize("Paint cannot open this file."));
		return;
	}
	applyCSSProperties(cssProperties, { recurseIntoIframes: true });

	$G.triggerHandler("theme-load");
}

function file_new() {
	are_you_sure(() => {
		deselect();
		cancel();

		new_local_session(); // (stores the drawing that is left)

		reset_document();
		$G.triggerHandler("view-reset");

		$G.triggerHandler("session-update"); // autosave
	});
}

async function file_open() {
	const { file, fileHandle } = await systemHooks.showOpenFileDialog({ formats: image_formats });
	open_from_file(file, fileHandle);
}

// Native FS API / File Access API allows you to overwrite files, but people are not used to it.
// So we ask them to confirm it the first time.
let acknowledged_overwrite_capability = false;
const confirmed_overwrite_key = "jspaint confirmed overwrite capable";
try {
	acknowledged_overwrite_capability = localStorage[confirmed_overwrite_key] === "true";
} catch (_error) {
	// no localStorage
	// In the year 2033, people will be more used to it, right?
	// This will be known as the "Y2T bug"
	acknowledged_overwrite_capability = Date.now() >= 2000000000000;
}
async function confirm_overwrite_capability() {
	if (acknowledged_overwrite_capability) {
		return true;
	}
	const { $window, promise } = showMessageBox({
		messageHTML: `
			<p>${localize("JuStPaint can now save over existing files.")}</p>
			<p>${localize("Do you want to overwrite the file?")}</p>
			<p>
				<input type="checkbox" id="do-not-ask-me-again-checkbox"/>
				<label for="do-not-ask-me-again-checkbox">${localize("Don't ask me again")}</label>
			</p>
		`,
		buttons: [
			{ label: localize("Yes"), value: "overwrite", default: true },
			{ label: localize("Cancel"), value: "cancel" },
		],
	});
	const result = await promise;
	if (result === "overwrite") {
		acknowledged_overwrite_capability = $window.$content.find("#do-not-ask-me-again-checkbox").prop("checked");
		try {
			localStorage[confirmed_overwrite_key] = acknowledged_overwrite_capability;
		} catch (_error) {
			// no localStorage... @TODO: don't show the checkbox in this case
		}
		return true;
	}
	return false;
}


/**
 * Whether the picture still is the one it was at this call. WHY: writing and reading a file takes seconds for a
 * big picture, and drawing goes on meanwhile, or another drawing is opened.
 * @returns {() => boolean}
 */
function watch_picture() {
	const node = current_history_node;
	const { picture } = node;
	return () => current_history_node === node && node.picture === picture && !pointer_active;
}

function file_save(maybe_saved_callback = () => { }, update_from_saved = true) {
	deselect();
	if (late_text) {
		late_text.then(() => { file_save(maybe_saved_callback, update_from_saved); });
		return;
	}
	// store and use file handle at this point in time, to avoid race conditions
	const save_file_handle = system_file_handle;
	if (!save_file_handle || file_name.match(/\.svg$/i) || (file_format === PROJECT_FORMAT && get_ui_family() === "win98") || is_first_flattening(file_format)) {
		return file_save_as(maybe_saved_callback, update_from_saved);
	}
	// (The name, too: packing a big project takes seconds, and another drawing can be open by then.)
	const [name, root] = [file_name, root_history_node];
	const is_unchanged = watch_picture();
	get_file_blob(file_format).then(async (blob) => {
		// An error may be shown by `systemHooks.writeBlobToHandle`,
		// or it may be unknown whether the save will succeed,
		// so for now: true means definite success, false means failure or cancelation, and undefined means it's unknown.
		const success = await systemHooks.writeBlobToHandle(save_file_handle, blob, name);
		if (root_history_node !== root) {
			return; // (as in file_save_as(): the rest is about the drawing that was saved)
		}
		// When using a file download, where it's unknown whether the save will succeed,
		// we don't want to mark the file as saved, as it would prevent the user from retrying the save.
		// So only mark the file as saved if it's definite.
		if (success !== false && is_unchanged()) {
			saved = true;
		}
		// However, we can still apply format-specific color reduction to the canvas,
		// and call the "maybe saved" callback, which, as the name implies, is intended to handle the uncertainty.
		if (success !== false) {
			set_file_info(blob);
			if (update_from_saved && !keeps_all_pixels(file_format)) {
				update_from_saved_file(blob, is_unchanged);
			}
			maybe_saved_callback();
		}
	});
}

/** The drawings whose user knows by now that a file has no layers, by the start of their history. @type {WeakSet<HistoryNode>} */
const told_about_flattening = new WeakSet(); // (not the start itself: it would keep all of a closed drawing in memory)
/** Whether a file of this format would be this drawing's first one without its layers. @param {string} format_id */
function is_first_flattening(format_id) {
	const layers = get_layers()?.list ?? [];
	return format_id !== PROJECT_FORMAT && (layers.length > 1 || layers[0]?.hidden) && !told_about_flattening.has(root_history_node); // (a layer alone loses nothing)
}
/**
 * @param {() => void} [maybe_saved_callback]
 * @param {boolean} [update_from_saved]
 * @param {string} [format_id] preselected format, e.g. "image/png" (Just UI: File > Save as > PNG picture)
 * @param {boolean} [is_kept] whether the autosave has the layers; only for its call of itself
 */
function file_save_as(maybe_saved_callback = () => { }, update_from_saved = true, format_id = file_format, is_kept = undefined) {
	deselect();
	if (late_text) {
		late_text.then(() => { file_save_as(maybe_saved_callback, update_from_saved, format_id); });
		return;
	}
	if (format_id === PROJECT_FORMAT && get_ui_family() === "win98") {
		format_id = "image/png"; // (D-098: it saves none)
	}
	const is_project = format_id === PROJECT_FORMAT;
	const is_flattening = is_first_flattening(format_id);
	if (is_flattening && is_kept === undefined) {
		import("./sessions.js").then(({ keep_drawing }) => keep_drawing()).then((is_kept) => { file_save_as(maybe_saved_callback, update_from_saved, format_id, is_kept); });
		return;
	}
	if (is_flattening) {
		// (As Windows 11 Paint; here once for each drawing, D-095.)
		showMessageBox({
			title: localize("Save as flattened image?"),
			message: `${localize("The file will have all layers in one picture.")} ${is_kept ? localize("The drawing with its layers stays here: File > Manage storage.") : localize("The drawing with its layers could not be stored here: they are gone when you close it.")}`,
			buttons: [
				{ label: localize("Save as project file"), value: "project", default: true },
				{ label: localize("Continue"), value: "continue" },
				{ label: localize("Cancel"), value: "cancel" },
			],
		}).then((answer) => {
			if (answer === "project") {
				file_save_as(maybe_saved_callback, update_from_saved, PROJECT_FORMAT);
			} else if (answer === "continue") {
				told_about_flattening.add(root_history_node);
				file_save_as(maybe_saved_callback, update_from_saved, format_id);
			}
		});
		return;
	}
	let is_unchanged = () => true;
	let root;
	systemHooks.showSaveFileDialog({
		dialogTitle: localize("Save As"),
		formats: is_project ? project_formats : image_formats,
		defaultFileName: file_name,
		defaultFileFormatID: format_id,
		getBlob: async (new_file_type) => {
			// WHY again: the picture is free while the window is there. What was selected or typed meanwhile was missing
			// in the file (a selection leaves a hole), and the drawing counted as saved.
			deselect();
			await late_text;
			is_unchanged = watch_picture();
			root = root_history_node;
			return get_file_blob(new_file_type);
		},
		savedCallbackUnreliable: ({ newFileName, newFileFormatID, newFileHandle, newBlob }) => {
			if (root_history_node !== root) {
				return; // (another drawing is open by now)
			}
			saved = is_unchanged();
			system_file_handle = newFileHandle;
			file_name = newFileName;
			file_format = newFileFormatID;
			set_file_info(newBlob);
			update_title();
			maybe_saved_callback();
			if (update_from_saved && !keeps_all_pixels(newFileFormatID)) {
				update_from_saved_file(newBlob, is_unchanged);
			}
		},
	});
}

function file_print() {
	print();
}
// WHY an event: Ctrl+P is the browser's own. The page prints its canvas, which has only the active layer.
window.addEventListener("beforeprint", () => {
	if (get_layers()) {
		const whole = make_canvas(whole_canvas());
		whole.className = "main-canvas";
		main_canvas.after(whole);
		main_canvas.style.display = "none";
		window.addEventListener("afterprint", () => {
			whole.remove();
			free_canvas(whole);
			main_canvas.style.display = "";
		}, { once: true });
	}
});

/**
 * Prompts the user to save changes to the document.
 * @param {(info?: { canvas_modified_while_loading?: boolean }) => void} action
 * @param {() => void} [canceled]
 * @param {boolean} [from_session_load]
 */
function are_you_sure(action, canceled, from_session_load) {
	if (saved && !textbox?.editor.text) {
		action();
	} else if (from_session_load) {
		// @FIXME: this dialog is confusingly worded in the best case.
		// It's intended for when the user edits the document while the initial document is loading,
		// which is hard to do, at least for local sessions on my fast new computer.
		// However it's also shown inappropriately if you edit the document and then
		// click an Open link in the Manage Storage dialog in the Electron app
		const root = root_history_node;
		showMessageBox({
			message: localize("You've modified the document while an existing document was loading.\nSave the new document?", file_name),
			buttons: [
				{
					// label: localize("Save"),
					label: localize("Yes"),
					value: "save",
					default: true,
				},
				{
					// label: "Discard",
					label: localize("No"),
					value: "discard",
				},
			],
			// @TODO: not closable with Escape or close button
		}).then((result) => {
			if (root_history_node !== root) {
				return; // (another drawing was opened meanwhile)
			}
			if (result === "save") {
				file_save(action, false);
			} else if (result === "discard") {
				action({ canvas_modified_while_loading: true });
			} else {
				// should not ideally happen
				// but prefer to preserve the previous document,
				// as the user has only (probably) as small window to make changes while loading,
				// whereas there could be any amount of work put into the document being loaded.
				// @TODO: could show dialog again, but making it un-cancelable would be better.
				action();
			}
		});
	} else {
		// The Just UI asks in Windows 11 Paint's words (D-052).
		const just = get_ui_family() === "just";
		showMessageBox({
			title: just ? localize("Do you want to save your work?") : undefined,
			message: localize(just ? "There are unsaved changes in \"%1\"." : "Save changes to %1?", file_name),
			buttons: [
				{
					label: localize(just ? "Save" : "Yes"),
					value: "save",
					default: true,
				},
				{
					label: localize(just ? "Don't save" : "No"),
					value: "discard",
				},
				{
					label: localize("Cancel"),
					value: "cancel",
				},
			],
		}).then((result) => {
			if (result === "save") {
				file_save(action, false);
			} else if (result === "discard") {
				$G.triggerHandler("changes-discarded"); // sessions.js: not asked about at the next start
				action();
			} else {
				canceled?.();
			}
		});
	}
}

function please_enter_a_number() {
	showMessageBox({
		// title: "Invalid Value",
		message: localize("Please enter a number."),
	});
}

// Note: This function is part of the API.
/**
 * @param {string} message
 * @param {Error | string} [error]
 */
function show_error_message(message, error) {
	// Test global error handling resiliency by enabling one or both of these:
	// Promise.reject(new Error("EMIT EMIT EMIT"));
	// throw new Error("EMIT EMIT EMIT");
	// It should fall back to an alert.
	// EMIT stands for "Error Message Itself Test".

	const { $message } = showMessageBox({
		iconID: "error",
		message,
		// windowOptions: {
		// 	innerWidth: 600,
		// },
	});
	// $message.css("max-width", "600px");
	if (error) {
		const $details = $(`<details><summary><span>${localize("Details")}</span></summary></details>`)
			.appendTo($message);

		// Chrome includes the error message in the error.stack string, whereas Firefox doesn't.
		// Also note that there can be Exception objects that don't have a message (empty string) but a name,
		// for instance Exception { message: "", name: "NS_ERROR_FAILURE", ... } for out of memory when resizing the canvas too large in Firefox.
		// Chrome just lets you bring the system to a grating halt by trying to grab too much memory.
		// Firefox does too sometimes.
		const e = /** @type {Error} */(error);
		let error_string = e.stack;
		if (!error_string) {
			error_string = error.toString();
			// Some APIs throw plain objects.
			if (error_string === "[object Object]") {
				try {
					error_string = JSON.stringify(error, null, 2);
				} catch (e) {
					error_string = "Error details could not be stringified: " + e;
				}
			}
		} else if (e.message && error_string.indexOf(e.message) === -1) {
			error_string = `${error.toString()}\n\n${error_string}`;
		} else if (e.name && error_string.indexOf(e.name) === -1) {
			error_string = `${e.name}\n\n${error_string}`;
		}
		$(E("pre"))
			.text(error_string)
			.appendTo($details)
			.css({
				background: "white",
				color: "#333",
				// background: "#A00",
				// color: "white",
				fontFamily: "monospace",
				width: "500px",
				maxWidth: "100%",
				overflow: "auto",
			});
	}
	if (error) {
		window.console?.error?.(message, error);
	} else {
		window.console?.error?.(message);
	}
}

// @TODO: close are_you_sure windows and these Error windows when switching sessions
// because it can get pretty confusing
/** @param {Error & {code: string}} error */
function show_resource_load_error_message(error) {
	const { $window, $message } = showMessageBox({});
	const firefox = navigator.userAgent.toLowerCase().indexOf("firefox") > -1;
	// @TODO: copy & paste vs download & open, more specific guidance
	if (error.code === "cross-origin-blob-uri") {
		$message.html(`
			<p>${localize("Can't load image from address starting with \"blob:\".")}</p>
			<p>${localize(firefox ?
				"Try \"Copy Image\" instead of \"Copy Image Location\"." :
				"Try \"Copy image\" instead of \"Copy image address\"."
			)}</p>
		`);
	} else if (error.code === "html-not-image") {
		$message.html(`
			<p>${localize("Address points to a web page, not an image file.")}</p>
			<p>${localize("Try copying and pasting an image instead of a URL.")}</p>
		`);
	} else if (error.code === "decoding-failure") {
		$message.html(`
			<p>${localize("Address doesn't point to an image file of a supported format.")}</p>
			<p>${localize("Try copying and pasting an image instead of a URL.")}</p>
		`);
	} else {
		// TODO: what to do in Electron? also most users don't know how to check the console
		$message.html(`
			<p>${localize("Failed to load image from URL.")}</p>
			<p>${localize("Check your browser's devtools for details.")}</p>
		`);
	}
	$message.css({ maxWidth: "500px" });
	$window.center(); // after adding content
}
/**
 * @typedef {object} PaletteErrorGroup
 * @property {string} message
 * @property {PaletteErrorObject[]} errors
 *
 * @typedef {object} PaletteErrorObject
 * @property {Error} error
 * @property {{name: string}} __PATCHED_LIB_TO_ADD_THIS__format
 *
 * @param {object} options
 * @param {Error=} options.as_image_error
 * @param {Error|PaletteErrorGroup=} options.as_palette_error
 */
function show_file_format_errors({ as_image_error, as_palette_error }) {
	let html = `
		<p>${localize("Paint cannot open this file.")}</p>
	`;
	if (as_image_error) {
		// TODO: handle weird errors, only show invalid format error if that's what happened
		html += `
			<details>
				<summary>${localize("Bitmap Image")}</summary>
				<p>${localize("This is not a valid bitmap file, or its format is not currently supported.")}</p>
			</details>
		`;
	}
	var entity_map = {
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		'"': "&quot;",
		"'": "&#39;",
		"/": "&#x2F;",
		"`": "&#x60;",
		"=": "&#x3D;",
	};
	const escape_html = (string) => String(string).replace(/[&<>"'`=/]/g, (s) => entity_map[s]);
	const uppercase_first = (string) => string.charAt(0).toUpperCase() + string.slice(1);

	const only_palette_error = as_palette_error && !as_image_error; // update me if there are more error types
	if (as_palette_error) {
		let details;
		if ("errors" in as_palette_error) {
			details = `<ul dir="ltr">${as_palette_error.errors.map((error) => {
				const format = error.__PATCHED_LIB_TO_ADD_THIS__format;
				if (format && error.error) {
					return `<li><b>${escape_html(`${format.name}`)}</b>: ${escape_html(uppercase_first(error.error.message))}</li>`;
				}
				// Fallback for unknown errors
				// @ts-ignore
				return `<li>${escape_html(error.message || error)}</li>`;
			}).join("\n")}</ul>`;
		} else {
			// Fallback for unknown errors
			details = `<p>${escape_html(as_palette_error.message || as_palette_error)}</p>`;
		}
		html += `
			<details>
				<summary>${only_palette_error ? localize("Details") : localize("Palette|*.pal|").split("|")[0]}</summary>
				<p>${localize("Unexpected file format.")}</p>
				${details}
			</details>
		`;
	}
	showMessageBox({
		messageHTML: html,
	});
}

/** @type {OSGUI$Window} */
let $about_paint_window;
const $about_paint_content = $("#about-paint");

/** @type {OSGUI$Window} */
let $news_window;
// Project News is bundled in index.html; nothing is fetched (D-024).
const $this_version_news = $("#news");
// The newest entry's version; "seen" stores it (D-042). Not a date: two
// releases can share one.
const latest_news_version = $this_version_news.find(".news-entry").first().attr("data-version") || "";
const news_seen_key = "jspaint latest news seen";

/**
 * Whether the newest Project News entry has not been opened yet (D-042):
 * the Win98 news indicator and the Just megaphone dot show while it is.
 * Without localStorage it counts as unseen, so the indicator still shows.
 * @returns {boolean}
 */
function is_latest_news_unseen() {
	try {
		return localStorage[news_seen_key] !== latest_news_version;
	} catch (_error) {
		return true;
	}
}

function mark_latest_news_seen() {
	try {
		localStorage[news_seen_key] = latest_news_version;
	} catch (_error) { /* ignore */ }
	// Both UIs listen: opening News anywhere clears the Win98 indicator
	// and the Just dot.
	window.dispatchEvent(new Event("news-seen"));
}

function show_about_paint() {
	if ($about_paint_window) {
		$about_paint_window.close();
	}
	$about_paint_window = $Window({
		title: localize("About JuStPaint"),
		resizable: false,
	});
	$about_paint_window.addClass("about-paint squish");

	$about_paint_window.$content.append($about_paint_content.show()).css({ padding: "15px" });

	$about_paint_window.$Button(localize("OK"), () => {
		$about_paint_window.close();
	})
		.attr("id", "close-about-paint")
		.focus()
		.css({
			float: "right",
			marginBottom: "10px",
		});

	$("#view-project-news").on("click", () => {
		show_news();
	});//.focus();

	// Hack to avoid mis-centering within small screens,
	// due to dynamic width of window when it abuts the right side of the screen
	// (due to line wrapping of text content at the right edge of the screen)
	// TODO: include this in OS-GUI library's centering logic
	$about_paint_window.css({ left: -innerWidth, top: -innerHeight });
	$about_paint_window.center();
}

/** WHY (iPad): after a reload the page would still fill the screen without knowing it, and look broken. */
function exit_fullscreen_if_ios() {
	if ($("html").hasClass("ios")) {
		(document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => { /* it was not full screen */ });
	}
}

// show_about_paint(); // for testing

/** What the Just UI puts beside the news (D-099): the list of the versions, and updates. */
const make_news_side = () => {
	$this_version_news.find(".just-news-picture").remove(); // (its pictures, if it was open in Just before)
	return dialog_hooks?.news_side($this_version_news[0]).catch((error) => {
		window.console?.log("Only the plain news:", error);
		return null;
	});
};
async function show_news() {
	const is_open = () => $news_window && !$news_window.closed;
	// (First, so that the window opens with it.)
	const side = is_open() ? null : await make_news_side();
	if (is_open()) { // (a second one would take the text out of the first)
		$news_window.focus();
		return;
	}
	$news_window = $Window({
		title: localize(side ? "What's new" : "Project News"),
		resizable: false,
	});
	$news_window.addClass("news-window squish");


	$news_window.$content.append(dialog_hooks && side ? side : "", $this_version_news.removeAttr("hidden"));

	$news_window.center();
	$news_window.center(); // @XXX - but it helps tho

	$this_version_news.attr("tabIndex", "-1").focus();
	$news_window.$content.find("input:checked").focus(); // (in Just: the arrow keys go through the versions)

	mark_latest_news_seen();

	// Prevent opening images dropped on news window
	// especially those dragged from the news window itself (accidentally or habitually/idly)
	// TODO: should this be for all windows?
	$news_window.on("dragover", (event) => {
		// the default behavior is to not allow dropping,
		// so don't prevent the default, but do stop propagation
		// so that the global handler doesn't allow the drop
		event.stopPropagation();
	});
	$news_window.on("dragenter", (event) => {
		// same as dragover, but just prevents flickering of the cursor basically,
		// when dragover is already handled
		event.stopPropagation();
	});
	$news_window.on("drop", (event) => {
		event.preventDefault();
		event.stopPropagation();
	});
}


// @TODO: DRY between these functions and open_from_* functions further?

/**
 * @param {Blob} blob
 */
function paste_image_from_file(blob) {
	read_image_file(blob, (error, info) => {
		if (error) {
			show_file_format_errors({ as_image_error: error });
			return;
		}
		paste(info.image || make_canvas(info.image_data));
	});
}

/**
 * @param {string} uri one of get_uris()
 */
function paste_image_from_uri(uri) {
	load_image_from_uri(uri).then((info) => {
		paste(info.image || make_canvas(info.image_data));
	}, (error) => {
		show_resource_load_error_message(error);
	});
}

// Edit > Paste From
async function choose_file_to_paste() {
	const { file } = await systemHooks.showOpenFileDialog({ formats: image_formats });
	if (file.type.match(/^image/)) {
		paste_image_from_file(file);
		return;
	}
	show_error_message(localize("This is not a valid bitmap file, or its format is not currently supported."));
}

/**
 * @param {HTMLImageElement | HTMLCanvasElement | ImageBitmap} img_or_canvas
 */
function paste(img_or_canvas) {

	if (img_or_canvas.width > main_canvas.width || img_or_canvas.height > main_canvas.height) {
		const message = localize("The image in the clipboard is larger than the bitmap.") + "\n" +
			localize("Would you like the bitmap enlarged?");
		showMessageBox({
			message,
			iconID: "question",
			windowOptions: {
				icons: {
					16: "images/windows-16x16.png",
					32: "images/windows-32x32.png",
				},
			},
			buttons: [
				{
					// label: "Enlarge",
					label: localize("Yes"),
					value: "enlarge",
					default: true,
				},
				{
					// label: "Crop",
					label: localize("No"),
					value: "crop",
				},
				{
					label: localize("Cancel"),
					value: "cancel",
				},
			],
		}).then((result) => {
			if (result === "enlarge") {
				// The resize gets its own undoable, as in mspaint
				resize_canvas_and_save_dimensions(
					Math.max(main_canvas.width, img_or_canvas.width),
					Math.max(main_canvas.height, img_or_canvas.height),
					{
						name: "Enlarge Canvas For Paste",
						icon: "p_stretch_both.png",
					}
				);
				if (window.phone_query.matches) {
					$G.triggerHandler("view-reset"); // (a screenshot is as big as the screen: all of it shows, D-090)
				}
				do_the_paste();
				$canvas_area.trigger("resize"); // already taken care of by resize_canvas_and_save_dimensions? or does this hide the main canvas handles?
			} else if (result === "crop") {
				do_the_paste();
			}
		});
	} else {
		do_the_paste();
	}

	function do_the_paste() {
		deselect();
		select_tool(get_tool_by_id(TOOL_SELECT));

		const x = Math.max(0, Math.ceil($canvas_area.scrollLeft() / magnification));
		const y = Math.max(0, Math.ceil(($canvas_area.scrollTop()) / magnification));

		undoable({
			name: localize("Paste"),
			icon: "p_paste.png",
			soft: true,
		}, () => {
			selection = new OnCanvasSelection(x, y, img_or_canvas.width, img_or_canvas.height, img_or_canvas);
		}, () => null);
	}
}

/**
 * Whether the picture was a transparent one in a state of the history: as noted there or before it (see
 * apply_transparency()); nothing noted: as now.
 * @param {HistoryNode} state
 */
const was_transparent = (state) => [state, ...get_history_ancestors(state)].find((node) => node.transparency !== undefined)?.transparency ?? transparency;

/**
 * @param {HistoryNode} target_history_node
 * @param {boolean=} canceling
 */
function go_to_history_node(target_history_node, canceling) {
	let from_history_node = current_history_node;

	if (!target_history_node.picture) {
		if (!canceling) {
			show_error_message("History entry has no image data.");
			window.console?.log("Target history entry has no image data:", target_history_node);
		}
		return;
	}

	// WHY before the target becomes the current state: these can finish a
	// polygon or a stroke, which is a new state after the one being left.
	// And whole copies for it (D-047): a selection drawn back here is not in
	// any state, so what a tool says it changed is not all that changed.
	if (textbox?.editor.text && !canceling) {
		meld_textbox_into_canvas(); // (its text is in no state yet)
		from_history_node = current_history_node;
	}
	leaving_state = true;
	try {
		deselect(true);
		if (!canceling) {
			cancel(true);
			deselect(true); // (a shape that was still being drawn is open now, D-072)
		}
	} finally {
		leaving_state = false;
	}
	// (cancel() finishes a selection or text box that is being dragged out.)
	selection?.destroy();
	selection = null;
	textbox?.destroy();
	textbox = null;

	if (target_history_node !== from_history_node) { // (a gesture taken back has changed nothing)
		saved = false;
	}
	current_history_node = target_history_node;
	transparency = was_transparent(target_history_node);

	draw_snapshot(main_ctx, target_history_node.picture);
	if (target_history_node.selection_image) {
		// @TODO maybe: could store whether a selection is from Free-Form Select
		// so it selects Free-Form Select when you jump to e.g. Move Selection
		// (or could traverse history to figure it out)
		if (target_history_node.name === localize("Free-Form Select")) {
			select_tool(get_tool_by_id(TOOL_FREE_FORM_SELECT));
		} else {
			select_tool(get_tool_by_id(TOOL_SELECT));
		}
		selection = new OnCanvasSelection(
			target_history_node.selection_x,
			target_history_node.selection_y,
			target_history_node.selection_image.width,
			target_history_node.selection_image.height,
			target_history_node.selection_image,
		);
		selection.set_outline(target_history_node.selection_outline);
		if (target_history_node.selection_in_place && get_ui_family() === "just") {
			selection.cut_out_background(); // (what it leaves out may be another color now, or nothing)
		}
	}
	if (target_history_node.textbox_text != null) {
		Object.assign(text_tool_font, target_history_node.text_tool_font);

		selected_colors.foreground = target_history_node.foreground_color;
		selected_colors.background = target_history_node.background_color;
		if (get_ui_family() === "just") { // (the Win98 UI has none to select, and keeps Just's)
			select_color_slot(target_history_node.color_slot);
		}
		tool_transparent_mode = target_history_node.tool_transparent_mode;
		$G.trigger("option-changed");

		select_tool(get_tool_by_id(TOOL_TEXT));
		textbox = new OnCanvasTextBox(
			target_history_node.textbox_x,
			target_history_node.textbox_y,
			target_history_node.textbox_width,
			target_history_node.textbox_height,
			target_history_node.textbox_text,
			target_history_node.textbox_runs,
			target_history_node.textbox_angle,
		);
	}

	undos = get_history_ancestors(target_history_node).reverse();
	// Redo follows the branch that is being left, and in other places the oldest one.
	const old_branch_end = redos[0] ?? from_history_node;
	const old_history_path = new Set([old_branch_end, ...get_history_ancestors(old_branch_end)]);
	redos.length = 0;
	let latest_node = target_history_node;
	while (latest_node.futures.length > 0) {
		latest_node = latest_node.futures.find((node) => old_history_path.has(node)) ?? latest_node.futures[0];
		redos.unshift(latest_node);
	}

	$canvas_area.trigger("resize");
	$G.triggerHandler("session-update"); // autosave
	$G.triggerHandler("history-update"); // update history view
}

// Note: This function is part of the API.
/** Whether go_to_history_node() is finishing what was in progress. */
let leaving_state = false;
/** What the callback of undoable() has made of the layers; undefined: only the active one can have changed. @type {import("./layers.js").Layers | null | undefined} */
let next_layers;
/**
 * Creates an undo point.
 * @param {ActionMetadata} options
 * @param {function=} callback
 * @param {() => import("./picture-snapshots.js").Changed} [get_changed] called
 * after the callback: the part of the picture that changed since the state
 * before. Give it only when that is certain: undo restores nothing else.
 */
function undoable({ name, icon, soft, assume_saved }, callback, get_changed) {
	if (!assume_saved) { // flag is used for undoable file reloading on save, for reduction in color depth
		saved = false;
	}

	const before_callback_history_node = current_history_node;
	next_layers = undefined;
	callback?.();
	const layers = next_layers === undefined ? get_layers() : next_layers;
	if (current_history_node !== before_callback_history_node) {
		show_error_message(`History node switched during undoable callback for ${name}. This shouldn't happen.`);
		window.console?.log(`History node switched during undoable callback for ${name}, from`, before_callback_history_node, "to", current_history_node);
	}

	const picture = take_snapshot(layers ? layers.list[layers.active].picture : current_history_node.picture, leaving_state ? undefined : get_changed?.());

	redos.length = 0;
	undos.push(current_history_node);

	const new_history_node = make_history_node({
		picture,
		layers: layers && with_active(layers, picture),
		selection_image: selection && selection.get_image(),
		selection_outline: selection && selection.outline,
		selection_x: selection && selection.x,
		selection_y: selection && selection.y,
		selection_in_place: Boolean(selection?.place),
		textbox_text: textbox && textbox.editor.text,
		textbox_runs: textbox?.editor.runs,
		textbox_x: textbox && textbox.x,
		textbox_y: textbox && textbox.y,
		textbox_width: textbox && textbox.width,
		textbox_height: textbox && textbox.height,
		textbox_angle: textbox && textbox.angle,
		text_tool_font: JSON.parse(JSON.stringify(text_tool_font)),
		tool_transparent_mode,
		foreground_color: selected_colors.foreground,
		background_color: selected_colors.background,
		color_slot: get_color_slots().main,
		parent: current_history_node,
		name,
		icon,
		soft,
	});
	current_history_node.futures.push(new_history_node);
	current_history_node = new_history_node;

	$G.triggerHandler("history-update"); // update history view

	$G.triggerHandler("session-update"); // autosave
}
/**
 * @param {ActionMetadataUpdate} undoable_meta
 * @param {()=> void} undoable_action
 * @param {() => import("./picture-snapshots.js").Changed} [get_changed] as for `undoable`
 */
function make_or_update_undoable(undoable_meta, undoable_action, get_changed) {
	if (current_history_node.futures.length === 0 && undoable_meta.match(current_history_node)) {
		undoable_action();
		set_picture(current_history_node, extend_snapshot(current_history_node.picture, current_history_node.parent?.picture ?? null, get_changed?.()));
		current_history_node.source_png = null; // the canvas no longer matches the file (D-035)
		current_history_node.selection_image = selection && selection.get_image();
		current_history_node.selection_outline = selection && selection.outline;
		current_history_node.selection_x = selection && selection.x;
		current_history_node.selection_y = selection && selection.y;
		current_history_node.selection_in_place = Boolean(selection?.place);
		if (undoable_meta.update_name) {
			current_history_node.name = undoable_meta.name;
		}
		$G.triggerHandler("history-update"); // update history view
	} else {
		undoable(undoable_meta, undoable_action, get_changed);
	}
}
/**
 * In the callback of undoable(): what changes the size of the picture does so with every layer (D-094).
 * @param {() => void} change draws on `main_canvas`
 */
function on_every_layer(change) {
	next_layers = change_every_layer(change) ?? undefined;
}
/**
 * A step that changes the layers themselves, not what is on one of them (D-094). A plain picture gets
 * layers with its first one.
 * @param {string} name
 * @param {(layers: import("./layers.js").Layers) => import("./layers.js").Layers} change
 */
function change_layers(name, change) {
	if (pointer_active) {
		return; // (a key during a stroke)
	}
	deselect(); // (what is open goes to the layer it was made on)
	cancel();
	if (late_text) {
		late_text.then(() => { change_layers(name, change); });
		return;
	}
	const layers = change(layers_or_one());
	undoable({ name, icon: "p_blank.png" }, () => {
		next_layers = layers;
		draw_snapshot(main_ctx, layers.list[layers.active].picture);
	}, () => null);
	// Nothing is painted white from now on: the background is under the layers.
	transparency = current_history_node.transparency = true;
}
/** For the Win98 UI, which has no layers: the drawing with them stays in the autosave (D-095). @param {boolean} is_kept whether it is there */
function open_flattened_copy(is_kept) {
	deselect();
	if (late_text) {
		late_text.then(() => { open_flattened_copy(is_kept); });
		return;
	}
	const image = make_canvas(whole_canvas());
	const is_project = file_format === PROJECT_FORMAT;
	const [name, format, was_saved] = [is_project ? file_name.replace(/\.paint$/i, "") : file_name, is_project ? "image/png" : file_format, saved];
	open_from_image_info(/** @type {ImageInfo} */ (/** @type {unknown} */ ({ image, file_format: format })), () => {
		file_name = name;
		saved = was_saved;
		update_title();
	}, undefined, false, false, true);
	if (!is_kept) {
		return; // (that was asked)
	}
	showMessageBox({ message: localize("The classic interface has no layers, so this is a copy with all of them in one picture. The drawing with its layers is in File > Manage Storage.") });
}
/** For a drawing that was just opened from the autosave, which has all of it as one picture so far. @param {import("./layers.js").Layers} layers */
function restore_layers(layers) {
	Object.assign(current_history_node, { layers, picture: layers.list[layers.active].picture, transparency: true, source_png: null });
	transparency = true;
	draw_snapshot(main_ctx, current_history_node.picture);
	$G.triggerHandler("history-update");
	$G.triggerHandler("view-reset");
}
/**
 * Another layer becomes the active one. No step of its own: Redo stays.
 * @param {number} active
 */
function select_layer(active) {
	if (pointer_active || active === (get_layers()?.active ?? 0)) { // (a plain picture has one)
		return;
	}
	deselect();
	cancel();
	if (late_text) {
		late_text.then(() => { select_layer(active); });
		return;
	}
	const node = current_history_node;
	node.layers = { ...node.layers, active };
	node.picture = node.layers.list[active].picture;
	draw_snapshot(main_ctx, node.picture);
	$G.triggerHandler("session-update");
	$G.triggerHandler("history-update");
}

/**
 * One step of Undo or Redo; soft states are skipped.
 * @param {HistoryNode[]} states `undos` or `redos`, not empty (go_to_history_node() makes both anew)
 */
function step_through_history(states) {
	go_to_history_node(states.filter((node) => !node.soft).at(-1) ?? states[0]);
}
function undo() {
	if (pointer_active && history_node_to_cancel_to) {
		// With the button still down it takes back what is being drawn, not the step before too.
		go_to_history_node(history_node_to_cancel_to);
	} else if (textbox?.editor.text && current_history_node.textbox_text == null) {
		go_to_history_node(current_history_node); // (the text is no step yet: it goes, and what was drawn before stays)
	} else if (undos.length > 0) {
		step_through_history(undos);
	}
}

// @TODO: use Clippy.js instead for potentially annoying tips
/** @type {OSGUI$Window} */
let $document_history_prompt_window;
function redo() {
	if (redos.length < 1) {
		if ($document_history_prompt_window) {
			$document_history_prompt_window.close();
		}
		if (!$document_history_window || $document_history_window.closed) {
			$document_history_prompt_window = showMessageBox({
				title: localize("Redo"),
				messageHTML: localize("To view all branches of the history tree, click <b>Edit > History</b>."),
				iconID: "info",
			}).$window;
		}
		return;
	}
	step_through_history(redos);
}

/**
 * @param {HistoryNode} node
 * @returns {HistoryNode[]} ancestors
 */
function get_history_ancestors(node) {
	const ancestors = [];
	for (node = node.parent; node; node = node.parent) {
		ancestors.push(node);
	}
	return ancestors;
}

/** @type {OSGUI$Window} */
let $document_history_window;
// setTimeout(show_document_history, 100);
/** @typedef {{ left: string, top: string }} WindowPlace CSS lengths */
/**
 * @param {OSGUI$Window} $w
 * @param {WindowPlace} [place] of the window it stands in for (D-091); without one: the middle
 */
function place_window($w, place) {
	if (place) {
		$w.css(place);
		$w.bringTitleBarInBounds();
	} else {
		$w.center();
	}
}
/** Which call of show_document_history() is the last one: another UI can come while a window loads. */
let history_calls = 0;
/** @param {WindowPlace} [place] see place_window() */
async function show_document_history(place) {
	const call = ++history_calls;
	if ($document_history_prompt_window) {
		$document_history_prompt_window.close();
	}
	const $before = $document_history_window;
	if (dialog_hooks) {
		const $w = await dialog_hooks.history(place);
		if (call !== history_calls) {
			$w.close(); // (the later call has opened one by now)
			return;
		}
		$document_history_window = $w;
	}
	if ($before && !$before.closed) { // (Just's is loaded now: no gap between the two)
		$before.close();
	}
	if (dialog_hooks) {
		return;
	}
	const $w = $document_history_window = $Window({
		title: localize("Document History"),
		resizable: false,
	});
	// $w.prependTo("body").css({position: ""});
	$w.addClass("history-window squish");
	$w.$content.html(`
		<label>
			<select id="history-view-mode" class="inset-deep">
				<option value="linear">${localize("Linear timeline")}</option>
				<option value="tree">${localize("Tree")}</option>
			</select>
		</label>
		<div class="history-view" tabIndex="0"></div>
	`);

	const $history_view = $w.$content.find(".history-view");
	$history_view.focus();

	let previous_scroll_position = 0;

	let rendered_$entries = [];
	let current_$entry;

	let $mode_select = $w.$content.find("#history-view-mode");
	$mode_select.css({
		margin: "10px",
	});
	let mode = $mode_select.val();
	$mode_select.on("change", () => {
		mode = $mode_select.val();
		render_tree();
	});

	/**
	 * @param {HistoryNode} node
	 */
	function render_tree_from_node(node) {
		const $entry = $(`
			<div class="history-entry">
				<div class="history-entry-icon-area"></div>
				<div class="history-entry-name"></div>
			</div>
		`);
		// (Some names are in the user's language already, others are localized only here.)
		const name = localize(node.name || "Unknown");
		$entry.find(".history-entry-name").text(node === root_history_node ? localize("%1 (Start of History)", name) : name);
		$entry.find(".history-entry-icon-area").append(...[node.icon ?? []].flat().map((file_name, i, { length }) => {
			const image = new Image();
			image.src = `help/${file_name}`;
			if (length > 1) { // (a half of each)
				Object.assign(image.style, { width: "8px", height: "16px", objectFit: "none", objectPosition: `${-8 * i}px 0` });
			}
			return image;
		}));
		if (mode === "tree") {
			$entry.css({
				marginInlineStart: `${get_history_ancestors(node).length * 8}px`,
			});
		}
		if (node === current_history_node) {
			$entry.addClass("current");
			current_$entry = $entry;
			requestAnimationFrame(() => {
				// scrollIntoView causes <html> to scroll when the window is partially offscreen,
				// despite overflow: hidden on html and body, so it's not an option.
				$history_view[0].scrollTop =
					Math.min(
						$entry[0].offsetTop,
						Math.max(
							previous_scroll_position,
							$entry[0].offsetTop - $history_view[0].clientHeight + $entry.outerHeight()
						)
					);
			});
		} else if (undos.includes(node)) {
			$entry.addClass("ancestor-of-current");
		}
		for (const sub_node of node.futures) {
			render_tree_from_node(sub_node);
		}
		$entry.on("click", () => {
			go_to_history_node(node);
		});
		// @ts-ignore  (TODO: maybe don't tack properties onto objects so much!)
		$entry.history_node = node;
		rendered_$entries.push($entry);
	}
	const render_tree = () => {
		previous_scroll_position = $history_view.scrollTop();
		$history_view.empty();
		rendered_$entries = [];
		render_tree_from_node(root_history_node);
		if (mode === "linear") {
			rendered_$entries.sort(($a, $b) => $a.history_node.timestamp - $b.history_node.timestamp);
		} else {
			rendered_$entries.reverse();
		}
		rendered_$entries.forEach(($entry) => {
			$history_view.append($entry);
		});
	};
	render_tree();

	// This is different from Ctrl+Z/Ctrl+Shift+Z because it goes over all branches of the history tree, chronologically,
	// not just one branch.
	const go_by = (index_delta) => {
		const from_index = rendered_$entries.indexOf(current_$entry);
		const to_index = from_index + index_delta;
		if (rendered_$entries[to_index]) {
			rendered_$entries[to_index].click();
		}
	};
	$history_view.on("keydown", (event) => {
		if (!event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
			if (event.key === "ArrowDown" || event.key === "Down") {
				go_by(1);
				event.preventDefault();
			} else if (event.key === "ArrowUp" || event.key === "Up") {
				go_by(-1);
				event.preventDefault();
			}
		}
	});

	$G.on("history-update", render_tree);
	$w.on("close", () => {
		$G.off("history-update", render_tree);
	});

	place_window($w, place);
}

/** Which call of renew_windows() is the last one. */
let renewals = 0;
/**
 * The UI family has changed: an open window stays open where it is, as the new family's version
 * of it (D-091). The others are the same in both and only change their look.
 */
async function renew_windows() {
	const renewal = ++renewals;
	const focused = document.activeElement;
	if ($news_window && !$news_window.closed) {
		$news_window.$content.find(".just-news-side").remove();
		const side = await make_news_side();
		if (renewal !== renewals) {
			return; // (the UI has changed again)
		}
		$news_window.$content.prepend(side ?? "");
		$news_window.title(localize(side ? "What's new" : "Project News"));
		const { right, bottom } = $news_window[0].getBoundingClientRect();
		if (right > innerWidth || bottom > innerHeight) { // (in Just it is bigger)
			$news_window.center();
		}
	}
	if ($document_history_window && !$document_history_window.closed) {
		const { left, top } = $document_history_window[0].style;
		await show_document_history({ left, top });
	}
	if (focused === document.body) {
		// (It cannot take the focus back. In the new window the keys would be that window's.)
		/** @type {HTMLElement} */ (document.activeElement)?.blur();
	} else if (focused instanceof HTMLElement && focused.isConnected) {
		focused.focus({ preventScroll: true });
	}
}

/**
 * Cancel the current tool gesture, if any.
 * Note: this function should be idempotent. `cancel(); cancel();` should do the same thing as `cancel();`
 * @param {boolean} [going_to_history_node]
 * @param {boolean} [discard_document_state]
 */
function cancel(going_to_history_node, discard_document_state) {
	if (!history_node_to_cancel_to) {
		return;
	}

	// For two finger panning, I want to prevent history nodes from being created,
	// for performance, and to avoid cluttering the history.
	// (And also so if you undo and then pan, you can still redo (without accessing the nonlinear history window).)
	// Most tools create undoables on pointerup, in which case we can prevent them from being created,
	// but Fill tool creates on pointerdown, so we need to delete a history node in that case.
	// Select tool can create multiple undoables before being cancelled (for moving/resizing/inverting/smearing),
	// but only the last should be discarded due to panning. (All of them should be undone you hit Esc. But not deleted.)
	const history_node_to_discard = (
		discard_document_state &&
		current_history_node.parent && // can't discard the root node
		current_history_node !== history_node_to_cancel_to && // can't discard what will be the active node
		current_history_node.futures.length === 0 // prevent discarding whole branches of history if you go back in history and then pan / hit Esc
	) ? current_history_node : null;

	// console.log("history_node_to_discard", history_node_to_discard, "current_history_node", current_history_node, "history_node_to_cancel_to", history_node_to_cancel_to);

	// history_node_to_cancel_to = history_node_to_cancel_to || current_history_node;
	$G.triggerHandler("pointerup", ["canceling", discard_document_state]);
	for (const selected_tool of selected_tools) {
		selected_tool.cancel?.();
	}
	if (!going_to_history_node) {
		if (history_node_to_discard) {
			// (Before going back, which looks for what Redo can reach.)
			const { parent } = history_node_to_discard;
			parent.futures = parent.futures.filter((node) => node !== history_node_to_discard);
		}
		go_to_history_node(history_node_to_cancel_to, true);
	}
	history_node_to_cancel_to = null;
	update_helper_layer();
}
/**
 * @param {boolean} [going_to_history_node]
 */
function meld_selection_into_canvas(going_to_history_node) {
	const changed = box_of(selection);
	selection.draw();
	selection.destroy();
	selection = null;
	if (!going_to_history_node) {
		undoable({
			name: "Deselect",
			icon: get_tool_by_id(TOOL_SELECT).help_icon,
		}, () => { }, () => changed);
	}
}
/** While the last letters of a text that was put down are not on the picture yet: a file waits for them. @type {Promise<void> | null} */
let late_text = null;
/**
 * @param {boolean} [going_to_history_node]
 */
function meld_textbox_into_canvas(going_to_history_node) {
	if (textbox.editor.text && !going_to_history_node) {
		const box = textbox;
		const { image, late_image } = box;
		/** @param {HTMLImageElement | null} image (the last one that is there may be bigger than the box) */
		const get_changed = (image) => box_of(box.get_area(Math.max(box.width, image?.width ?? 0), Math.max(box.height, image?.height ?? 0)));
		undoable({
			name: localize("Text"),
			icon: get_tool_by_id(TOOL_TEXT).help_icon,
			soft: true,
		}, () => { }, () => null);
		undoable({
			name: "Finish Text",
			icon: get_tool_by_id(TOOL_TEXT).help_icon,
		}, () => {
			box.draw_on(main_ctx);
			box.destroy();
			textbox = null;
		}, () => get_changed(image));
		// WHY: on a slow computer the last letters may still be on their way (an image that loads) when
		// the box is put down: they come into the same step.
		const finished = current_history_node;
		if (late_image) {
			const drawn = late_text = new Promise((done) => {
				late_image.addEventListener("load", () => { done(true); });
				late_image.addEventListener("error", () => { done(false); });
			}).then((has_loaded) => {
				if (late_text === drawn) {
					late_text = null;
				}
				if (has_loaded && current_history_node === finished) {
					make_or_update_undoable({ match: () => true, name: finished.name, icon: finished.icon }, () => {
						draw_snapshot(main_ctx, finished.parent.picture);
						box.draw_text(main_ctx, late_image);
					}, () => union(get_changed(image), get_changed(late_image)));
					update_helper_layer();
					$G.triggerHandler("session-update");
				}
			});
		}
	} else {
		textbox.destroy();
		textbox = null;
	}
}
/**
 * @param {boolean} [going_to_history_node]
 */
function deselect(going_to_history_node) {
	if (selection) {
		meld_selection_into_canvas(going_to_history_node);
	}
	if (textbox) {
		meld_textbox_into_canvas(going_to_history_node);
	}
	for (const selected_tool of selected_tools) {
		selected_tool.end?.(main_ctx);
	}
}

/**
 * Escape in the Just UI, as in Windows 11 Paint (D-097): the selection goes, with all that was done to it since it was
 * made or pasted, or the open text. Different from there: Redo brings it back.
 */
function take_back() {
	if (textbox?.editor.text) {
		undoable({ // (its text is in no state yet)
			name: localize("Text"),
			icon: get_tool_by_id(TOOL_TEXT).help_icon,
			soft: true,
		}, () => { }, () => null);
	}
	let state = current_history_node;
	while (state.parent && (state.selection_image || state.textbox_text != null)) {
		state = state.parent;
	}
	go_to_history_node(state, true);
}

/**
 * @param {{name?: string, icon?: string | string[]}} [meta] - overrides certain properties of ActionMetadata
 */
function delete_selection(meta = {}) {
	if (selection) {
		undoable({
			name: meta.name || localize("Clear Selection"), //"Delete", (I feel like "Clear Selection" is unclear, could mean "Deselect")
			icon: meta.icon || "p_delete.png",
			// soft: @TODO: conditionally soft?,
		}, () => {
			selection.lift();
			selection.destroy();
			selection = null;
		}, () => null); // (the hole is there since the selection was made)
	}
}
function select_all() {
	deselect();
	select_tool(get_tool_by_id(TOOL_SELECT));

	undoable({
		name: localize("Select All"),
		icon: get_tool_by_id(TOOL_SELECT).help_icon,
		soft: true,
	}, () => {
		selection = new OnCanvasSelection(0, 0, main_canvas.width, main_canvas.height);
	});
}

/** What lies outside of a free-form shape goes. @param {SelectionOutline} outline @param {number} width @param {number} height */
function cut_to_outline({ points, width: outline_width, height: outline_height }, width, height) {
	main_ctx.save();
	main_ctx.globalCompositeOperation = "destination-in";
	main_ctx.scale(width / outline_width, height / outline_height);
	main_ctx.beginPath();
	points.forEach(({ x, y }) => { main_ctx.lineTo(x, y); });
	main_ctx.fill();
	main_ctx.restore();
}
/**
 * Crops the picture to the selection (Windows 11 Paint's Crop, D-037 D6):
 * the picture becomes the selection's rectangle, with what the selection
 * shows. Where a free-form selection has no pixels: the background color, or
 * transparency on a transparent picture (as new room from a resize).
 * The new size is not stored as the default for new pictures.
 */
function crop_to_selection() {
	if (!selection) {
		return;
	}
	undoable({
		name: "Crop",
		icon: get_tool_by_id(TOOL_SELECT).help_icon,
	}, () => {
		// The selection's own pixels: with "transparent selection" on, its
		// canvas leaves out color 2, which would turn white here.
		const { source_canvas: content, x, y, width, height } = selection;
		const [new_width, new_height] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
		const { outline } = selection;
		on_every_layer(() => { // (the active one: below)
			change_canvas_size(x, y, new_width, new_height);
			if (outline && get_layers()) {
				cut_to_outline(outline, new_width, new_height);
			}
		});
		main_canvas.width = new_width;
		main_canvas.height = new_height;
		main_ctx.disable_image_smoothing();
		// Outside a free-form shape: white whatever color 2 is, as Windows 11
		// Paint (owner, VM; D-037 amendment after Q53); a transparent picture
		// stays transparent there.
		if (!transparency) {
			main_ctx.fillStyle = "white";
			main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
		}
		main_ctx.drawImage(content, 0, 0, main_canvas.width, main_canvas.height);
		selection.destroy();
		selection = null;
		$canvas_area.trigger("resize");
	});
}

/**
 * Inverts the selection (Windows 11 Paint, D-037 D6): the new selection is the
 * whole picture except where the old one was (a hole in its shape: its
 * rectangle, or a free-form selection's outline). The old selection is first
 * put down where it is. Like Select all, the new one holds the whole picture;
 * as for a free-form selection, only its box (the picture's edge) is outlined.
 */
function invert_selection() {
	if (!selection) {
		return;
	}
	// The old selection's shape: its pixels' alpha (a rectangle selection's is
	// opaque; a free-form one's is its outline). On a transparent picture,
	// transparent pixels inside it count as outside, which shows no difference.
	const { x, y, width, height } = selection;
	const shape = shape_of(selection.source_canvas);
	deselect();
	undoable({
		name: "Invert Selection",
		icon: get_tool_by_id(TOOL_SELECT).help_icon,
		soft: true,
	}, () => {
		const cutout = make_canvas(main_canvas);
		cutout.ctx.globalCompositeOperation = "destination-out";
		cutout.ctx.drawImage(shape, x, y, width, height);
		free_canvas(shape);
		selection = new OnCanvasSelection(0, 0, main_canvas.width, main_canvas.height, cutout);
		selection.cut_out_background();
	});
}

const ctrlOrCmd = /(Mac|iPhone|iPod|iPad)/i.test(navigator.platform) ? "\u2318" : "Ctrl";
const recommendationForClipboardAccess = `Please use the keyboard: ${ctrlOrCmd}+C to copy, ${ctrlOrCmd}+X to cut, ${ctrlOrCmd}+V to paste. If keyboard is not an option, try using Chrome version 76 or higher.`;
/**
 * @param {string} commandId
 */
function try_exec_command(commandId) {
	if (document.queryCommandEnabled(commandId)) { // not a reliable source for whether it'll work, if I recall
		document.execCommand(commandId);
		if (!navigator.userAgent.includes("Firefox") || commandId === "paste") {
			show_error_message(`That ${commandId} probably didn't work. ${recommendationForClipboardAccess}`);
		}
	} else {
		show_error_message(`Cannot perform ${commandId}. ${recommendationForClipboardAccess}`);
	}
}

/**
 * @param {"read" | "readText" | "write" | "writeText"} method of navigator.clipboard
 * @param {string} commandId
 * @param {boolean} [execCommandFallback]
 * @returns {boolean} false: the browser does not have it, and that was dealt with
 */
function can_use_clipboard(method, commandId, execCommandFallback) {
	if (navigator.clipboard?.[method]) {
		return true;
	}
	if (execCommandFallback) {
		try_exec_command(commandId);
	} else {
		show_error_message(`${localize("Error getting the Clipboard Data!")} ${recommendationForClipboardAccess}`);
	}
	return false;
}

function getSelectionText() {
	const field = document.activeElement;
	if (
		field instanceof HTMLTextAreaElement ||
		(field instanceof HTMLInputElement && /^(?:text|search|password|tel|url)$/.test(field.type))
	) {
		return field.value.slice(field.selectionStart, field.selectionEnd);
	}
	return window.getSelection().toString();
}

/** What Cut and Copy take: the selection; in the Just UI without one the whole picture (the active layer), as in Windows 11 Paint (D-097). */
function get_canvas_to_copy() {
	if (selection) {
		return selection.canvas;
	}
	const layers = get_layers();
	const is_busy = textbox || pointer_active || (selected_tool.draw_points && selected_tool.points.length > 0); // (a curve or a polygon that is not finished)
	// (Different from there: a hidden layer is not emptied, nobody would see it.)
	return get_ui_family() === "just" && !is_busy && !layers?.list[layers.active].hidden && !getSelectionText() ? main_canvas : null;
}
let pictures_copied = 0;
/**
 * To the browser's clipboard, as it is now.
 * WHY in the autosave's Worker, not with toBlob(): that one waits until the page has nothing else to do, after Cut
 * for a second and more, and a quick Ctrl+V pasted what had been copied before.
 * @param {PixelCanvas} canvas
 */
async function copy_picture(canvas) {
	const number = ++pictures_copied;
	const copy = make_canvas(canvas); // (Cut empties it right away)
	try {
		const { encode_unless_blank } = await import("./sessions.js");
		const blob = await encode_unless_blank(copy, undefined, -1);
		if (number === pictures_copied) { // (else a newer one is on its way, or there already)
			await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
		}
	} catch (error) {
		show_error_message(localize("Failed to copy to the Clipboard."), error);
	}
	free_canvas(copy);
}
/** The second half of Cut. */
function delete_what_was_cut() {
	if (get_canvas_to_copy()) {
		(selection ? delete_selection : clear)({
			name: localize("Cut"),
			icon: "p_cut.png",
		});
	}
}
/**
 * @param {boolean} [execCommandFallback]
 */
function edit_copy(execCommandFallback) {
	if (late_text) {
		late_text.then(() => { edit_copy(execCommandFallback); });
		return;
	}
	const text = getSelectionText();
	const canvas = get_canvas_to_copy();

	if (text.length > 0) {
		if (can_use_clipboard("writeText", "copy", execCommandFallback)) {
			navigator.clipboard.writeText(text);
		}
	} else if (canvas && can_use_clipboard("write", "copy", execCommandFallback)) {
		copy_picture(canvas);
	}
}
/**
 * @param {boolean} [execCommandFallback]
 */
function edit_cut(execCommandFallback) {
	if (late_text) {
		late_text.then(() => { edit_cut(execCommandFallback); });
		return;
	}
	if (!can_use_clipboard("write", "cut", execCommandFallback)) {
		return;
	}
	edit_copy();
	delete_what_was_cut();
}
/**
 * @param {boolean} [execCommandFallback]
 */
async function edit_paste(execCommandFallback) {
	if (textbox?.editor.paste && textbox.$editor[0].contains(document.activeElement) && navigator.clipboard?.read) {
		// An editor with styles (D-045) gets what a paste event would bring.
		try {
			const data = new DataTransfer();
			for (const item of await navigator.clipboard.read()) {
				for (const type of item.types.filter((type) => type.startsWith("text/"))) {
					data.setData(type, await (await item.getType(type)).text());
				}
			}
			textbox?.editor.paste?.(data);
		} catch (error) {
			show_error_message(localize("Error getting the Clipboard Data!"), error);
		}
		return;
	}
	if (
		document.activeElement instanceof HTMLInputElement ||
		document.activeElement instanceof HTMLTextAreaElement
	) {
		if (can_use_clipboard("readText", "paste", execCommandFallback)) {
			const clipboardText = await navigator.clipboard.readText();
			document.execCommand("InsertText", false, clipboardText);
		}
		return;
	}
	if (!can_use_clipboard("read", "paste", execCommandFallback)) {
		return;
	}
	try {
		const clipboardItems = await navigator.clipboard.read();
		const blob = await clipboardItems[0].getType("image/png");
		paste_image_from_file(blob);
	} catch (error) {
		if (error.name === "NotFoundError") {
			try {
				const uris = get_uris(await navigator.clipboard.readText());
				if (uris.length > 0) {
					paste_image_from_uri(uris[0]);
				} else {
					// @TODO: should I just make a textbox instead?
					show_error_message(localize("The information on the Clipboard can't be inserted into Paint."));
				}
			} catch (error) {
				show_error_message(localize("Error getting the Clipboard Data!"), error);
			}
		} else {
			show_error_message(localize("Error getting the Clipboard Data!"), error);
		}
	}
}

function image_invert_colors() {
	apply_image_transformation({
		name: localize("Invert Colors"),
		icon: "p_invert.png",
	}, (_original_canvas, original_ctx, _new_canvas, new_ctx) => {
		const monochrome_info = monochrome && detect_monochrome(original_ctx);
		if (monochrome && monochrome_info.isMonochrome) {
			invert_monochrome(original_ctx, new_ctx, monochrome_info);
		} else {
			invert_rgb(original_ctx, new_ctx);
		}
		// (The shape stays: a free-form selection keeps its outline.)
	}, (outline) => outline);
}

/** @param {{ name?: string, icon?: string | string[] }} [meta] */
function clear(meta = {}) {
	deselect();
	cancel();
	undoable({
		name: meta.name ?? localize("Clear Image"),
		icon: meta.icon ?? "p_blank.png",
	}, () => {
		if (transparency) {
			main_ctx.clearRect(0, 0, main_canvas.width, main_canvas.height);
		} else {
			main_ctx.fillStyle = get_empty_color();
			main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
		}
	});
}

let cleanup_bitmap_view = () => { };
function view_bitmap() {
	cleanup_bitmap_view();

	const bitmap_view_div = document.createElement("div");
	bitmap_view_div.classList.add("bitmap-view", "inset-deep");
	document.body.appendChild(bitmap_view_div);
	$(bitmap_view_div).css({
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		position: "fixed",
		top: "0",
		left: "0",
		width: "100%",
		height: "100%",
		zIndex: "9999",
		background: "var(--Background)",
	});
	if (bitmap_view_div.requestFullscreen) {
		// WHY the catch: a key or click that closes the view before the
		// browser grants full screen (e.g. F11 pressed twice quickly) removes
		// the element, and the request then rejects with "Element is not
		// connected" - an "Internal application error" for nothing. The view
		// is already gone, so there is nothing to do.
		bitmap_view_div.requestFullscreen()?.catch?.(() => { });
	} else if (bitmap_view_div.webkitRequestFullscreen) {
		bitmap_view_div.webkitRequestFullscreen();
	}

	let got_fullscreen = false;
	let iid = setInterval(() => {
		// In Chrome, if the page is already fullscreen, and you requestFullscreen,
		// hitting Esc will change document.fullscreenElement without triggering the fullscreenchange event!
		// It doesn't trigger a keydown either.
		if (document.fullscreenElement === bitmap_view_div || document.webkitFullscreenElement === bitmap_view_div) {
			got_fullscreen = true;
		} else if (got_fullscreen) {
			cleanup_bitmap_view();
		}
	}, 100);
	cleanup_bitmap_view = () => {
		document.removeEventListener("fullscreenchange", onFullscreenChange);
		document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
		document.removeEventListener("keydown", onKeyDown);
		document.removeEventListener("mousedown", onMouseDown);
		// If you have e.g. the Help window open,
		// and right click to close the View Bitmap, with the mouse over the window,
		// this needs a delay to cancel the context menu.
		setTimeout(() => {
			document.removeEventListener("contextmenu", onContextMenu);
		}, 100);
		clearInterval(iid);
		if (document.fullscreenElement === bitmap_view_div || document.webkitFullscreenElement === bitmap_view_div) {
			if (document.exitFullscreen) {
				document.exitFullscreen();
			} else if (document.webkitExitFullscreen) {
				document.webkitExitFullscreen();
			}
		}
		bitmap_view_div.remove();
		free_canvas(view);
		cleanup_bitmap_view = () => { };
	};
	document.addEventListener("fullscreenchange", onFullscreenChange, { once: true });
	document.addEventListener("webkitfullscreenchange", onFullscreenChange, { once: true });
	document.addEventListener("keydown", onKeyDown);
	document.addEventListener("mousedown", onMouseDown);
	document.addEventListener("contextmenu", onContextMenu);

	function onFullscreenChange() {
		if (document.fullscreenElement !== bitmap_view_div && document.webkitFullscreenElement !== bitmap_view_div) {
			cleanup_bitmap_view();
		}
	}
	// WHY: when View Bitmap is chosen from the menu with the keyboard (Alt+V, V),
	// the keydown that ran the menu item is still bubbling and reaches this
	// listener next, closing the view at once (and requestFullscreen() then
	// rejects with "Element is not connected"). Ignore keys until the current
	// event dispatch is over; key events are dispatched synchronously.
	let ignore_keys = true;
	setTimeout(() => { ignore_keys = false; }, 0);
	let repeating_f = false;
	function onKeyDown(event) {
		if (ignore_keys) { return; }
		// console.log(event.key, event.repeat);
		repeating_f = repeating_f || event.repeat && (event.key === "f" || event.key === "F");
		if (event.repeat) { return; }
		if (repeating_f && (event.key === "f" || event.key === "F")) {
			repeating_f = false;
			return; // Chrome sends an F keydown with repeat=false if you release Ctrl before F, while repeating.
			// This is a slightly overkill, and slightly overzealous workaround (can ignore one normal F before handling F as exit)
		}
		// Prevent also toggling View Bitmap on while toggling off, with Ctrl+F+F.
		// That is, if you hold Ctrl and press F twice, the second F should close View Bitmap and not reopen it immediately.
		// This relies on the keydown handler handling event.defaultPrevented (or isDefaultPrevented() if it's using jQuery)
		event.preventDefault();
		// Note: in mspaint, Esc is the only key that DOESN'T close the bitmap view,
		// but it also doesn't do anything else - other than changing the cursor. Stupid.
		cleanup_bitmap_view();
	}
	function onMouseDown(_event) {
		// Note: in mspaint, only left click exits View Bitmap mode.
		// Right click can show a useless context menu.
		cleanup_bitmap_view();
	}
	function onContextMenu(event) {
		event.preventDefault();
		cleanup_bitmap_view(); // not needed
	}

	// @TODO: include selection in the bitmap
	// I believe mspaint uses a similar code path to the Thumbnail,
	// considering that if you right click on the image in View Bitmap mode,
	// it shows the silly "Thumbnail" context menu item.
	// (It also shows the selection, in a meaningless place, similar to the Thumbnail's bugs)
	// WHY a canvas copy (Q47): upstream encoded the picture to PNG and decoded
	// it into an <img>, which took seconds for a 3072x2048 photo; drawImage
	// copies it on the GPU in a few ms, with the same pixels and layout.
	const view = make_canvas(whole_canvas());
	bitmap_view_div.appendChild(view);
}
/**
 * @param {ToolID} id
 * @returns {Tool} tool object
 */
function get_tool_by_id(id) {
	return tools.find((tool) => tool.id === id);
}

// hacky but whatever
// this whole "multiple tools" thing is hacky for now
/**
 * @param {Tool[]} tools
 */
function select_tools(tools) {
	for (let i = 0; i < tools.length; i++) {
		select_tool(tools[i], i > 0);
	}
	update_helper_layer();
}

/**
 * @param {Tool} tool
 * @param {boolean} [toggle]
 */
function select_tool(tool, toggle) {
	if (pointer_active) {
		$G.triggerHandler("pointerup"); // a stroke in progress (a key, e.g. Ctrl+A) ends here, and stays
	}
	deselect();

	if (!(selected_tools.length === 1 && selected_tool.deselect)) {
		return_to_tools = [...selected_tools];
	}
	if (toggle) {
		const index = selected_tools.indexOf(tool);
		if (index === -1) {
			selected_tools.push(tool);
			selected_tools.sort((a, b) => tools.indexOf(a) - tools.indexOf(b));
		} else {
			selected_tools.splice(index, 1);
		}
		if (selected_tools.length > 0) {
			selected_tool = selected_tools[selected_tools.length - 1];
		} else {
			selected_tool = default_tool;
			selected_tools = [selected_tool];
		}
	} else {
		selected_tool = tool;
		selected_tools = [tool];
	}

	if (tool.preload) {
		tool.preload();
	}

	$G.triggerHandler("selected-tools-changed");
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @returns {boolean} whether the canvas has any translucent pixels (with a stupid margin of error)
 */
function has_any_transparency(ctx) {
	if (is_opaque(ctx.canvas)) { // (nearly every picture is, and this looks at far fewer pixels)
		return false;
	}
	const id = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
	for (let i = 0, l = id.data.length; i < l; i += 4) {
		// I've seen firefox give [ 254, 254, 254, 254 ] for get_rgba_from_color("#fff")
		// or other values
		if (id.data[i + 3] < 253) {
			return true;
		}
	}
	return false;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @returns {MonochromeInfo}
 */
function detect_monochrome(ctx) {
	// Note: Brave browser, and DuckDuckGo Privacy Essentials browser extension
	// implement a privacy technique known as "farbling", which breaks this code.
	// (I've implemented workarounds in many places, but not here yet.)
	// This function currently returns the set of one or two colors if applicable,
	// and things outside would need to be changed to handle a "near-monochrome" state.

	const id = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
	const pixelArray = new Uint32Array(id.data.buffer); // to access as whole pixels (for greater efficiency & simplicity)
	// Note: values in pixelArray may be different on big endian vs little endian machines.
	// Use id.data, which is guaranteed to be in RGBA order, for getting color information.
	// Only use the Uint32Array for comparing pixel equality (faster than comparing each color component).
	const colorUint32s = [];
	const colorRGBAs = [];
	let anyTransparency = false;
	for (let i = 0, len = pixelArray.length; i < len; i += 1) {
		// @TODO: should this threshold not mirror has_any_transparency?
		// seems to have different notions of "any transparency"
		// has_any_transparency is "has any pixels not fully opaque"
		// detect_monochrome's anyTransparency means "has any pixels fully transparent"
		if (id.data[i * 4 + 3] > 1) {
			if (!colorUint32s.includes(pixelArray[i])) {
				if (colorUint32s.length < 2) {
					colorUint32s.push(pixelArray[i]);
					colorRGBAs.push(id.data.slice(i * 4, (i + 1) * 4));
				} else {
					return { isMonochrome: false };
				}
			}
		} else {
			anyTransparency = true;
		}
	}
	return {
		isMonochrome: true,
		presentNonTransparentRGBAs: colorRGBAs,
		presentNonTransparentUint32s: colorUint32s,
		monochromeWithTransparency: anyTransparency,
	};
}

/**
 * Creates a dithered pattern using two colors.
 * @param {number} lightness - The approximate fraction of pixels that will use the second(?) color.
 * @param {Uint8ClampedArray | number[]} rgba1 - RGBA color values for the first color.
 * @param {Uint8ClampedArray | number[]} rgba2 - RGBA color values for the second color.
 * @returns {CanvasPattern}
 */
function make_monochrome_pattern(lightness, rgba1 = [0, 0, 0, 255], rgba2 = [255, 255, 255, 255]) {

	const dither_threshold_table = Array.from({ length: 64 }, (_undefined, p) => {
		const q = p ^ (p >> 3);
		return (
			((p & 4) >> 2) | ((q & 4) >> 1) |
			((p & 2) << 1) | ((q & 2) << 2) |
			((p & 1) << 4) | ((q & 1) << 5)
		) / 64;
	});

	const pattern_canvas = document.createElement("canvas");
	const pattern_ctx = pattern_canvas.getContext("2d");

	pattern_canvas.width = 8;
	pattern_canvas.height = 8;

	const pattern_image_data = main_ctx.createImageData(pattern_canvas.width, pattern_canvas.height);

	for (let x = 0; x < pattern_canvas.width; x += 1) {
		for (let y = 0; y < pattern_canvas.height; y += 1) {
			const map_value = dither_threshold_table[(x & 7) + ((y & 7) << 3)];
			const px_white = lightness > map_value;
			const index = ((y * pattern_image_data.width) + x) * 4;
			pattern_image_data.data[index + 0] = px_white ? rgba2[0] : rgba1[0];
			pattern_image_data.data[index + 1] = px_white ? rgba2[1] : rgba1[1];
			pattern_image_data.data[index + 2] = px_white ? rgba2[2] : rgba1[2];
			pattern_image_data.data[index + 3] = (px_white ? rgba2[3] : rgba1[3]) ?? 255; // handling also 3-length arrays (RGB)
		}
	}

	pattern_ctx.putImageData(pattern_image_data, 0, 0);

	return main_ctx.createPattern(pattern_canvas, "repeat");
}

/**
 * The palette of Attributes > Black and white. Kept once made: Edit Colors writes into it.
 * @type {(string | CanvasPattern)[]}
 */
let monochrome_palette;

/**
 * @param {Uint8ClampedArray | number[]} rgba1
 * @param {Uint8ClampedArray | number[]} rgba2
 * @returns {CanvasPattern[]}
 */
function make_monochrome_palette(rgba1 = [0, 0, 0, 255], rgba2 = [255, 255, 255, 255]) {
	const palette = [];
	const n_colors_per_row = 14;
	const n_colors = n_colors_per_row * 2;
	for (let i = 0; i < n_colors_per_row; i++) {
		let lightness = i / n_colors;
		palette.push(make_monochrome_pattern(lightness, rgba1, rgba2));
	}
	for (let i = 0; i < n_colors_per_row; i++) {
		let lightness = 1 - i / n_colors;
		palette.push(make_monochrome_pattern(lightness, rgba1, rgba2));
	}

	return palette;
}

/** After the user has set `transparency`: an opaque picture has no see-through pixels. */
function apply_transparency() {
	if (transparency || !has_any_transparency(main_ctx)) {
		current_history_node.transparency = transparency;
		return;
	}
	if (get_ui_family() === "just") {
		deselect(); // (a shape or a selection that is open belongs to an older step)
	}
	make_opaque();
}

function make_opaque() {
	// (So that Undo brings back that the picture is transparent, too, not only its pixels. All it was so far.)
	root_history_node.transparency ??= true;
	current_history_node.transparency = true;
	undoable({
		name: "Make Opaque",
		icon: "p_make_opaque.png",
	}, () => {
		main_ctx.save();
		main_ctx.globalCompositeOperation = "destination-atop";

		main_ctx.fillStyle = get_empty_color();
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);

		// in case the selected background color is transparent/translucent
		main_ctx.fillStyle = "white";
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);

		main_ctx.restore();
	});
	current_history_node.transparency = false;
}

/**
 * Gives the canvas a new size: the picture's pixel (x, y) becomes the top-left corner, new
 * room is empty. No undo step of its own.
 * WHY a canvas copy and not upstream's getImageData: no pixel readback (~200 ms for a
 * 3000x2000 picture in Brave) and none of its noise in the picture (D-035, D-066).
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 */
function change_canvas_size(x, y, width, height) {
	const old_picture = make_canvas(main_canvas);
	main_canvas.width = width;
	main_canvas.height = height;
	main_ctx.disable_image_smoothing();
	if (!transparency) {
		main_ctx.fillStyle = get_empty_color();
		main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
	}
	main_ctx.drawImage(old_picture, -x, -y);
	free_canvas(old_picture);
}

/** @param {Error} exception */
function show_operation_error(exception) {
	if (exception.name === "NS_ERROR_FAILURE") {
		// or localize("There is not enough memory or resources to complete operation.")
		show_error_message(localize("Insufficient memory to perform operation."), exception);
	} else {
		show_error_message(localize("An unknown error has occurred."), exception);
	}
}

/** The size becomes the default for new pictures. */
function save_dimensions() {
	localStore.set({
		width: main_canvas.width.toString(),
		height: main_canvas.height.toString(),
	}, (_error) => {
		// oh well
	});
}

/**
 * Resizes the canvas without saving the dimensions to local storage.
 *
 * @param {number} unclamped_width - The new width of the canvas. Will be clamped to a minimum of 1.
 * @param {number} unclamped_height - The new height of the canvas. Will be clamped to a minimum of 1.
 * @param {{name?: string, icon?: string | string[]}} [undoable_meta={}] - overrides certain properties of ActionMetadata
 */
function resize_canvas_without_saving_dimensions(unclamped_width, unclamped_height, undoable_meta = {}) {
	const new_width = Math.max(1, unclamped_width);
	const new_height = Math.max(1, unclamped_height);
	if (main_canvas.width !== new_width || main_canvas.height !== new_height) {
		undoable({
			name: undoable_meta.name || "Resize Canvas",
			icon: undoable_meta.icon || "p_stretch_both.png",
		}, () => {
			try {
				on_every_layer(() => { change_canvas_size(0, 0, new_width, new_height); });
			} catch (exception) {
				show_operation_error(exception);
				// @TODO: undo and clean up undoable
				// maybe even keep Attributes dialog open if that's what's triggering the resize
				return;
			}

			$canvas_area.trigger("resize");
		});
	}
}

/**
 * Resizes the canvas and saves the dimensions to local storage as the new default.
 *
 * @param {number} unclamped_width - The new width of the canvas. Will be clamped to a minimum of 1.
 * @param {number} unclamped_height - The new height of the canvas. Will be clamped to a minimum of 1.
 * @param {{name?: string, icon?: string | string[]}} [undoable_meta={}] - overrides certain properties of ActionMetadata
 */
function resize_canvas_and_save_dimensions(unclamped_width, unclamped_height, undoable_meta = {}) {
	resize_canvas_without_saving_dimensions(unclamped_width, unclamped_height, undoable_meta);
	save_dimensions();
}

/**
 * Resizes the canvas on any side, as one undo step (the Just UI's handles,
 * D-037 f): the picture's pixel (x, y) becomes the new top-left corner, so a
 * negative x or y adds room on the left or top and a positive one crops
 * there. The size becomes the default for new pictures, as with upstream's
 * handles.
 * @param {{ x: number, y: number, width: number, height: number }} rect picture px
 */
function resize_canvas_from_sides({ x, y, width, height }) {
	const new_width = Math.max(1, Math.round(width));
	const new_height = Math.max(1, Math.round(height));
	x = Math.round(x);
	y = Math.round(y);
	if (x === 0 && y === 0 && main_canvas.width === new_width && main_canvas.height === new_height) {
		return;
	}
	// (A selection would stay where it is while the picture moves under it.)
	deselect();
	undoable({
		name: "Resize Canvas",
		icon: "p_stretch_both.png",
	}, () => {
		on_every_layer(() => { change_canvas_size(x, y, new_width, new_height); });
		$canvas_area.trigger("resize");
	});
	save_dimensions();
}

function image_attributes() {
	if (dialog_hooks) {
		dialog_hooks.image_properties();
		return;
	}
	if (image_attributes.$window) {
		image_attributes.$window.close();
	}
	const $w = image_attributes.$window = $DialogWindow(localize("Attributes"));
	$w.addClass("attributes-window");

	const $main = $w.$main;

	// Information

	const table = {
		[localize("File last saved:")]: localize("Not Available"), // @TODO: make available?
		[localize("Size on disk:")]: localize("Not Available"), // @TODO: make available?
		[localize("Resolution:")]: "72 x 72 dots per inch", // if localizing this, remove "direction" setting below
	};
	const $table = $(E("table")).appendTo($main);
	for (const k in table) {
		const $tr = $(E("tr")).appendTo($table);
		$(E("td")).appendTo($tr).text(k);
		const $value = $(E("td")).appendTo($tr).text(table[k]);
		if (table[k].indexOf("72") !== -1) {
			$value.css("direction", "ltr");
		}
	}

	// Dimensions

	const unit_sizes_in_px = { px: 1, in: 72, cm: 28.3465 };
	let current_unit = image_attributes.unit = image_attributes.unit || "px";
	let width_in_px = main_canvas.width;
	let height_in_px = main_canvas.height;

	const $width_label = $(E("label")).appendTo($main).html(render_access_key(localize("&Width:")));
	const $height_label = $(E("label")).appendTo($main).html(render_access_key(localize("&Height:")));
	const $width = $(E("input")).attr({ type: "number", min: 1, "aria-keyshortcuts": "Alt+W W W" }).addClass("no-spinner inset-deep").appendTo($width_label);
	const $height = $(E("input")).attr({ type: "number", min: 1, "aria-keyshortcuts": "Alt+H H H" }).addClass("no-spinner inset-deep").appendTo($height_label);

	$main.find("input")
		.css({ width: "40px" })
		.on("change keyup keydown keypress pointerdown pointermove paste drop", () => {
			width_in_px = Number($width.val()) * unit_sizes_in_px[current_unit];
			height_in_px = Number($height.val()) * unit_sizes_in_px[current_unit];
		});

	// Fieldsets

	const $units = $(E("fieldset")).appendTo($main).append(`
		<legend>${localize("Units")}</legend>
		<div class="fieldset-body">
			<div class="radio-field"><input type="radio" name="units" id="unit-in" value="in" aria-keyshortcuts="Alt+I I"><label for="unit-in">${render_access_key(localize("&Inches"))}</label></div>
			<div class="radio-field"><input type="radio" name="units" id="unit-cm" value="cm" aria-keyshortcuts="Alt+M M"><label for="unit-cm">${render_access_key(localize("C&m"))}</label></div>
			<div class="radio-field"><input type="radio" name="units" id="unit-px" value="px" aria-keyshortcuts="Alt+P P"><label for="unit-px">${render_access_key(localize("&Pixels"))}</label></div>
		</div>
	`);
	$units.find(`[value=${current_unit}]`).attr({ checked: true });
	$units.on("change", () => {
		const new_unit = String($units.find(":checked").val());
		$width.val(width_in_px / unit_sizes_in_px[new_unit]);
		$height.val(height_in_px / unit_sizes_in_px[new_unit]);
		current_unit = new_unit;
	}).triggerHandler("change");

	const $colors = $(E("fieldset")).appendTo($main).append(`
		<legend>${localize("Colors")}</legend>
		<div class="fieldset-body">
			<div class="radio-field"><input type="radio" name="colors" id="attribute-monochrome" value="monochrome" aria-keyshortcuts="Alt+B B"><label for="attribute-monochrome">${render_access_key(localize("&Black and white"))}</label></div>
			<div class="radio-field"><input type="radio" name="colors" id="attribute-polychrome" value="polychrome" aria-keyshortcuts="Alt+L L"><label for="attribute-polychrome">${render_access_key(localize("Co&lors"))}</label></div>
		</div>
	`);
	$colors.find(`[value=${monochrome ? "monochrome" : "polychrome"}]`).attr({ checked: true });

	const $transparency = $(E("fieldset")).appendTo($main).append(`
		<legend>${localize("Transparency")}</legend>
		<div class="fieldset-body">
			<div class="radio-field"><input type="radio" name="transparency" id="attribute-transparent" value="transparent"><label for="attribute-transparent">${localize("Transparent")}</label></div>
			<div class="radio-field"><input type="radio" name="transparency" id="attribute-opaque" value="opaque"><label for="attribute-opaque">${localize("Opaque")}</label></div>
		</div>
	`);
	$transparency.find(`[value=${transparency ? "transparent" : "opaque"}]`).attr({ checked: true });

	// Buttons on the right

	$w.$Button(localize("OK"), () => {
		const transparency_option = $transparency.find(":checked").val();
		const colors_option = $colors.find(":checked").val();
		const unit = String($units.find(":checked").val());

		// WHY: OK closes the window in its click handler, before the form is
		// submitted, so the inputs' min="1" was never checked and 0 (or an
		// empty field, or a size under 1 px in inches/cm) was silently clamped
		// to 1 px. Check here, before anything is applied; the dialog stays open.
		const unit_to_px = unit_sizes_in_px[unit];
		const width = ~~(Number($width.val()) * unit_to_px + 1e-6); // (251 px in cm come back as 250.99999999999997)
		const height = ~~(Number($height.val()) * unit_to_px + 1e-6);
		if (!(width >= 1 && height >= 1)) {
			const $invalid = width >= 1 ? $height : $width;
			showMessageBox({
				message: localize("Please enter a positive integer."),
			}).promise.then(() => {
				$invalid.trigger("focus").trigger("select");
			});
			return;
		}
		if (!can_be_picture(width, height)) {
			showMessageBox({
				message: localize("There is not enough memory or resources to complete operation."),
			}).promise.then(() => {
				$width.trigger("focus").trigger("select");
			});
			return;
		}

		const was_monochrome = monochrome;
		let monochrome_info;

		image_attributes.unit = unit;
		transparency = (transparency_option == "transparent");
		monochrome = (colors_option == "monochrome");

		if (monochrome != was_monochrome) {
			if (selection) {
				// want to detect monochrome based on selection + canvas
				// simplest way to do that is to meld them together
				meld_selection_into_canvas();
			}
			monochrome_info = detect_monochrome(main_ctx);

			if (monochrome) {
				if (monochrome_info.isMonochrome && monochrome_info.presentNonTransparentRGBAs.length === 2) {
					palette = make_monochrome_palette(...monochrome_info.presentNonTransparentRGBAs);
				} else {
					palette = monochrome_palette ??= make_monochrome_palette();
				}
			} else {
				palette = polychrome_palette;
			}
			selected_colors.foreground = palette[0];
			selected_colors.background = palette[14]; // first in second row
			selected_colors.ternary = "";
			$G.triggerHandler("palette-changed");
			$G.trigger("option-changed");
		}

		resize_canvas_and_save_dimensions(width, height);

		apply_transparency();

		// 1. Must be after canvas resize to avoid weird undoable interaction and such.
		// 2. Check that monochrome option changed, same as above.
		//   a) for monochrome_info variable to be available
		//   b) Consider the case where color is introduced to the canvas while in monochrome mode.
		//      We only want to show this dialog if it would also change the palette (above), never leave you on an outdated palette.
		//   c) And it's nice to be able to change other options without worrying about it trying to convert the document to monochrome.
		if (monochrome != was_monochrome) {
			if (monochrome && !monochrome_info.isMonochrome) {
				show_convert_to_black_and_white();
			}
		}

		image_attributes.$window.close();
	}, { type: "submit" });

	$w.$Button(localize("Cancel"), () => {
		image_attributes.$window.close();
	});

	// Parsing HTML with jQuery; $Button takes text (not HTML) or Node/DocumentFragment
	$w.$Button($.parseHTML(render_access_key(localize("&Default")))[0], () => {
		width_in_px = default_canvas_width;
		height_in_px = default_canvas_height;
		$width.val(width_in_px / unit_sizes_in_px[current_unit]);
		$height.val(height_in_px / unit_sizes_in_px[current_unit]);
	}).attr("aria-keyshortcuts", "Alt+D D");

	handle_keyshortcuts($w);

	// Default focus

	$width.select();

	// Reposition the window

	image_attributes.$window.center();
}

// TODO: maybe don't tack properties onto functions so much!?
/**
 * @memberof image_attributes
 * @type {OSGUI$Window}
 */
image_attributes.$window = null;
/**
 * @memberof image_attributes
 * @type {string}
 */
image_attributes.unit = "px";

function show_convert_to_black_and_white() {
	const $w = $DialogWindow("Convert to Black and White");
	$w.addClass("convert-to-black-and-white");
	$w.$main.append("<fieldset><legend>Threshold:</legend><input type='range' min='0' max='1' step='0.01' value='0.5'></fieldset>");
	const $slider = $w.$main.find("input[type='range']");
	const original_canvas = make_canvas(main_canvas);
	let threshold;
	const update_threshold = () => {
		make_or_update_undoable({
			name: "Make Monochrome",
			match: (history_node) => history_node.name === "Make Monochrome",
			icon: "p_monochrome.png",
		}, () => {
			threshold = Number($slider.val());
			main_ctx.copy(original_canvas);
			threshold_black_and_white(main_ctx, threshold);
		});
	};
	update_threshold();
	const update_threshold_soon = debounce(update_threshold, 100);
	$slider.on("input", update_threshold_soon);

	$w.$Button(localize("OK"), () => {
		$w.close();
	}, { type: "submit" }).focus();
	$w.$Button(localize("Cancel"), () => {
		update_threshold_soon.cancel();
		if (current_history_node.name === "Make Monochrome") {
			undo();
		} else {
			undoable({
				name: "Cancel Make Monochrome",
				icon: "p_color.png",
			}, () => {
				main_ctx.copy(original_canvas);
			});
		}
		$w.close();
	});
	$w.center();
}

function image_flip_and_rotate(by_angle = false) {
	const $w = $DialogWindow(localize("Flip and Rotate"));
	$w.addClass("flip-and-rotate");

	const $fieldset = $(E("fieldset")).appendTo($w.$main);
	$fieldset.append(`
		<legend>${localize("Flip or rotate")}</legend>
		<div class="radio-wrapper">
			<input
				type="radio"
				name="flip-or-rotate"
				id="flip-horizontal"
				value="flip-horizontal"
				aria-keyshortcuts="Alt+F"
				checked
			/><label for="flip-horizontal">${render_access_key(localize("&Flip horizontal"))}</label>
		</div>
		<div class="radio-wrapper">
			<input
				type="radio"
				name="flip-or-rotate"
				id="flip-vertical"
				value="flip-vertical"
				aria-keyshortcuts="Alt+V"
			/><label for="flip-vertical">${render_access_key(localize("Flip &vertical"))}</label>
		</div>
		<div class="radio-wrapper">
			<input
				type="radio"
				name="flip-or-rotate"
				id="rotate-by-angle"
				value="rotate-by-angle"
				aria-keyshortcuts="Alt+R"
			/><label for="rotate-by-angle">${render_access_key(localize("&Rotate by angle"))}</label>
		</div>
	`);

	const $rotate_by_angle = $(E("div")).appendTo($fieldset);
	$rotate_by_angle.addClass("sub-options");
	for (const label_with_hotkey of [
		"&90°",
		"&180°",
		"&270°",
	]) {
		const degrees = parseInt(AccessKeys.toText(label_with_hotkey), 10);
		$rotate_by_angle.append(`
			<div class="radio-wrapper">
				<input
					type="radio"
					name="rotate-by-angle"
					value="${degrees}"
					id="rotate-${degrees}"
					aria-keyshortcuts="Alt+${AccessKeys.get(label_with_hotkey).toUpperCase()}"
				/><label
					for="rotate-${degrees}"
				>${render_access_key(label_with_hotkey)}</label>
			</div>
		`);
	}
	$rotate_by_angle.append(`
		<div class="radio-wrapper">
			<input
				type="radio"
				name="rotate-by-angle"
				value="arbitrary"
			/><input
				type="number"
				min="-360"
				max="360"
				name="rotate-by-arbitrary-angle"
				id="custom-degrees"
				value=""
				class="no-spinner inset-deep"
				style="width: 50px"
			/>
			<label for="custom-degrees">${localize("Degrees")}</label>
		</div>
	`);
	$rotate_by_angle.find("#rotate-90").attr({ checked: true });
	// Disabling inputs makes them not even receive mouse events,
	// and so pointer-events: none is needed to respond to events on the parent.
	$rotate_by_angle.find("input").attr({ disabled: true });
	$fieldset.find("input").on("change", () => {
		const action = $fieldset.find("input[name='flip-or-rotate']:checked").val();
		$rotate_by_angle.find("input").attr({
			disabled: action !== "rotate-by-angle",
		});
	});
	$rotate_by_angle.find(".radio-wrapper").on("click", (e) => {
		// Select "Rotate by angle" and enable subfields
		$fieldset.find("input[value='rotate-by-angle']").prop("checked", true);
		$fieldset.find("input").triggerHandler("change");

		const $wrapper = $(e.target).closest(".radio-wrapper");
		// Focus the numerical input if this field has one
		const num_input = $wrapper.find("input[type='number']")[0];
		if (num_input) {
			num_input.focus();
		}
		// Select the radio for this field
		$wrapper.find("input[type='radio']").prop("checked", true);
	});

	$fieldset.find("input[name='rotate-by-arbitrary-angle']").on("input", () => {
		$fieldset.find("input[value='rotate-by-angle']").prop("checked", true);
		$fieldset.find("input[value='arbitrary']").prop("checked", true);
	});

	$w.$Button(localize("OK"), () => {
		const action = $fieldset.find("input[name='flip-or-rotate']:checked").val();
		switch (action) {
			case "flip-horizontal":
				flip_horizontal();
				break;
			case "flip-vertical":
				flip_vertical();
				break;
			case "rotate-by-angle": {
				let angle_val = $fieldset.find("input[name='rotate-by-angle']:checked").val();
				if (angle_val === "arbitrary") {
					angle_val = $fieldset.find("input[name='rotate-by-arbitrary-angle']").val();
				}
				const angle_deg = Number(angle_val);
				const angle = angle_deg / 360 * TAU;

				if (isNaN(angle)) {
					please_enter_a_number();
					return;
				}
				rotate(angle);
				break;
			}
		}

		$w.close();
	}, { type: "submit" });
	$w.$Button(localize("Cancel"), () => {
		$w.close();
	});

	$fieldset.find("input[type='radio']").first().focus();
	if (by_angle) {
		$rotate_by_angle.find(".radio-wrapper").last().trigger("click");
	}

	$w.center();

	handle_keyshortcuts($w);
}

function image_stretch_and_skew() {
	if (dialog_hooks) {
		dialog_hooks.resize_and_skew();
		return;
	}
	const $w = $DialogWindow(localize("Stretch and Skew"));
	$w.addClass("stretch-and-skew");

	const $fieldset_stretch = $(E("fieldset")).appendTo($w.$main);
	$fieldset_stretch.append(`<legend>${localize("Stretch")}</legend><table></table>`);
	const $fieldset_skew = $(E("fieldset")).appendTo($w.$main);
	$fieldset_skew.append(`<legend>${localize("Skew")}</legend><table></table>`);

	const $RowInput = ($table, img_src, label_with_hotkey, default_value, label_unit, min, max) => {
		const $tr = $(E("tr")).appendTo($table);
		const $img = $(E("img")).attr({
			src: `images/transforms/${img_src}.png`,
			width: 32,
			height: 32,
		}).css({
			marginRight: "20px",
		});
		const input_id = ("input" + Math.random() + Math.random()).replace(/\./, "");
		const $input = $(E("input")).attr({
			type: "number",
			min,
			max,
			value: default_value,
			id: input_id,
			"aria-keyshortcuts": `Alt+${AccessKeys.get(label_with_hotkey).toUpperCase()}`,
		}).css({
			width: "40px",
		}).addClass("no-spinner inset-deep");
		$(E("td")).appendTo($tr).append($img);
		$(E("td")).appendTo($tr).append($(E("label")).html(render_access_key(label_with_hotkey)).attr("for", input_id));
		$(E("td")).appendTo($tr).append($input);
		$(E("td")).appendTo($tr).text(label_unit);

		return $input;
	};

	const stretch_x = $RowInput($fieldset_stretch.find("table"), "stretch-x", localize("&Horizontal:"), 100, "%", 1, 5000);
	const stretch_y = $RowInput($fieldset_stretch.find("table"), "stretch-y", localize("&Vertical:"), 100, "%", 1, 5000);
	const skew_x = $RowInput($fieldset_skew.find("table"), "skew-x", localize("H&orizontal:"), 0, localize("Degrees"), -90, 90);
	const skew_y = $RowInput($fieldset_skew.find("table"), "skew-y", localize("V&ertical:"), 0, localize("Degrees"), -90, 90);

	$w.$Button(localize("OK"), () => {
		const x_scale = parseFloat(stretch_x.val()) / 100;
		const y_scale = parseFloat(stretch_y.val()) / 100;
		const h_skew = parseFloat(skew_x.val()) / 360 * TAU;
		const v_skew = parseFloat(skew_y.val()) / 360 * TAU;
		if (isNaN(x_scale) || isNaN(y_scale) || isNaN(h_skew) || isNaN(v_skew)) {
			please_enter_a_number();
			return;
		}
		try {
			stretch_and_skew(x_scale, y_scale, h_skew, v_skew);
		} catch (exception) {
			show_operation_error(exception);
			// @TODO: undo and clean up undoable
			return;
		}
		$w.close();
	}, { type: "submit" });

	$w.$Button(localize("Cancel"), () => {
		$w.close();
	});

	$w.$main.find("input").first().focus().select();

	$w.center();

	handle_keyshortcuts($w);
}

/**
 * @param {JQuery<HTMLElement>} $container
 */
function handle_keyshortcuts($container) {
	// This function implements shortcuts defined with aria-keyshortcuts.
	// It also modifies aria-keyshortcuts to remove shortcuts that don't
	// contain a modifier (other than shift) when an input field is focused,
	// in order to avoid conflicts with typing.
	// It stores the original aria-keyshortcuts (indefinitely), so if aria-keyshortcuts
	// is ever to be modified at runtime (externally), the code here may need to be changed.

	$container.on("keydown", (event) => {
		const $targets = $container.find("[aria-keyshortcuts]");
		for (let shortcut_target of $targets) {
			const shortcuts = $(shortcut_target).attr("aria-keyshortcuts").split(" ");
			for (const shortcut of shortcuts) {
				// TODO: should we use code instead of key? need examples
				if (
					!!shortcut.match(/Alt\+/i) === event.altKey &&
					!!shortcut.match(/Ctrl\+/i) === event.ctrlKey &&
					!!shortcut.match(/Meta\+/i) === event.metaKey &&
					!!shortcut.match(/Shift\+/i) === event.shiftKey &&
					shortcut.split("+").pop().toUpperCase() === event.key.toUpperCase()
				) {
					event.preventDefault();
					event.stopPropagation();
					// @ts-ignore
					if (shortcut_target.disabled) {
						shortcut_target = shortcut_target.closest(".radio-wrapper");
					}
					shortcut_target.click();
					shortcut_target.focus();
					return;
				}
			}
		}
	});

	// Prevent keyboard shortcuts from interfering with typing in text fields.
	// Rather than conditionally handling the shortcut, I'm conditionally removing it,
	// because _theoretically_ it's better for assistive technology to know that the shortcut isn't available.
	// (Theoretically I should also remove aria-keyshortcuts when the window isn't focused...)
	$container.on("focusin focusout", (event) => {
		if ($(event.target).is('[contenteditable], textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]):not([type="file"]):not([type="color"]):not([type="range"])')) {
			for (const control of $container.find("[aria-keyshortcuts]")) {
				// @ts-ignore (could use a Map but that would be a little more complicated)
				control._original_aria_keyshortcuts = control._original_aria_keyshortcuts ?? control.getAttribute("aria-keyshortcuts");
				// Remove shortcuts without modifiers.
				control.setAttribute("aria-keyshortcuts",
					control.getAttribute("aria-keyshortcuts")
						.split(" ")
						.filter((shortcut) => shortcut.match(/(Alt|Ctrl|Meta)\+/i))
						.join(" ")
				);
			}
		} else {
			// Restore shortcuts.
			for (const control of $container.find("[aria-keyshortcuts]")) {
				// @ts-ignore
				if (control._original_aria_keyshortcuts) {
					// @ts-ignore
					control.setAttribute("aria-keyshortcuts", control._original_aria_keyshortcuts);
				}
			}
		}
	});
}

/**
 * Displays a save prompt dialog with options to specify the file name and format.
 *
 * @param {Object} options
 * @param {string} [options.dialogTitle="Save As"] - The title of the dialog.
 * @param {string} [options.defaultFileName=""] - The default file name.
 * @param {string} [options.defaultFileFormatID] - The file format to select by default.
 * @param {FileFormat[]} options.formats - The file formats available in the dropdown.
 * @param {boolean} [options.promptForName=true] - Whether to prompt for the file name, or just the format.
 *
 * @returns {Promise<{newFileName: string, newFileFormatID: string}>} - A promise that resolves with the new file name and format ID.
 */
function save_as_prompt({
	dialogTitle = localize("Save As"),
	defaultFileName = "",
	defaultFileFormatID,
	formats,
	promptForName = true,
}) {
	return new Promise((resolve) => {
		const $w = $DialogWindow(dialogTitle);
		$w.addClass("save-as");

		// This is needed to prevent the keyboard from closing when you tap the file name input! in FF mobile
		// @TODO: Investigate this in os-gui.js; is it literally just the browser default behavior to focus a div with tabindex that's the parent of an input?
		// That'd be crazy, right?
		$w.$content.attr("tabIndex", null);

		// @TODO: hotkeys (N, T, S, Enter, Esc)
		if (promptForName) {
			$w.$main.append(`
				<label>
					${localize("File name:")}
					<input type="text" class="file-name inset-deep"/>
				</label>
			`);
		}
		$w.$main.append(`
			<label>
				${localize("Save as type:")}
				<select class="file-type-select inset-deep"></select>
			</label>
		`);
		const $file_type = $w.$main.find(".file-type-select");
		const $file_name = $w.$main.find(".file-name");

		for (const format of formats) {
			$file_type.append($("<option>").val(format.formatID).text(format.nameWithExtensions));
		}

		if (promptForName) {
			$file_name.val(defaultFileName);
		}

		const get_selected_format = () => formats.find((format) => format.formatID === $file_type.val());

		// Select file type when typing file name
		const select_file_type_from_file_name = () => {
			const extension_match = (promptForName ? String($file_name.val()) : defaultFileName).match(/\.([\w\d]+)$/);
			if (extension_match) {
				const selected_format = get_selected_format();
				const matched_ext = extension_match[1].toLowerCase();
				if (selected_format && selected_format.extensions.includes(matched_ext)) {
					// File extension already matches selected file type.
					// Don't select a different file type with the same extension.
					return;
				}
				for (const format of formats) {
					if (format.extensions.includes(matched_ext)) {
						$file_type.val(format.formatID);
					}
				}
			}
		};
		if (promptForName) {
			$file_name.on("input", select_file_type_from_file_name);
		}
		if (defaultFileFormatID && formats.some((format) => format.formatID === defaultFileFormatID)) {
			$file_type.val(defaultFileFormatID);
		} else {
			select_file_type_from_file_name();
		}

		// Change file extension when selecting file type
		// allowing non-default extension like .dib vs .bmp, .jpg vs .jpeg to stay
		const update_extension_from_file_type = (add_extension_if_absent) => {
			if (!promptForName) {
				return;
			}
			let file_name = /** @type {string} */($file_name.val());
			const selected_format = get_selected_format();
			if (!selected_format) {
				return;
			}
			const extensions_for_type = selected_format.extensions;
			const primary_extension_for_type = extensions_for_type[0];
			// This way of removing the file extension doesn't scale very well! But I don't want to delete text the user wanted like in case of a version number...
			const without_extension = file_name.replace(/\.(\w{1,3}|apng|jpeg|jfif|tiff|webp|paint|psppalette|sketchpalette|gimp|colors|scss|sass|less|styl|html|theme|themepack)$/i, "");
			const extension_present = without_extension !== file_name;
			const extension = file_name.slice(without_extension.length + 1).toLowerCase(); // without dot
			if (
				(add_extension_if_absent || extension_present) &&
				extensions_for_type.indexOf(extension) === -1
			) {
				file_name = `${without_extension}.${primary_extension_for_type}`;
				$file_name.val(file_name);
			}
		};
		$file_type.on("change", () => {
			update_extension_from_file_type(false);
		});
		// and initially
		update_extension_from_file_type(false);

		const $save = $w.$Button(localize("Save"), () => {
			$w.close();
			update_extension_from_file_type(true);
			resolve({
				newFileName: promptForName ? String($file_name.val()) : defaultFileName,
				newFileFormatID: String($file_type.val()),
			});
		}, { type: "submit" });
		$w.$Button(localize("Cancel"), () => {
			$w.close();
		});

		$w.center();
		// For mobile devices with on-screen keyboards, move the window to the top
		if (window.innerWidth < 500 || window.innerHeight < 700) {
			$w.css({ top: 20 });
		}

		if (promptForName) {
			start_in_field(/** @type {HTMLInputElement} */ ($file_name[0]));
		} else {
			// $file_type.focus(); // most of the time you don't want to change the type from PNG
			$save.focus();
		}
	});
}

/**
 * Writes an image file to a blob, in the given format.
 * @param {HTMLCanvasElement} canvas - The canvas to export as an image file. Must have a 2d context.
 * @param {string} mime_type - The MIME type of the image file.
 * @param {(Blob)=> void} blob_callback - This function is called with the blob, or may never be called if there is an error.
 */
function write_image_file(canvas, mime_type, blob_callback) {
	/** A copy made for it, as big as the picture: given back as soon as the file is there. @type {PixelCanvas | null} */
	let own = null;
	if (transparency && /bmp|jpeg/.test(mime_type)) {
		// These files have no transparency, and would be black there.
		const opaque = make_canvas(canvas.width, canvas.height);
		opaque.ctx.fillStyle = "white";
		opaque.ctx.fillRect(0, 0, canvas.width, canvas.height);
		opaque.ctx.drawImage(canvas, 0, 0);
		canvas = own = opaque;
	}
	const ctx = canvas.getContext("2d");
	const bmp_match = mime_type.match(/^image\/(?:x-)?bmp\s*(?:-(\d+)bpp)?/);
	/** @param {Blob} blob */
	const finish = (blob) => {
		free_canvas(own);
		sanity_check_blob(blob, () => { blob_callback(blob); });
	};
	// WHY the pixels are read, or copied, before load_script(): the file must hold the
	// picture as it was when saving started, not after a later stroke.
	if (bmp_match) {
		const image_data = ctx.getImageData(0, 0, canvas.width, canvas.height);
		load_script("lib/bmp.js").then(() => {
			finish(new Blob([encodeBMP(image_data, parseInt(bmp_match[1] || "24", 10))]));
		});
	} else if (mime_type === "image/png") {
		// UPNG.js gives better compressed PNGs than the built-in browser PNG encoder
		// In fact you can use it as a minifier! http://upng.photopea.com/
		// (A copy, which takes no time: reading its pixels here stopped the app for 0.1 s, D-086.)
		const copy = own = make_canvas(canvas);
		import("./png-codec.js").then(({ encode_png }) => encode_png(copy)).then((array_buffer) => {
			finish(new Blob([array_buffer]));
		}, (error) => {
			// WHY (D-048): the encoder loads on the first save. Without a Service
			// Worker yet and with the server gone it cannot, and a picture must
			// never be lost for that: the browser's own encoder, a bigger file.
			window.console?.warn("Saving with the browser's PNG encoder:", error);
			copy.toBlob(finish, "image/png");
		});
	} else if (mime_type === "image/tiff") {
		const image_data = ctx.getImageData(0, 0, canvas.width, canvas.height);
		import("./tiff-codec.js").then(({ encode_tiff }) => encode_tiff(image_data)).then((array_buffer) => {
			finish(new Blob([array_buffer]));
		});
	} else {
		canvas.toBlob((blob) => {
			// (The browser writes a PNG when it does not know the format.)
			if (blob.type === "image/png") {
				showMessageBox({
					message: localize("Your browser does not support writing images in this file format."),
					iconID: "error",
				});
			} else {
				finish(blob);
			}
		}, mime_type);
	}
}

/**
 * write_image_file() for the Save As dialogs.
 * @param {HTMLCanvasElement} canvas
 * @param {string} mime_type
 * @returns {Promise<Blob>} After an error, which is shown, it stays pending.
 */
function get_image_blob(canvas, mime_type) {
	return new Promise((resolve) => { write_image_file(canvas, mime_type, resolve); });
}

/**
 * The drawing with all its layers, for a Paint project (D-098).
 * @returns {Promise<Blob>} After an error, which is shown, it stays pending.
 */
async function get_project_blob() {
	const { list, active, background } = layers_or_one();
	const { width, height } = main_canvas;
	// WHY: the Workers end with the window, and the file would never come (as in png-codec.js).
	const ask_first = (/** @type {Event} */ event) => { event.preventDefault(); };
	window.addEventListener("beforeunload", ask_first);
	try {
		const { make_project } = await import("./paint-codec.js");
		return await make_project({
			width,
			height,
			active,
			background,
			list: list.map(({ picture, hidden }) => ({
				hidden,
				get_image: is_empty(picture) ? null : async () => {
					const canvas = make_canvas(1, 1);
					draw_snapshot(canvas.ctx, picture);
					const image = await createImageBitmap(canvas);
					free_canvas(canvas);
					return image;
				},
			})),
		});
	} catch (error) {
		show_error_message(error instanceof RangeError ?
			`${localize("Failed to save document.")}\n${localize("The drawing has too many layers, or too big ones, for a project file.")}` : localize("Failed to save document."), error);
		return new Promise(() => { });
	} finally {
		window.removeEventListener("beforeunload", ask_first);
	}
}
/** What a file of this kind gets. @param {string} format_id */
const get_file_blob = (format_id) => (format_id === PROJECT_FORMAT ? get_project_blob() : get_image_blob(whole_canvas(), format_id));

/**
 * A canvas bigger than this stays empty (Chromium: 16384 x 16384 pixels, 65535
 * on a side), with everything drawn on it lost.
 * @param {number} width
 * @param {number} height
 * @returns {boolean}
 */
function can_be_picture(width, height) {
	return width >= 1 && height >= 1 && Math.max(width, height) <= 65535 && width * height <= 16384 * 16384;
}

/**
 * WHY before decoding (D-049): a file of a few KB can claim a picture that
 * takes gigabytes to unpack. More pixels than this no canvas can hold, so
 * nothing that could be opened is refused.
 * @param {number} width
 * @param {number} height
 */
function check_picture_size(width, height) {
	// (Without a size it is broken in another way, which decoding tells.)
	if (!can_be_picture(Math.max(1, width), Math.max(1, height))) {
		throw new Error(`the picture is too big: ${width} x ${height}`);
	}
}

/**
 * Walks the chunks of a PNG file and returns what the Colors box needs.
 * WHY the length check: UPNG.decode copies chunk data byte by byte for the
 * length the chunk claims, so one damaged length field (up to 4 GB) in a
 * tiny file kept the tab busy for minutes (D-030, audit A1). Every chunk's
 * data must be in the file. A missing CRC or IEND at the very end is still
 * accepted, as UPNG did.
 * @param {Uint8Array} bytes - a whole PNG file
 * @returns {{ ctype: number, PLTE?: Uint8Array, tRNS?: Uint8Array }}
 */
function read_png_chunks(bytes) {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const info = { ctype: -1, PLTE: undefined, tRNS: undefined };
	let offset = 8; // after the PNG signature
	while (offset + 8 <= bytes.length) {
		const length = view.getUint32(offset);
		const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
		if (offset + 8 + length > bytes.length) {
			throw new Error("PNG file is truncated or damaged");
		}
		const data = bytes.subarray(offset + 8, offset + 8 + length);
		if (type === "IHDR" && length >= 10) {
			check_picture_size(view.getUint32(offset + 8), view.getUint32(offset + 12));
			info.ctype = data[9]; // after width (4), height (4), bit depth (1)
		} else if (type === "PLTE" || type === "tRNS") {
			info[type] = data;
		} else if (type === "IEND") {
			break;
		}
		offset += 12 + length; // length, type, data, CRC
	}
	return info;
}

/**
 * WHY native first: UPNG + pako decode on the main thread; a 3072x2048 PNG
 * froze the app for ~400 ms. The browser decodes off the main thread.
 * `colorSpaceConversion: "none"` gives the stored pixel values, identical to
 * UPNG's (measured on 34 PNG kinds; the default applies gAMA/iCCP) - D-034.
 * The native decoder rejects files UPNG still opens (e.g. a damaged IDAT
 * with a bad CRC), so UPNG stays as the fallback and nothing stops opening.
 * @param {Blob} blob
 * @param {ArrayBuffer} arrayBuffer - the same file
 * @returns {Promise<ImageBitmap | ImageData>}
 */
async function decode_png(blob, arrayBuffer) {
	try {
		return await createImageBitmap(blob, { colorSpaceConversion: "none" });
	} catch (native_error) {
		window.console?.log("Native PNG decoding failed, trying UPNG.js:", native_error);
	}
	const { decode_with_upng } = await import("./png-codec.js");
	return decode_with_upng(arrayBuffer);
}

/**
 * A new Error: UPNG and UTIF throw strings, and a DOMException's code is read-only.
 * @param {any} error
 */
function make_decoding_error(error) {
	const decoding_error = new Error(`failed to decode image: ${error?.message ?? error}`);
	// @ts-ignore
	decoding_error.code = "decoding-failure";
	return decoding_error;
}

/**
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
const read_as_data_uri = (blob) => new Promise((resolve, reject) => {
	const reader = new FileReader();
	reader.onload = () => { resolve(/** @type {string} */ (reader.result)); };
	reader.onerror = () => { reject(reader.error); };
	reader.readAsDataURL(blob);
});

/**
 * @param {Blob} blob
 * @param {(error: Error|null, result?: ImageInfo) => void} callback
 */
function read_image_file(blob, callback) {
	// @TODO: handle SVG (might need to keep track of source URL, for relative resources)
	// @TODO: read palette from GIF files

	let file_format;
	let palette;
	let monochrome = false;

	let replied = false;
	/** @type {typeof callback} */
	const reply = (error, result) => {
		replied = true;
		callback(error, result);
	};

	blob.arrayBuffer().then(async (arrayBuffer) => {
		try {
			// Helpers:
			// "GIF".split("").map(c=>"0x"+c.charCodeAt(0).toString("16")).join(", ")
			// [0x47, 0x49, 0x46].map(c=>String.fromCharCode(c)).join("")
			const ascii = (/** @type {string} */ letters) => Array.from(letters, (c) => c.charCodeAt(0));
			const magics = {
				png: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
				bmp: [0x42, 0x4D], // "BM" in ASCII
				jpeg: [0xFF, 0xD8, 0xFF],
				gif: [0x47, 0x49, 0x46, 0x38], // "GIF8" in ASCII, fully either "GIF87a" or "GIF89a"
				webp: [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50], // "RIFF" in ASCII, the file's size, "WEBP"
				tiff_be: [0x4D, 0x4D, 0x0, 0x2A],
				tiff_le: [0x49, 0x49, 0x2A, 0x0],
				ico: [0x00, 0x00, 0x01, 0x00],
				cur: [0x00, 0x00, 0x02, 0x00],
				icns: [0x69, 0x63, 0x6e, 0x73], // "icns" in ASCII
				paint: [null, null, null, null, ...ascii("ftypmif1"), null, null, null, null, ...ascii("mif1gcmi")], // (only "mif1" can be an AVIF or HEIC, too)
			};
			const file_bytes = new Uint8Array(arrayBuffer);
			let detected_type_id;
			for (const [type_id, magic_bytes] of Object.entries(magics)) {
				const magic_found = magic_bytes.every((byte, index) => byte === null || byte === file_bytes[index]);
				if (magic_found) {
					detected_type_id = type_id;
				}
			}
			if (detected_type_id === "bmp") {
				const header = new DataView(arrayBuffer);
				if (header.getUint32(14, true) === 12) { // (OS/2 1.x)
					check_picture_size(header.getUint16(18, true), header.getUint16(20, true));
				} else {
					check_picture_size(Math.abs(header.getInt32(18, true)), Math.abs(header.getInt32(22, true)));
				}
				file_format = "image/bmp";
				// (By the browser, which reads every kind of them. Its table of colors is not asked for:
				// what is drawn on the picture must keep its own, D-034.)
				const image = await createImageBitmap(blob, { colorSpaceConversion: "none" });
				reply(null, { file_format, monochrome, palette, image, source_blob: blob });
			} else if (detected_type_id === "png") {
				const { ctype, PLTE, tRNS } = read_png_chunks(file_bytes);
				// If it's a palettized PNG, load the palette for the Colors box.
				// Note: PLTE (palette) chunk must be present for palettized PNGs,
				// but can also be present as a recommended set of colors in true-color mode.
				// tRNs (transparency) chunk can provide alpha data associated with each color in the PLTE chunk.
				// It may contain as many transparency entries as there are palette entries, or as few as one.
				// tRNS chunk can also be used to specify a single color to be considered fully transparent in true-color mode.
				if (PLTE && PLTE.length >= 3 * 2 && ctype === 3 /* palettized */) {
					if (PLTE.length === 3 * 2) {
						palette = make_monochrome_palette(
							[...PLTE.slice(0, 3), tRNS?.[0] ?? 255],
							[...PLTE.slice(3, 6), tRNS?.[1] ?? 255]
						);
						monochrome = true;
					} else {
						palette = new Array(PLTE.length / 3);
						for (let i = 0; i < palette.length; i++) {
							if (tRNS && tRNS.length >= i + 1) {
								palette[i] = `rgba(${PLTE[i * 3 + 0]}, ${PLTE[i * 3 + 1]}, ${PLTE[i * 3 + 2]}, ${tRNS[i] / 255})`;
							} else {
								palette[i] = `rgb(${PLTE[i * 3 + 0]}, ${PLTE[i * 3 + 1]}, ${PLTE[i * 3 + 2]})`;
							}
						}
					}
				}
				file_format = "image/png";
				// Gray (0), RGB (2) and palette (3) PNGs without tRNS have no alpha.
				const opaque = (ctype === 0 || ctype === 2 || ctype === 3) && !tRNS;
				decode_png(blob, arrayBuffer).then((decoded) => {
					const pixels = decoded instanceof ImageData ? { image_data: decoded } : { image: decoded };
					reply(null, { file_format, monochrome, palette, ...pixels, opaque, source_is_png: true, source_blob: blob });
				}, (error) => {
					reply(make_decoding_error(error));
				});
			} else if (detected_type_id === "tiff_be" || detected_type_id === "tiff_le") {
				const { decode_tiff } = await import("./tiff-codec.js");
				const image_data = await decode_tiff(arrayBuffer, check_picture_size);

				file_format = "image/tiff";
				reply(null, { file_format, monochrome, palette, image_data, source_blob: blob });
			} else if (detected_type_id === "paint") {
				const { open_project } = await import("./paint-codec.js");
				const { width, height, background, active, list } = await open_project(arrayBuffer, check_picture_size);
				const image = make_canvas(width, height); // (for all that wants one picture)
				if (!background.hidden) {
					image.ctx.fillStyle = background.color;
					image.ctx.fillRect(0, 0, width, height);
				}
				for (const { image: layer, hidden } of list) {
					if (layer && !hidden) {
						image.ctx.drawImage(layer, 0, 0);
					}
				}
				file_format = PROJECT_FORMAT;
				const layers = { active, background, list: list.map(({ image, hidden }) => ({ hidden, picture: image ? whole_picture(image) : empty_picture(width, height) })) };
				reply(null, { file_format, monochrome, palette, image, layers, opaque: !background.hidden, source_blob: blob });
			} else {
				file_format = {
					webp: "image/webp",
					jpeg: "image/jpeg",
					gif: "image/gif",
					ico: "image/x-icon",
					cur: "image/x-win-bitmap",
					icns: "image/icns",
				}[detected_type_id] || blob.type;

				// WHY a data: URI for SVG (D-049): from a blob: URI Chromium
				// counts one with a <foreignObject> (draw.io, Mermaid) as
				// foreign, and a picture it was pasted into can never be
				// read again: no saving, no copying, no autosave.
				const blob_uri = blob.type === "image/svg+xml" ? await read_as_data_uri(blob) : URL.createObjectURL(blob);
				const img = new Image();
				// img.crossOrigin = "Anonymous";
				const handle_decode_fail = () => {
					URL.revokeObjectURL(blob_uri);
					blob.text().then((file_text) => {
						const error = new Error("failed to decode blob as an image");
						// @ts-ignore
						error.code = file_text.match(/^\s*<!doctype\s+html/i) ? "html-not-image" : "decoding-failure";
						reply(error);
					}, (_err) => {
						const error = new Error("failed to decode blob as image or text");
						// @ts-ignore
						error.code = "decoding-failure";
						reply(error);
					});
				};
				img.onload = () => {
					URL.revokeObjectURL(blob_uri);
					if (!img.complete || typeof img.naturalWidth == "undefined" || img.naturalWidth === 0) {
						handle_decode_fail();
						return;
					}
					reply(null, { file_format, monochrome, palette, image: img, opaque: detected_type_id === "jpeg", source_blob: blob });
				};
				img.onerror = handle_decode_fail;
				img.src = blob_uri;
			}
		} catch (error) {
			// WHY: a decoder (BMP, PNG, TIFF) that throws on a broken file used to
			// escape as "Internal application error. Unhandled Rejection."; now it
			// ends like any unreadable file, in "Paint cannot open this file" and
			// the palette fallback (D-030, audit A2). An error thrown by the
			// callback itself is not a decoding failure: rethrown as before.
			// A library that could not be loaded (the app's own files are
			// unreachable: no Service Worker cache, server down) is not a broken
			// file either: rethrown, it shows as an internal error naming the file.
			if (replied || error?.code === "script-load-failure") {
				throw error;
			}
			reply(make_decoding_error(error));
		}
	}, (error) => {
		reply(error);
	});
}

/**
 * Whether a file of this kind has just what the picture has. WHY: then it is not put back on the
 * picture. That took a second on a big one, left a step in the history that changes nothing, and in Brave
 * brought the noise of its fingerprinting protection into the picture with every save (D-035).
 * @param {string} format
 */
const keeps_all_pixels = (format) => ["image/png", "image/tiff", PROJECT_FORMAT].includes(format) || (format === "image/bmp" && !transparency);

/**
 * Updates the canvas to reflect reductions in color when saving to certain file formats.
 * @param {Blob} blob - The saved file blob.
 * @param {() => boolean} is_unchanged see watch_picture()
 */
function update_from_saved_file(blob, is_unchanged) {
	read_image_file(blob, (error, info) => {
		if (error) {
			show_error_message(`${localize("The file has been saved, but it cannot be opened again.")}\n${localize("Paint cannot read this file.")}`, error);
			return;
		}
		if (!is_unchanged() || get_layers()) {
			return; // (the file does not have what was drawn since, or no layers)
		}
		apply_palette_info(info);
		const format = image_formats.find(({ formatID }) => formatID === file_format);
		undoable({
			name: `${localize("Save As")} ${format ? format.name : file_format}`,
			icon: "p_save.png",
			assume_saved: true, // prevent setting saved to false
		}, () => {
			main_ctx.copy(info.image || info.image_data);
		});
	});
}

function save_selection_to_file() {
	if (selection && selection.canvas) {
		const { canvas } = selection; // (it can be put down while the window is open)
		systemHooks.showSaveFileDialog({
			dialogTitle: localize("Save As"),
			defaultFileName: "selection.png",
			defaultFileFormatID: "image/png",
			formats: image_formats,
			getBlob: (new_file_type) => get_image_blob(canvas, new_file_type),
		});
	}
}

/**
 * @param {Blob} blob
 * @param {() => void} okay_callback
 */
function sanity_check_blob(blob, okay_callback) {
	if (blob.size > 0) {
		okay_callback();
	} else {
		show_error_message(localize("Failed to save document."));
	}
}

export {
	is_latest_news_unseen,
	latest_news_version,
	apply_transparency, are_you_sure, can_be_picture, cancel, change_layers, choose_file_to_paste, clear, confirm_overwrite_capability, copy_picture, crop_to_selection, delete_selection, delete_what_was_cut, deselect, detect_monochrome, draw_tool_previews,
	edit_copy, edit_cut, edit_paste, file_new, file_open, file_print, file_save,
	file_info, file_save_as, get_canvas_to_copy, get_image_blob, get_tool_by_id, get_uris, go_to_history_node, has_any_transparency, image_attributes, invert_selection, image_flip_and_rotate, image_invert_colors, image_stretch_and_skew, make_history_node, make_monochrome_palette, make_monochrome_pattern, make_opaque, make_or_update_undoable, meld_selection_into_canvas,
	meld_textbox_into_canvas, on_every_layer, open_flattened_copy, open_from_file, open_from_image_info, paste, paste_image_from_file, paste_image_from_uri, read_image_file, place_window, redo, renew_windows, restore_layers, reset_document, resize_canvas_and_save_dimensions, resize_canvas_from_sides, resize_canvas_without_saving_dimensions, sanity_check_blob, save_as_prompt, save_selection_to_file, select_all, select_layer, select_tool, select_tools, set_canvas_layout_hook, set_canvas_view, set_dialog_hooks, set_magnification, show_about_paint, show_custom_zoom_window, show_document_history, show_error_message, show_file_format_errors, show_news, take_back, toggle_grid,
	toggle_thumbnail, tool_painted, undo, undoable, update_canvas_rect, update_disable_aa, update_helper_layer,
	update_magnified_canvas_size, update_title, view_bitmap, write_image_file
};
// Temporary globals until all dependent code is converted to ES Modules
window.make_history_node = make_history_node; // used by app-state.js
window.are_you_sure = are_you_sure; // used by app-localization.js
window.show_error_message = show_error_message; // used by app-localization.js
window.exit_fullscreen_if_ios = exit_fullscreen_if_ios; // used by app-localization.js
window.get_tool_by_id = get_tool_by_id; // used by app-state.js
