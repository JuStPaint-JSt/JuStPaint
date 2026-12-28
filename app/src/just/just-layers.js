// @ts-check
/* global current_history_node, localize, main_canvas, main_ctx, root_history_node, selected_tool, selection, transparency, undos */
// The Layers panel of the Just UI (D-095), as in Windows 11 Paint (docs/JUST-INVENTORY.md 10): the
// layers as small pictures, the top one first, the background under them, and what can be done with
// them. How they work is in ../layers.js. Loaded when it is first opened, or a drawing has layers.
import { change_layers, copy_picture, get_tool_by_id, select_layer } from "../functions.js";
import { $G, free_canvas, make_canvas } from "../helpers.js";
import { get_layers, layers_or_one } from "../layers.js";
import { draw_part_of_snapshot, draw_snapshot, empty_picture, whole_picture } from "../picture-snapshots.js";
import { picture_as_shown } from "../sessions.js";
import { TOOL_MAGNIFIER } from "../tools.js";
import { animations_on, button, close_flyout, el, flyout_item, icon, make_flyout, set_icon, toggle_flyout, use_part, when_still } from "./just-ui.js";

/** @typedef {import("../layers.js").Layers} Layers */
/** @typedef {import("../layers.js").Layer} Layer */

/** From one tile to the next, and the picture in it (px). */
const STEP = 94;
const THUMBNAIL = 80;
/** A thumbnail follows its layer after this long (ms): not while a stroke is drawn. */
const THUMBNAIL_AFTER = 150;
/** So far a press on a tile is a click (px). */
const SLOP = 4;
/** How long tiles take to change places (ms). */
const GLIDES = 250;
/** The eye tells what a click does, as in Paint: crossed out where it hides. @param {boolean} hidden */
const eye_for = (hidden) => (hidden ? "eye" : "eye-off");

// #region What can be done with them
/** @param {Layer[]} list @param {number} at @param {number} count how many go @param {...Layer} added */
const spliced = (list, at, count, ...added) => [...list.slice(0, at), ...added, ...list.slice(at + count)];
/**
 * A drawing that was started here has the app's white painted under it: as the lowest of
 * several layers it would hide the others when it is moved over them. What is purely white gets
 * see-through, over a white background: it looks the same (D-095).
 */
function without_white() {
	const { width, height } = main_canvas;
	const mask = make_canvas(width, height);
	const pixels = main_ctx.getImageData(0, 0, width, height);
	const { data } = pixels;
	let is_blank = true;
	for (let i = 0; i < data.length; i += 4) {
		// (Brave's noise: 1 or 2 off. It stays out of the picture: only this mask has it.)
		const is_white = data[i] > 252 && data[i + 1] > 252 && data[i + 2] > 252;
		data[i + 3] = is_white ? 255 : 0;
		is_blank &&= is_white;
	}
	if (is_blank) {
		// WHY not a clear canvas: the autosave would take it for a picture that was lost ("Recover Document").
		free_canvas(mask);
		return empty_picture(width, height);
	}
	mask.ctx.putImageData(pixels, 0, 0);
	const canvas = make_canvas(main_canvas);
	canvas.ctx.globalCompositeOperation = "destination-out";
	canvas.ctx.drawImage(mask, 0, 0);
	canvas.ctx.globalCompositeOperation = "source-over";
	free_canvas(mask);
	return whole_picture(canvas);
}
/** @param {string} name of the step @param {(layers: Layers) => Partial<Layers>} get_new */
function change(name, get_new) {
	change_layers(name, (layers) => {
		// (Not where something was pasted: a photo has white of its own.)
		if (!get_layers() && root_history_node.name === localize("New") && !transparency && ![...undos, current_history_node].some(({ name }) => name === localize("Paste"))) {
			layers.list[0].picture = without_white();
		}
		return { ...layers, ...get_new(layers) };
	});
}

const add_layer = () => {
	change("New layer", ({ list, active }) => ({
		list: spliced(list, active + 1, 0, { picture: empty_picture(main_canvas.width, main_canvas.height), hidden: false }),
		active: active + 1,
	}));
};
/** @param {number} i */
const toggle_layer = (i) => {
	change(layers_or_one().list[i].hidden ? "Show layer" : "Hide layer", ({ list }) => ({
		list: list.map((layer, k) => (k === i ? { ...layer, hidden: !layer.hidden } : layer)),
	}));
};
/** @param {number} i */
const duplicate_layer = (i) => { change("Duplicate layer", ({ list }) => ({ list: spliced(list, i + 1, 0, { ...list[i] }), active: i + 1 })); };
/** The layer below gets the pixels of both, hidden or not. @param {number} i */
const merge_down = (i) => {
	change("Merge down", ({ list }) => {
		const [below, above] = [list[i - 1], list[i]].map(({ picture }) => {
			const canvas = make_canvas(1, 1);
			draw_snapshot(canvas.ctx, picture);
			return canvas;
		});
		below.ctx.drawImage(above, 0, 0);
		free_canvas(above);
		return { list: spliced(list, i - 1, 2, { picture: whole_picture(below), hidden: list[i - 1].hidden }), active: i - 1 };
	});
};
/** The active one stays the same. @param {number} from @param {number} to */
const move_layer = (from, to) => {
	change("Move layer", ({ list, active }) => {
		const moved = spliced(spliced(list, from, 1), to, 0, list[from]);
		return { list: moved, active: moved.indexOf(list[active]) };
	});
};
/** The one below becomes active. @param {number} i */
const delete_layer = (i) => {
	change("Delete layer", ({ list, active }) => ({
		list: spliced(list, i, 1),
		active: Math.max(0, i <= active ? active - 1 : active),
	}));
};
const toggle_background = () => { change(layers_or_one().background.hidden ? "Show background" : "Hide background", ({ background }) => ({ background: { ...background, hidden: !background.hidden } })); };
const change_background = () => {
	use_part(() => import("./just-edit-colors.js"), ({ show_edit_colors }) => {
		show_edit_colors(layers_or_one().background.color, (color) => { change("Background color", () => ({ background: { color, hidden: false } })); });
	});
};
/** What is seen of all layers, or of the selected part, to the clipboard. */
function copy_visible() {
	const whole = picture_as_shown(false); // (only looked at)
	const { x, y, width, height } = selection ?? { x: 0, y: 0, width: whole.width, height: whole.height };
	const part = make_canvas(width, height);
	part.ctx.drawImage(whole, -x, -y);
	copy_picture(part);
	free_canvas(part); // (it has its own copy by now)
}
// #endregion

/**
 * @param {object} parts of the Just chrome
 * @param {HTMLElement} parts.horizontal the box of the canvas area
 * @param {HTMLElement} parts.app
 * @param {HTMLElement} parts.canvas_area
 * @param {(is_open: boolean, show: () => void) => void} parts.on_toggle calls `show`, which takes or gives back the panel's room
 */
function make_layers_panel({ horizontal, app, canvas_area, on_toggle }) {
	const list = el("div", "just-layers-list");
	list.setAttribute("role", "listbox");
	list.setAttribute("aria-label", localize("Layers"));
	const panel = el("div", "jspaint-just just-layers", [
		button({ icon: "add-circle", tooltip: "Create new layer", shortcut: "Ctrl+Shift+N", action: add_layer }),
		list,
	]);
	panel.hidden = true;
	panel.setAttribute("role", "region");
	panel.setAttribute("aria-label", localize("Layers"));
	const show_active = button({ label: "Show layer", class_name: "just-standard", action: () => { toggle_layer(layers_or_one().active); } });
	const bar = el("div", "jspaint-just just-layer-bar", [
		icon("info"), el("b", "", [localize("Active layer hidden")]), el("span", "", [localize("You will not be able to draw on the canvas")]), show_active,
	]);
	bar.hidden = true;
	bar.setAttribute("role", "status");
	horizontal.append(panel, bar);

	const count = () => get_layers()?.list.length ?? 1;
	/** The tiles stand with the top layer first. @param {number} row */
	const layer_at = (row) => count() - 1 - row;

	// #region Menus
	const menu = make_flyout("just-layer-menu");
	/** @param {HTMLElement} anchor @param {(Parameters<typeof flyout_item>[0] & { disabled?: boolean })[]} items */
	const open_menu = (anchor, items) => {
		close_flyout(true);
		menu.replaceChildren(...items.map(({ disabled = false, ...options }) => {
			const item = flyout_item(options);
			item.disabled = disabled;
			return item;
		}));
		toggle_flyout(anchor, menu);
	};
	/** @param {HTMLElement} tile @param {number} i */
	const open_layer_menu = (tile, i) => {
		const alone = count() === 1;
		open_menu(tile, [
			{ label: layers_or_one().list[i].hidden ? "Show layer" : "Hide layer", icon: eye_for(layers_or_one().list[i].hidden), shortcut: "Ctrl+H", action: () => { toggle_layer(i); } },
			{ label: "Duplicate layer", icon: "copy", action: () => { duplicate_layer(i); } },
			{ label: "Merge down", icon: "layers", disabled: i === 0, action: () => { merge_down(i); } },
			{ label: "Move up", icon: "move-up", shortcut: "Ctrl+Shift+PageUp", disabled: i === count() - 1, action: () => { move_layer(i, i + 1); } },
			{ label: "Move down", icon: "move-down", shortcut: "Ctrl+Shift+PageDown", disabled: i === 0, action: () => { move_layer(i, i - 1); } },
			{ label: "Delete layer", icon: "delete", shortcut: "Ctrl+Shift+Delete", disabled: alone, action: () => { delete_layer(i); } },
		]);
	};
	// #endregion

	// #region Tiles
	/** @type {{ element: HTMLElement, canvas: HTMLCanvasElement, eye: HTMLButtonElement, shown: import("../picture-snapshots.js").PictureSnapshot | null }[]} */
	const tiles = [];
	const make_tile = () => {
		const canvas = el("canvas");
		const eye = button({ icon: "eye-off", tooltip: "Hide layer", class_name: "just-layer-eye" });
		const element = el("div", "just-layer", [canvas, eye]);
		const row = tiles.length;
		element.tabIndex = 0;
		element.setAttribute("role", "option");
		eye.addEventListener("click", () => { toggle_layer(layer_at(row)); });
		element.addEventListener("contextmenu", (event) => {
			event.preventDefault();
			open_layer_menu(element, layer_at(row));
		});
		element.addEventListener("keydown", (event) => {
			const to = { ArrowUp: row - 1, ArrowDown: row + 1 }[event.key];
			if (event.target === element && (event.key === "Enter" || event.key === " ")) {
				event.preventDefault();
				select_layer(layer_at(row));
			} else if (to !== undefined && !event.ctrlKey) {
				event.preventDefault();
				tiles[to]?.element.focus();
			}
		});
		element.addEventListener("pointerdown", (event) => { follow(event, row); });
		tiles.push({ element, canvas, eye, shown: null });
		list.insertBefore(element, background);
	};
	const swatch = el("span", "just-layer-swatch");
	const background_eye = button({ icon: "eye-off", tooltip: "Hide background", class_name: "just-layer-eye", action: toggle_background });
	const background = el("div", "just-layer just-layer-background", [swatch, background_eye]);
	background.tabIndex = 0;
	background.dataset.tooltip = localize("Background");
	background.setAttribute("aria-label", localize("Background"));
	background.addEventListener("contextmenu", (event) => {
		event.preventDefault();
		open_menu(background, [
			{ label: layers_or_one().background.hidden ? "Show background" : "Hide background", icon: eye_for(layers_or_one().background.hidden), shortcut: "Ctrl+Shift+H", action: toggle_background },
			{ label: "Change color", icon: "colors", shortcut: "Ctrl+Shift+B", action: change_background },
		]);
	});
	list.append(background);

	/** A click chooses the layer; dragged, the tile takes it to another place. @param {PointerEvent} press @param {number} row */
	function follow(press, row) {
		const { element } = tiles[row];
		if (press.button !== 0 || press.target instanceof Element && press.target.closest("button")) {
			return;
		}
		const scroll = list.scrollTop;
		let to = row;
		let is_dragged = false;
		/** @param {PointerEvent} event */
		const move = (event) => {
			const shift = event.clientY - press.clientY;
			if (!is_dragged && (Math.abs(shift) < SLOP || count() === 1 || press.pointerType === "touch")) {
				return; // (a finger scrolls the list)
			}
			is_dragged = true;
			list.classList.add("just-layers-moving");
			element.classList.add("just-layer-moved");
			// (At the edges the list goes on by itself.)
			const box = list.getBoundingClientRect();
			list.scrollTop += Math.min(0, event.clientY - box.top - 30) / 4 + Math.max(0, event.clientY - box.bottom + 30) / 4;
			const way = shift + list.scrollTop - scroll;
			element.style.setProperty("--just-shift", `${way}px`);
			to = Math.max(0, Math.min(count() - 1, row + Math.round(way / STEP)));
			tiles.forEach((tile, i) => {
				if (i !== row) {
					tile.element.style.setProperty("--just-shift", `${i > row && i <= to ? -STEP : i < row && i >= to ? STEP : 0}px`);
				}
			});
		};
		const end = (/** @type {PointerEvent} */ { type }) => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", end);
			window.removeEventListener("pointercancel", end);
			list.classList.remove("just-layers-moving");
			element.classList.remove("just-layer-moved");
			tiles.forEach((tile) => { tile.element.style.removeProperty("--just-shift"); });
			if (type === "pointercancel") {
				return;
			}
			if (!is_dragged) {
				select_layer(layer_at(row));
			} else if (to !== row) {
				shown_list = []; // (they are in their new places already)
				move_layer(layer_at(row), layer_at(to));
			}
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", end);
		window.addEventListener("pointercancel", end);
	}

	const draw_thumbnails = () => {
		const { list } = get_layers() ?? { list: [{ picture: current_history_node.picture }] };
		const { width, height } = main_canvas;
		const scale = Math.min(THUMBNAIL / width, THUMBNAIL / height);
		tiles.forEach((tile, row) => {
			const { picture } = list[layer_at(row)];
			if (tile.shown === picture) {
				return;
			}
			tile.shown = picture;
			const { canvas } = tile;
			canvas.width = Math.max(1, Math.round(width * scale * devicePixelRatio));
			canvas.height = Math.max(1, Math.round(height * scale * devicePixelRatio));
			canvas.style.width = `${canvas.width / devicePixelRatio}px`;
			const ctx = canvas.getContext("2d");
			ctx.imageSmoothingQuality = "high";
			ctx.scale(canvas.width / width, canvas.height / height);
			draw_part_of_snapshot(/** @type {PixelContext} */ (ctx), picture, { x1: 0, y1: 0, x2: width, y2: height });
		});
	};
	// #endregion

	/** The layers of the tiles, as they were last shown; none: nothing was. @type {(Layer | null)[]} */
	let shown_list = [];
	/** Tiles glide to their new places, and a new one fades in. @returns {boolean} whether one does */
	const glide = () => {
		let before = shown_list;
		const { list, active } = get_layers() ?? { list: [null], active: 0 };
		shown_list = list;
		if (!before.length || !animations_on()) {
			return false;
		}
		if (before.length === 1 && list.length === 2) {
			before = [list[1 - active]]; // (what was a plain picture has a new record)
		}
		return tiles.map(({ element }, row) => {
			const was_at = before.indexOf(list[layer_at(row)]);
			const way = was_at < 0 ? 0 : (before.length - 1 - was_at - row) * STEP;
			// (One that was only changed is another record in the same place.)
			const is_new = was_at < 0 && list.length > before.length;
			if (way || is_new) {
				element.animate(is_new ? { opacity: [0, 1], transform: ["scale(0.9)", "none"] } : { transform: [`translateY(${way}px)`, "none"] },
					{ duration: GLIDES, easing: "cubic-bezier(0, 0, 0, 1)" });
			}
			return Boolean(way || is_new);
		}).includes(true);
	};

	let timer = 0;
	const update = () => {
		const layers = get_layers();
		const is_hidden = Boolean(layers?.list[layers.active].hidden);
		bar.hidden = !is_hidden;
		app.classList.toggle("just-layer-hidden", is_hidden);
		if (!menu.hidden) {
			close_flyout(); // (it was about the layers as they were)
		}
		if (panel.hidden) {
			return;
		}
		while (tiles.length < count()) {
			make_tile();
		}
		while (tiles.length > count()) {
			tiles.pop().element.remove();
		}
		tiles.forEach(({ element, eye }, row) => {
			const i = layer_at(row);
			const { hidden } = layers?.list[i] ?? { hidden: false };
			element.setAttribute("aria-selected", String(i === (layers?.active ?? 0)));
			element.setAttribute("aria-label", localize("Layer %1", String(i + 1)));
			element.dataset.tooltip = element.ariaLabel;
			element.classList.toggle("just-layer-off", hidden);
			set_icon(eye, eye_for(hidden));
			eye.dataset.tooltip = localize(hidden ? "Show layer" : "Hide layer");
			eye.setAttribute("aria-label", eye.dataset.tooltip);
		});
		const { color, hidden } = layers?.background ?? { color: "#ffffff", hidden: transparency };
		swatch.style.background = hidden ? "" : color;
		background.classList.toggle("just-layer-off", hidden);
		set_icon(background_eye, eye_for(hidden));
		background_eye.dataset.tooltip = localize(hidden ? "Show background" : "Hide background");
		background_eye.setAttribute("aria-label", background_eye.dataset.tooltip);
		clearTimeout(timer);
		if (glide()) {
			draw_thumbnails(); // (each tile takes its picture along)
			return;
		}
		timer = window.setTimeout(draw_thumbnails, tiles.some(({ shown }) => !shown) ? 0 : THUMBNAIL_AFTER);
	};
	$G.on("history-update", update);
	// Nothing is drawn on a hidden layer. (But one can zoom.)
	canvas_area.addEventListener("pointerdown", (event) => {
		if (!bar.hidden && selected_tool !== get_tool_by_id(TOOL_MAGNIFIER) && event.target instanceof Element && event.target.closest(".main-canvas, .just-canvas-preview")) {
			event.stopPropagation();
		}
	}, true);

	/** @param {boolean} open */
	const show = (open) => {
		close_flyout();
		on_toggle(open, () => { panel.hidden = !open; });
		shown_list = [];
		if (!open) {
			// (Their snapshots would stay in the memory. Not at once: the panel is still seen as it leaves.)
			when_still(panel).then(() => {
				if (panel.hidden) {
					tiles.splice(0).forEach(({ element }) => { element.remove(); });
				}
			});
		}
		update();
	};
	update();

	return {
		toggle: () => { show(Boolean(panel.hidden)); },
		/** @param {boolean} on the Just UI is there */
		set_active(on) {
			panel.classList.toggle("ui-family-hidden", !on);
			bar.classList.toggle("ui-family-hidden", !on);
		},
		/**
		 * Windows 11 Paint's keys.
		 * @param {KeyboardEvent} event with Ctrl
		 * @returns {boolean} whether it was one of them
		 */
		handle_key(event) {
			const { active, list } = layers_or_one();
			/** @param {1 | -1} way */
			const step = (way) => {
				if (list[active + way]) {
					move_layer(active, active + way);
				}
			};
			const action = {
				"false h": () => { toggle_layer(active); },
				"true h": toggle_background,
				"true b": change_background,
				"true n": add_layer,
				"true c": copy_visible,
				"true pageup": () => { step(1); },
				"true pagedown": () => { step(-1); },
				"true delete": () => {
					if (list.length > 1) {
						delete_layer(active);
					}
				},
			}[`${event.shiftKey} ${event.key.toLowerCase()}`];
			if (action && !event.repeat) {
				action();
			}
			return Boolean(action);
		},
		copy_visible,
	};
}
export { make_layers_panel };
