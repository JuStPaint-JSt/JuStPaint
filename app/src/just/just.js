// @ts-check
/* global available_languages, get_language, get_language_endonym, localize, MenuBar, set_language */
/* global airbrush_size:writable, brush_shape, brush_size:writable, eraser_size:writable, pencil_size:writable, stroke_size:writable */
/* global $canvas_area, default_airbrush_size, default_brush_size, default_stroke_size, magnification, main_canvas, pointer, pointer_active, redos, return_to_tools, selected_colors, selected_tool, selected_tools, selection, textbox, tool_go, undos */
// The "Just" UI: Windows 11 Paint chrome for the Just Light / Just Dark themes
// (D-031, D-036). Imported by app.js only when a Just theme is in use. Layout
// and behavior: docs/JUST-INVENTORY.md. Stage C: menu row, toolbar, sliders,
// status bar, canvas area, Settings page.
import { get_color_slots, get_empty_color } from "../color-slots.js";
import { PROJECT_FORMAT } from "../file-format-data.js";
import { crop_to_selection, deselect, file_save, file_save_as, image_invert_colors, get_tool_by_id, is_latest_news_unseen, redo, resize_canvas_from_sides, select_tool, set_canvas_layout_hook, set_dialog_hooks, set_magnification, show_news, undo, update_canvas_rect, update_helper_layer, view_bitmap } from "../functions.js";
import { $G } from "../helpers.js";
import { set_selection_hooks } from "../OnCanvasSelection.js";
import { set_fill_tolerance, stamp_brush_canvas } from "../image-manipulation.js";
import { follow_window_shortcuts } from "../menus.js";
import { get_layers } from "../layers.js";
import { set_message_sounds } from "../msgbox.js";
import { remembers_recent, set_remembers_recent } from "../storage.js";
import { CLASSIC_SYSTEM_THEME, JUST_SYSTEM_THEME, get_theme_choice, phone_query, set_theme } from "../theme.js";
import { TOOL_AIRBRUSH, TOOL_BRUSH, TOOL_ERASER, TOOL_FILL, TOOL_FREE_FORM_SELECT, TOOL_MAGNIFIER, TOOL_PENCIL, TOOL_PICK_COLOR, TOOL_SELECT, TOOL_TEXT, has_soft_edges, set_magnifier_zoom, set_shape_keeper, set_soft_brush, set_stroke_opacity } from "../tools.js";
import { MENU_ICONS, make_canvas_menu, make_just_menus } from "./just-menus.js";
import { refresh_canvas_view, set_canvas_view_active } from "./just-preview.js";
import { soft_brush } from "./just-brush.js";
import { ARROWS, close_open_shape, handle_open_shape_key, keep_shape_open } from "./just-open-shape.js";
import { build_guides } from "./just-guides.js";
import { SHAPE_TOOLS, THICKNESSES, build_toolbar, pick_select_tool } from "./just-toolbar.js";
import { build_text_bar } from "./just-text-bar.js";
import { forget_original, make_not_turnable, make_turnable, resize_selection, stretch_selection } from "./just-turn-selection.js";
import { animations_on, attach_flyout, button, close_flyout, el, flyout_item, hide_tooltip, icon, is_control, leave, make_flyout, make_toggle_card, make_unsaved_card, radios, read_option, set_animations, set_animations_active, set_icon, show_tooltip, use_part, write_option } from "./just-ui.js";
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS, clamp_zoom, handle_zoom_key, is_zooming, magnifier_step, reset_zoom, stop_zoom_animation, zoom_by_wheel, zoom_step, zoom_to, zoom_to_fit } from "./just-zoom.js";

/** The phone layout (D-090), loaded only on a phone. */
const load_phone = () => import("./just-phone.js").catch((error) => {
	window.console?.log("No phone layout:", error); // (the one for a computer still works)
	return null;
});
let phone = phone_query.matches ? await load_phone() : null;
if (matchMedia("(any-pointer: coarse)").matches) {
	import("./just-touch.js").catch((error) => { window.console?.log("No gestures:", error); }); // (D-093)
}

const load_dialogs = () => import("./just-dialogs.js");

/** The size slider's range (px), as in Windows 11 Paint (D-037). */
const SIZE_MIN = 1;
/** (As Windows 11 Paint: 4 px for the Airbrush, D-070.) */
const lowest_size = () => selected_tool.lowest_size ?? SIZE_MIN;
const SIZE_MAX = 248;
/** The size slider's positions (the input's range). */
const SIZE_STEPS = 1000;
/**
 * The size at a slider position. Windows 11 Paint's slider is not linear:
 * 80 px sits a little above the middle (VM, D-037), which the square of the
 * position gives; small sizes get most of the travel.
 * @param {number} position 0 to SIZE_STEPS
 */
const size_at = (position) => Math.round(lowest_size() + (SIZE_MAX - lowest_size()) * (position / SIZE_STEPS) ** 2);
/** @param {number} size px */
const position_of = (size) => Math.round(SIZE_STEPS * Math.sqrt((size - lowest_size()) / (SIZE_MAX - lowest_size())));
/** @param {number} size */
const clamp_size = (size) => Math.min(SIZE_MAX, Math.max(lowest_size(), Math.round(size)));
/**
 * Size slider keys: one pixel per arrow (a slider position would be less
 * than a pixel at the small end), ten per page.
 * @type {Record<string, (size: number) => number>}
 */
const SIZE_KEYS = {
	ArrowUp: (size) => size + 1,
	ArrowRight: (size) => size + 1,
	ArrowDown: (size) => size - 1,
	ArrowLeft: (size) => size - 1,
	PageUp: (size) => size + 10,
	PageDown: (size) => size - 10,
	Home: () => SIZE_MIN,
	End: (size) => Math.max(size, SIZE_MAX),
};
/**
 * Tool letters, as Windows 11 Paint's tooltips show them (D-037, D-097); S is Select.
 * @type {Record<string, ToolID>}
 */
const TOOL_KEYS = { p: TOOL_PENCIL, b: TOOL_FILL, t: TOOL_TEXT, e: TOOL_ERASER, i: TOOL_PICK_COLOR, z: TOOL_MAGNIFIER };
/** Pressed again they give back the tool before. */
const KEYS_THERE_AND_BACK = ["i", "z"];
/**
 * The canvas cursor by tool, as in Windows 11 Paint (D-037; CSS: "Canvas
 * cursors" in just.css). Brushes and the eraser: a small dotted crosshair
 * over the engine's stamp preview. Any other tool (selections, shapes): a
 * crosshair with a small circle.
 * @type {Record<string, string>}
 */
const TOOL_CURSORS = {
	[TOOL_PENCIL]: "pencil",
	[TOOL_FILL]: "fill",
	[TOOL_PICK_COLOR]: "pick-color",
	[TOOL_MAGNIFIER]: "magnifier",
	[TOOL_TEXT]: "text",
	[TOOL_BRUSH]: "dotted",
	[TOOL_AIRBRUSH]: "dotted",
	[TOOL_ERASER]: "dotted",
};
/** Where a tool letter is typed into something else (D-037). */
const NOT_FOR_TOOL_KEYS = ".menus, .menu-popup, .window, .just-flyout";
/** At every start, as Windows 11 Paint (D-059, D-078 Am. 1): lines and outlines, the Brush, the Airbrush. */
const SHAPE_SIZE = 5;
const BRUSH_SIZE = 3;
const AIRBRUSH_SIZE = 8;
/** Whether the Just UI gives them when it comes: at the start, and if it had them when it went. */
let own_sizes = { brush: true, airbrush: true };
/** The smallest margin around the centered canvas (px). */
const CANVAS_MARGIN = 16;

/**
 * The size of the current tool, for the size slider; null hides the sliders
 * (Windows 11 Paint shows them for the pencil, brushes and eraser; the
 * shapes get it too, for their thickness: D-037 amendment after Q52).
 * @returns {{ get: () => number, set: (size: number) => void } | null}
 */
function size_of_tool() {
	if (SHAPE_TOOLS.includes(selected_tool.id)) {
		return { get: () => stroke_size, set: (size) => { stroke_size = size; } };
	}
	switch (selected_tool.id) {
		case TOOL_PENCIL: return { get: () => pencil_size, set: (size) => { pencil_size = size; } };
		case TOOL_BRUSH: return { get: () => brush_size, set: (size) => { brush_size = size; } };
		case TOOL_AIRBRUSH: return { get: () => airbrush_size, set: (size) => { airbrush_size = size; } };
		case TOOL_ERASER: return { get: () => eraser_size, set: (size) => { eraser_size = size; } };
		default: return null;
	}
}

/** @param {number} scale */
const percent = (scale) => `${Math.round(scale * 1000) / 10}%`;

/**
 * View options remembered per browser, as Windows 11 Paint remembers them
 * (owner, VM; D-037 D7).
 */
const VIEW_KEYS = {
	rulers: "jspaint just rulers",
	gridlines: "jspaint just gridlines",
	toolbar: "jspaint just toolbar",
};

/**
 * Builds the Just chrome into the app layout.
 * @param {object} parts
 * @param {JQuery<HTMLDivElement>} parts.$V the app's vertical layout box
 * @param {JQuery<HTMLDivElement>} parts.$status_position shared status field
 * @param {JQuery<HTMLDivElement>} parts.$status_size shared status field
 * @returns {UIChrome}
 */
function build_just_chrome({ $V, $status_position, $status_size }) {
	const app = /** @type {HTMLElement} */ ($V[0].closest(".jspaint"));
	const canvas_area = $canvas_area[0];
	const horizontal = /** @type {HTMLElement} */ (canvas_area.parentElement);
	let is_active = false;

	// #region View options (D-037 D7)
	const guides = build_guides(app, canvas_area);
	const guides_on = { rulers: read_option(VIEW_KEYS.rulers) === "on", gridlines: read_option(VIEW_KEYS.gridlines) === "on" };
	let toolbar_auto = read_option(VIEW_KEYS.toolbar) === "auto";
	/** In the Automatically hide mode: the toolbar is shown, over the canvas. */
	let toolbar_over = false;
	const show_guides = () => {
		// The rulers take room beside the canvas area (CSS), like a frame.
		app.classList.toggle("just-rulers-on", is_active && guides_on.rulers);
		guides.set(is_active && guides_on.rulers, is_active && guides_on.gridlines);
	};
	/** @param {"rulers" | "gridlines"} guide */
	const toggle_guide = (guide) => {
		guides_on[guide] = !guides_on[guide];
		write_option(VIEW_KEYS[guide], guides_on[guide] ? "on" : "off");
		show_guides();
	};
	// (Defined with the menu row and the toolbar, below.)
	/** @type {() => void} */
	let show_toolbar_mode = () => { };
	/** @param {boolean} auto */
	const set_toolbar_auto = (auto) => {
		toolbar_auto = auto;
		toolbar_over = false;
		write_option(VIEW_KEYS.toolbar, auto ? "auto" : "always");
		close_flyout();
		show_toolbar_mode();
	};
	/** The toolbar sliding back under the menu row. @type {Animation | null} */
	let toolbar_leaving = null;
	/** @param {boolean} over */
	const show_toolbar_over = (over) => {
		if (toolbar_over === over) {
			return;
		}
		toolbar_over = over;
		close_flyout();
		toolbar_leaving?.cancel();
		toolbar_leaving = null;
		if (!over && animations_on()) {
			toolbar_leaving = toolbar.animate({ transform: ["none", "translateY(-100%)"] }, { duration: 167, easing: "cubic-bezier(1, 1, 0, 1)" });
			toolbar_leaving.onfinish = () => {
				toolbar_leaving = null;
				show_toolbar_mode();
			};
		}
		show_toolbar_mode();
	};
	// #endregion

	// #region Menu row
	const status_bar = el("div", "jspaint-just just-status-bar");
	/** File > Recent (D-079), loaded when the menu first opens. @type {typeof import("./just-recent.js")} */
	let recent;
	let has_recent = false;
	const toggle_layers = () => { load_layers().then((panel) => { panel.toggle(); }); };
	const copy_visible_layers = () => { load_layers().then((panel) => { panel.copy_visible(); }); };
	const just_menus = make_just_menus({
		status_bar: {
			toggle: () => { status_bar.hidden = !status_bar.hidden; },
			check: () => !status_bar.hidden,
		},
		rulers: { toggle: () => { toggle_guide("rulers"); }, check: () => guides_on.rulers },
		gridlines: { toggle: () => { toggle_guide("gridlines"); }, check: () => guides_on.gridlines },
		toolbar: {
			get: () => (toolbar_auto ? "auto" : "always"),
			set: (mode) => { set_toolbar_auto(mode === "auto"); },
		},
		recent: {
			any: () => has_recent,
			make_items: () => recent.make_recent_items(),
		},
		on_phone: Boolean(phone),
		layers: toggle_layers,
		copy_visible_layers,
	});
	const menu_bar = MenuBar(just_menus);
	menu_bar.setKeyboardScope(); // until set_active(true)
	const icon_by_label = new Map(Object.entries(MENU_ICONS).map(([label, id]) => [localize(label), id]));
	/**
	 * Puts icons where a menu's check marks are, as Windows 11 Paint.
	 * @param {Element | null} popup
	 */
	const add_menu_icons = (popup) => {
		for (const item of popup?.querySelectorAll(".menu-item") ?? []) {
			const id = icon_by_label.get(item.getAttribute("aria-label") ?? "");
			if (id) {
				item.classList.add("just-menu-item-icon");
				item.querySelector(".menu-item-checkbox-area")?.append(icon(id));
			}
		}
	};
	for (const button of menu_bar.element.querySelectorAll(".menu-button")) {
		// (Not their submenus: Windows 11 Paint has no icons there.)
		add_menu_icons(document.getElementById(button.getAttribute("aria-controls") ?? ""));
	}
	const file_popup = document.getElementById(menu_bar.element.querySelector(".menu-button").getAttribute("aria-controls"));
	/** The menu is made again with what has just been read: no reading once more. */
	let is_known = false;
	file_popup.addEventListener("update", async () => {
		if (is_known) {
			return;
		}
		const had_recent = has_recent;
		if (remembers_recent()) { // (else it is not even loaded, D-082)
			recent ??= await import("./just-recent.js");
			has_recent = (await recent.refresh_recent()).length > 0;
		} else {
			has_recent = false;
		}
		if (has_recent !== had_recent) {
			is_known = true;
			file_popup.dispatchEvent(new CustomEvent("update"));
			is_known = false;
		}
	});
	follow_window_shortcuts(menu_bar, just_menus);
	// (Escape closed the menu; the next one leaves the menu bar, or the tools' letters would open menus.)
	menu_bar.element.addEventListener("keydown", (event) => {
		if (event.key === "Escape" && !event.defaultPrevented) {
			event.stopPropagation();
			/** @type {HTMLElement} */ (event.target).blur();
		}
	});

	// #region Canvas context menu (D-037 D6)
	/**
	 * Made when it is first opened (D-048): 18 rows with an icon, and what a menu bar listens to.
	 * WHY a menu bar of its own: os-gui has no context menus, but its menu
	 * bar's popups bring submenus (Rotate, Flip) and keyboard use. Its only
	 * button is an invisible point (CSS) placed where the menu should open.
	 */
	const make_context_menu = () => {
		const menus = { Canvas: make_canvas_menu(copy_visible_layers) };
		const bar = MenuBar(menus);
		follow_window_shortcuts(bar, menus);
		bar.setKeyboardScope(); // no Alt keys of its own
		const anchor = bar.element;
		anchor.classList.add("jspaint-just", "just-context-anchor");
		anchor.setAttribute("aria-hidden", "true");
		document.body.append(anchor);
		// When the menu closes, os-gui gives the focus back to the menu button
		// (Escape) or leaves it in the hidden popup (an item chosen with nothing
		// focused before): either would keep the keys from the canvas.
		const menu_button = /** @type {HTMLElement} */ (anchor.querySelector(".menu-button"));
		const popup = /** @type {HTMLElement} */ (document.getElementById(menu_button.getAttribute("aria-controls") ?? ""));
		// Icons, as Windows 11 Paint's (os-gui menus have none: they go in the
		// empty checkbox column), in the menu and its Rotate and Flip submenus.
		for (const each of [popup, ...[...popup.querySelectorAll(".menu-item[aria-controls]")].map((item) => document.getElementById(item.getAttribute("aria-controls") ?? ""))]) {
			each?.classList.add("just-context-menu");
			add_menu_icons(each);
		}
		menu_button.addEventListener("focus", () => {
			if (menu_button.getAttribute("aria-expanded") !== "true") {
				menu_button.blur();
			}
		});
		menu_button.addEventListener("release", () => {
			if (document.activeElement instanceof HTMLElement && popup.contains(document.activeElement)) {
				document.activeElement.blur();
			}
		});
		return { anchor, menu_button, popup };
	};
	/** @type {ReturnType<typeof make_context_menu> | undefined} */
	let context_menu;
	/**
	 * @param {number} x client px
	 * @param {number} y
	 * @param {boolean} from_keyboard highlight the first item
	 */
	const open_context_menu = (x, y, from_keyboard) => {
		menu_bar.closeMenus();
		close_flyout();
		context_menu ??= make_context_menu();
		const { anchor, menu_button, popup } = context_menu;
		// WHY: open already, it closed with this same click, and is still on its
		// way out: shown again before it is gone, it would not slide in (D-056).
		for (const animation of popup.getAnimations()) {
			animation.finish();
		}
		popup.getBoundingClientRect(); // (the page notices that it is gone)
		anchor.style.left = `${x}px`;
		anchor.style.top = `${y}px`;
		menu_button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		// (os-gui keeps it within the window's width only.) Too low: it opens
		// upwards from the point, as a native menu; failing that, it moves up.
		const rect = popup.getBoundingClientRect();
		if (rect.bottom > innerHeight) {
			const top = y - rect.height >= 0 ? y - rect.height : Math.max(0, innerHeight - rect.height);
			popup.style.top = `${top + window.scrollY}px`;
		}
		if (from_keyboard) {
			popup.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }));
		}
	};
	/** Where the last press was: the Magnifier zooms around it. @type {PointerEvent | undefined} */
	let last_press;
	canvas_area.addEventListener("pointerdown", (event) => { last_press = event; }, true);
	const is_selection_tool = () => selected_tools.length === 1 &&
		(selected_tool.id === TOOL_SELECT || selected_tool.id === TOOL_FREE_FORM_SELECT);
	// A right click with a selection tool opens the menu (owner, the VM: with
	// other tools it draws with color 2). The engine never sees the press:
	// the Select tools would start a new selection and drop the current one.
	canvas_area.addEventListener("pointerdown", (event) => {
		if (!is_active || event.button !== 2 || event.pointerType === "touch" || !is_selection_tool()) {
			return;
		}
		event.stopPropagation();
		event.preventDefault();
		// Opened on release, as in Windows: the release would otherwise land on
		// the menu (and the menu bar closes on a release outside it).
		window.addEventListener("pointerup", (up) => {
			if (up.button === 2) {
				setTimeout(() => { open_context_menu(up.clientX, up.clientY, false); });
			}
		}, { once: true });
	}, true);
	// The Menu key (and Shift+F10) also make the browser fire "contextmenu"
	// at the focused element, which could be outside the app (no menu of
	// upstream's prevents it there): the browser's own menu would show too.
	let keyboard_menu_at = -Infinity; // (not 0: every right click in the first second would count)
	window.addEventListener("contextmenu", (event) => {
		if (performance.now() - keyboard_menu_at < 1000) {
			keyboard_menu_at = -Infinity;
			event.preventDefault();
		}
	}, true);
	/** Shift+F10, the Menu key: at the selection, or the middle of the picture in view. */
	const open_context_menu_from_keyboard = () => {
		keyboard_menu_at = performance.now();
		const target = (selection?.$el[0] ?? main_canvas).getBoundingClientRect();
		const area = canvas_area.getBoundingClientRect();
		const left = Math.max(target.left, area.left);
		const right = Math.min(target.right, area.right);
		const top = Math.max(target.top, area.top);
		const bottom = Math.min(target.bottom, area.bottom);
		open_context_menu((left + right) / 2, (top + bottom) / 2, true);
	};
	// #endregion

	const save = button({ icon: "save", tooltip: "Save", shortcut: "Ctrl+S", action: () => { file_save(); } });
	/** Undo and Redo work on an open text box first, then on the picture (D-045). @param {"undo" | "redo"} step */
	const step_text = (step) => text_bar.steps()?.[step]();
	const undo_button = button({ icon: "undo", tooltip: "Undo", shortcut: "Ctrl+Z", action: () => { if (!step_text("undo")) { undo(); } } });
	const redo_button = button({ icon: "redo", tooltip: "Redo", shortcut: "Ctrl+Y", action: () => { if (!step_text("redo")) { redo(); } } });
	// Automatically hide toolbar: this button shows the toolbar over the
	// canvas and hides it again (VM: `toolbar-hidden.png`, `hide-toolbar.png`,
	// after Undo and Redo).
	const show_toolbar_button = button({ icon: "eye", label: "Show toolbar", class_name: "just-standard just-show-toolbar", action: () => { show_toolbar_over(!toolbar_over); } });
	// Windows 11 Paint: a megaphone left of the gear (D-037 D9).
	const news_button = button({ icon: "megaphone", tooltip: "What's new", action: () => { show_news(); } });
	// Windows 11 Paint marks the megaphone with a dot while there is news;
	// here: until News is opened, shared with the Win98 indicator (D-042).
	// event.detail is 0 for a click made with Enter or Space: then focus moves along.
	const settings_button = button({ icon: "settings", tooltip: "Settings", class_name: "just-open-settings", action: (event) => { show_settings(true, event.detail === 0); } });
	// (On a phone the megaphone is in Settings, and the gear shows its dot: just-phone.css.)
	for (const b of [news_button, settings_button]) {
		b.classList.toggle("just-news-unseen", is_latest_news_unseen());
		window.addEventListener("news-seen", () => { b.classList.remove("just-news-unseen"); });
	}
	const menu_row = el("div", "just-menu-row", [
		menu_bar.element,
		el("span", "just-divider"),
		save,
		el("span", "just-divider"),
		undo_button,
		redo_button,
		show_toolbar_button,
		el("span", "just-spacer"),
		news_button,
		settings_button,
	]);
	const update_history_buttons = () => {
		undo_button.disabled = undos.length < 1 && !text_bar.steps()?.can_undo();
		// (While there is text, the picture's own Redo would throw it away.)
		redo_button.disabled = textbox?.editor.text ? !text_bar.steps()?.can_redo() : redos.length < 1 && !text_bar.steps()?.can_redo();
	};
	const text_bar = build_text_bar(update_history_buttons);
	// #endregion

	const { toolbar, update: update_toolbar, set_active: set_toolbar_active } = build_toolbar(text_bar.set_color, toggle_layers);
	// The focus and the selection stay in an open text box (D-045), as with its bar;
	// a folded group and the lists are outside of the toolbar.
	document.addEventListener("mousedown", (event) => {
		const pressed = /** @type {Element} */ (event.target).closest?.("button");
		if (is_active && textbox && pressed &&
			(pressed === undo_button || pressed === redo_button || pressed.closest(".just-toolbar, .just-flyout"))) {
			event.preventDefault();
		}
	}, true);
	const top = el("div", "jspaint-just just-top", [menu_row, toolbar]);
	show_toolbar_mode = () => {
		top.classList.toggle("just-toolbar-auto", toolbar_auto);
		top.classList.toggle("just-toolbar-over", toolbar_auto && (toolbar_over || toolbar_leaving !== null));
		show_toolbar_button.hidden = !toolbar_auto;
		set_icon(show_toolbar_button, toolbar_over ? "eye-off" : "eye");
		show_toolbar_button.querySelector(".just-button-label").textContent = localize(toolbar_over ? "Hide toolbar" : "Show toolbar");
	};
	show_toolbar_mode();
	// The shown toolbar goes away at a click outside it and its popups. The
	// click itself acts as well (draws, selects): Windows 11 Paint lets the
	// user draw right after picking a tool (owner, VM; D-037 2026-12-17).
	document.addEventListener("pointerdown", (event) => {
		const target = /** @type {Element} */ (event.target);
		if (!is_active || !toolbar_over || toolbar.contains(target) || show_toolbar_button.contains(target) ||
			target.closest?.(".just-flyout")) {
			return;
		}
		show_toolbar_over(false);
	}, true);

	// #region Sliders
	const size_slider = el("input", "just-slider");
	size_slider.type = "range";
	size_slider.max = String(SIZE_STEPS);
	size_slider.setAttribute("aria-label", localize("Size"));
	/** Shows a size on the slider, unless its position already gives it. */
	const show_size = (size) => {
		if (size_at(Number(size_slider.value)) !== size) {
			size_slider.value = String(position_of(clamp_size(size)));
		}
		size_slider.setAttribute("aria-valuetext", `${size}px`);
		size_slider.style.setProperty("--fill", `${Number(size_slider.value) / SIZE_STEPS * 100}%`);
	};
	/** @param {number} size */
	const set_size = (size) => {
		const tool_size = size_of_tool();
		if (!tool_size) {
			return;
		}
		tool_size.set(size);
		$G.trigger("option-changed");
		size_slider.dataset.tooltip = `${size}px`;
		show_tooltip(size_slider);
		show_size_preview();
		end_size_preview_soon();
	};
	size_slider.addEventListener("input", () => {
		set_size(size_at(Number(size_slider.value)));
	});
	size_slider.addEventListener("keydown", (event) => {
		const size = size_of_tool();
		const key = SIZE_KEYS[event.key];
		if (size && key && !event.ctrlKey && !event.altKey && !event.metaKey) {
			event.preventDefault();
			// WHY not clamped to SIZE_MAX: in the Win98 family "+" (app.js)
			// takes sizes to 500 px; a key here must not move one the wrong way.
			set_size(Math.max(lowest_size(), Math.min(key(size.get()), Math.max(SIZE_MAX, size.get()))));
		}
	});

	// Windows 11 Paint shows the size on the canvas while the slider moves
	// (D-037; Microsoft: "preview the selected size on the canvas as you
	// drag the slider"): the tool's footprint, in its color, in the middle
	// of the view, at the current zoom.
	const size_preview = el("canvas", "just-size-preview");
	size_preview.hidden = true;
	let dragging_size = false;
	/** @type {number | undefined} */
	let size_preview_timer;
	const hide_size_preview = () => {
		clearTimeout(size_preview_timer);
		size_preview.hidden = true;
	};
	const show_size_preview = () => {
		const size = size_of_tool()?.get();
		// (Not for shapes: an open one shows its thickness itself, and this would cover it.)
		if (!size || SHAPE_TOOLS.includes(selected_tool.id)) {
			return;
		}
		const eraser = selected_tool.id === TOOL_ERASER;
		const ctx = /** @type {CanvasRenderingContext2D} */ (size_preview.getContext("2d"));
		// (Resizing clears the canvas and resets the context. A brush gets a
		// pixel around: its stamp may be one wider than its size.)
		size_preview.width = eraser ? size : size + 2;
		size_preview.height = size_preview.width;
		const center = Math.ceil(size / 2) + 1;
		if (eraser) {
			ctx.fillRect(0, 0, size, size);
		} else {
			// The pencil and brushes paint with their brush; the airbrush
			// sprays within a circle.
			const brush = selected_tool.get_brush?.() ?? { shape: "circle", size };
			if (has_soft_edges(selected_tool)) {
				soft_brush.stamp(ctx, { x: center, y: center }, brush);
			} else {
				stamp_brush_canvas(ctx, center, center, brush.shape, brush.size);
			}
		}
		ctx.globalCompositeOperation = "source-in";
		ctx.globalAlpha = Number(opacity.slider.value) / 100;
		ctx.fillStyle = eraser ? get_empty_color() : selected_colors[get_color_slots().main];
		ctx.fillRect(0, 0, size_preview.width, size_preview.height);
		size_preview.classList.toggle("just-size-preview-sharp", magnification * window.devicePixelRatio >= 1);
		const width = size_preview.width * magnification;
		const height = size_preview.height * magnification;
		const view = canvas_area.getBoundingClientRect();
		size_preview.style.left = `${view.left + (view.width - width) / 2}px`;
		size_preview.style.top = `${view.top + (view.height - height) / 2}px`;
		size_preview.style.width = `${width}px`;
		size_preview.style.height = `${height}px`;
		// Within the view: a big brush at a high zoom would cover the toolbar.
		size_preview.style.clipPath = `inset(${Math.max(0, (height - view.height) / 2)}px ${Math.max(0, (width - view.width) / 2)}px)`;
		size_preview.hidden = false;
	};
	/** After a key it is shown for a moment, with the tooltip. */
	const end_size_preview_soon = () => {
		clearTimeout(size_preview_timer);
		if (!dragging_size) {
			size_preview_timer = window.setTimeout(() => {
				hide_size_preview();
				hide_tooltip();
			}, 800);
		}
	};
	const end_size_drag = () => {
		dragging_size = false;
		hide_size_preview();
		window.removeEventListener("pointerup", end_size_drag);
		window.removeEventListener("pointercancel", end_size_drag);
	};
	const start_size_drag = () => {
		dragging_size = true;
		show_size_preview();
		window.addEventListener("pointerup", end_size_drag);
		window.addEventListener("pointercancel", end_size_drag);
	};
	size_slider.addEventListener("pointerdown", start_size_drag);
	/**
	 * A slider in percent, in a card of its own. Kept for the session, as the sizes.
	 * @param {string} icon_id
	 * @param {string} name
	 * @param {number} value at start
	 * @param {(percent: number) => void} apply gives it to the engine
	 */
	const percent_slider = (icon_id, name, value, apply) => {
		const slider = el("input", "just-slider");
		slider.type = "range"; // (0 to 100)
		slider.value = String(value);
		slider.setAttribute("aria-label", localize(name));
		const show = () => {
			const percent = `${slider.value}%`;
			slider.style.setProperty("--fill", percent);
			slider.setAttribute("aria-valuetext", percent);
			slider.dataset.tooltip = localize(`${name}: %1`, percent);
			apply(Number(slider.value));
		};
		slider.addEventListener("input", () => {
			show();
			slider.dataset.tooltip = `${slider.value}%`;
			show_tooltip(slider);
		});
		// At the release the tooltip names the slider again.
		slider.addEventListener("change", show);
		show();
		return { slider, show, card: el("div", "just-slider-card", [icon(icon_id), slider]) };
	};
	// The engine gets them only while Just is active (set_active).
	// Fill, as in Windows 11 Paint (`fill-slider.png`): 0 % at start.
	const tolerance = percent_slider("fill", "Tolerance", 0, (percent) => { set_fill_tolerance(is_active ? percent : 0); });
	const opacity = percent_slider("opacity", "Opacity", 100, (percent) => { set_stroke_opacity(is_active ? percent / 100 : 1); });
	opacity.card.classList.add("just-opacity-card");
	// Each tool and each brush has its own, as in Windows 11 Paint (D-071, D-078).
	/** @type {Record<string, string>} */
	const opacities = {};
	const opacity_of = () => (selected_tool.id === TOOL_BRUSH ? brush_shape : selected_tool.id);
	opacity.slider.addEventListener("input", () => {
		opacities[opacity_of()] = opacity.slider.value;
		show_size_preview();
		end_size_preview_soon();
	});
	opacity.slider.addEventListener("pointerdown", start_size_drag);
	const side = el("div", "jspaint-just just-side", [
		el("div", "just-slider-card", [icon("size"), size_slider]),
		opacity.card,
		tolerance.card,
	]);
	const update_sliders = () => {
		const size = size_of_tool();
		const fill = selected_tools.length === 1 && selected_tool.id === TOOL_FILL;
		side.hidden = !size && !fill;
		size_slider.parentElement.hidden = !size;
		opacity.card.hidden = !size || SHAPE_TOOLS.includes(selected_tool.id);
		opacity.slider.value = opacities[opacity_of()] ?? "100";
		opacity.show();
		tolerance.card.hidden = !fill;
		if (size) {
			show_size(size.get());
			size_slider.dataset.tooltip = localize("Size: %1", `${size.get()}px`);
		}
	};
	// #endregion

	// #region Status bar
	const canvas_size = el("span");
	const zoom_input = el("input", "just-zoom-input");
	zoom_input.setAttribute("aria-label", localize("Zoom"));
	zoom_input.inputMode = "decimal";
	zoom_input.addEventListener("change", () => {
		const value = parseFloat(zoom_input.value.replace(",", ".")); // (a decimal comma, as in Polish)
		if (isFinite(value) && value > 0) {
			zoom_to(value / 100);
		}
		update_status();
	});
	zoom_input.addEventListener("focus", () => { zoom_input.select(); });
	// WHY: "change" fires on Enter while the field still has focus, so
	// update_status() kept the typed text; show the real zoom once it leaves.
	zoom_input.addEventListener("blur", () => { update_status(); });
	zoom_input.addEventListener("keydown", (event) => {
		if (event.key === "Escape") {
			zoom_input.value = percent(magnification);
		}
		if (event.key === "Enter" || event.key === "Escape") {
			zoom_input.blur();
		}
	});
	document.addEventListener("pointerdown", (event) => {
		// (A button of the toolbar does not take the focus, and in the field the app's keys do nothing.)
		if (document.activeElement === zoom_input && event.target !== zoom_input) {
			zoom_input.blur();
		}
	}, true);
	const zoom_flyout = make_flyout("just-zoom-flyout");
	const zoom_more = button({ icon: "chevron-down", tooltip: "Zoom presets", class_name: "just-zoom-more" });
	zoom_more.addEventListener("click", () => { // (before the list opens, D-048)
		zoom_flyout.append(...[...ZOOM_STEPS].reverse().map((step) => flyout_item({ label: percent(step), action: () => { zoom_to(step); } })));
	}, { once: true });
	attach_flyout(zoom_more, zoom_flyout);
	// Linear over the whole range, as in Windows 11 Paint (measured from the
	// inventory screenshots at 82.5 % and 800 %).
	const zoom_slider = el("input", "just-zoom-slider");
	zoom_slider.type = "range";
	zoom_slider.min = String(ZOOM_MIN * 100);
	zoom_slider.max = String(ZOOM_MAX * 100);
	zoom_slider.step = "0.5";
	zoom_slider.setAttribute("aria-label", localize("Zoom"));
	// Dragging follows the thumb directly, without animation.
	zoom_slider.addEventListener("input", () => { zoom_to(Number(zoom_slider.value) / 100, undefined, false); });
	const status_fields = el("span", "just-status-fields");
	status_bar.append(
		status_fields,
		el("span", "just-status-field", [icon("canvas-size"), canvas_size]),
		el("span", "just-spacer"),
		button({ icon: "fit", tooltip: "Fit to window", action: zoom_to_fit }),
		el("span", "just-zoom-box", [zoom_input, zoom_more]),
		button({ icon: "zoom-out", tooltip: "Zoom out", action: () => { zoom_step(-1); } }),
		zoom_slider,
		button({ icon: "zoom-in", tooltip: "Zoom in", action: () => { zoom_step(1); } }),
	);
	for (const slider of [size_slider, opacity.slider, tolerance.slider, zoom_slider]) {
		// WHY: a slider that has the focus takes all keys, so after a drag Ctrl+Z, Delete and the tools'
		// letters did nothing, and an open text box got no more text. (Reached with Tab it keeps it.)
		slider.addEventListener("pointerdown", () => {
			const before = document.activeElement;
			window.addEventListener("pointerup", () => {
				if (before !== slider) {
					slider.blur();
					/** @type {HTMLElement | null} */ (before)?.focus({ preventScroll: true });
				}
			}, { once: true });
		});
	}
	const position_field = el("span", "just-status-field", [icon("pointer")]);
	const size_field = el("span", "just-status-field just-status-selection", [icon("select")]);
	status_fields.append(position_field, size_field);
	const update_status = () => {
		const size = `${main_canvas.width} × ${main_canvas.height}px`;
		// (Also in every frame of a zoom: the same text again would lay out the bar.)
		if (canvas_size.textContent !== size) {
			canvas_size.textContent = size;
		}
		if (document.activeElement !== zoom_input) {
			zoom_input.value = percent(magnification);
		}
		zoom_slider.value = String(magnification * 100);
		const fraction = (magnification - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN);
		zoom_slider.style.setProperty("--fill", `${fraction * 100}%`);
	};
	// #endregion

	// #region Canvas area
	// Windows 11 Paint centers the picture in the canvas area. The engine
	// places the canvas at the area's padding (handles read it), so the
	// padding does the centering.
	/**
	 * @param {number} room_width the canvas area without its scroll bars
	 * @param {number} room_height
	 * @returns {boolean} whether the padding changed
	 */
	const place_canvas = (room_width, room_height) => {
		const width = main_canvas.width * magnification;
		const height = main_canvas.height * magnification;
		const left = Math.max(CANVAS_MARGIN, Math.floor((room_width - width) / 2));
		const top = Math.max(CANVAS_MARGIN, Math.floor((room_height - height) / 2));
		const padding = `${top}px ${left}px`;
		if (canvas_area.style.padding === padding) {
			return false;
		}
		canvas_area.style.padding = padding;
		return true;
	};
	// WHY the preview here: it must follow the canvas in the same frame, or
	// it lags one frame behind each zoom step.
	const follow_canvas = () => {
		refresh_canvas_view(false);
		guides.update();
	};
	const layout_canvas = () => {
		const moved = place_canvas(canvas_area.clientWidth, canvas_area.clientHeight);
		follow_canvas();
		return moved;
	};
	// For a window or picture size change (zoom places the canvas itself,
	// through set_canvas_layout_hook).
	const center_canvas = () => {
		// (A zoom places the canvas in each of its frames; after the last one
		// this runs once more.)
		if (!is_active || is_zooming()) {
			return;
		}
		if (horizontal.scrollWidth > horizontal.clientWidth || horizontal.scrollHeight > horizontal.clientHeight) {
			// WHY: the window has got smaller, and the padding that centered the picture keeps the area as big as
			// it was: a small picture stood at the window's edge, or beyond it.
			canvas_area.style.padding = `${CANVAS_MARGIN}px`;
		}
		const is_moved = layout_canvas();
		// WHY always: a picture bigger than the view stays where it was in there, but the view itself
		// moves (the toolbar hides). A selection dragged next jumped as far as the toolbar is high.
		update_canvas_rect();
		if (is_moved) {
			$G.triggerHandler("resize"); // (the handles and the grid)
		}
		update_status();
	};
	/** @type {Animation | null} */
	let gliding = null;
	/** The picture glides to its new place, when something takes or gives back room beside it. @param {() => void} change */
	const glide_canvas = (change) => {
		const { left } = main_canvas.getBoundingClientRect(); // (also on its way, of the glide before)
		gliding?.cancel();
		change();
		center_canvas();
		const way = left - main_canvas.getBoundingClientRect().left;
		if (Math.abs(way) < 1 || !is_active || !animations_on()) {
			return;
		}
		// WHY the whole area, not the padding frame by frame: that would lay out the page 15 times.
		const glide = canvas_area.animate({ transform: [`translateX(${way}px)`, "none"] }, { duration: 250, easing: "cubic-bezier(0, 0, 0, 1)" });
		gliding = glide;
		glide.onfinish = glide.oncancel = () => {
			if (gliding === glide) {
				gliding = null;
				update_canvas_rect(); // (someone may have measured it on its way)
			}
		};
	};
	// The pointer draws where the picture is seen: it stands still from the first press on.
	canvas_area.addEventListener("pointerdown", () => { gliding?.cancel(); }, true);
	// WHY a frame later: changing the padding inside the observer callback
	// resizes what it observes ("ResizeObserver loop" error).
	let center_queued = false;
	const canvas_observer = new ResizeObserver(() => {
		if (!center_queued) {
			center_queued = true;
			requestAnimationFrame(() => {
				center_queued = false;
				center_canvas();
			});
		}
	});
	// #endregion

	// #region Settings page
	const settings = el("div", "jspaint-just just-settings");
	settings.hidden = true;
	settings.setAttribute("role", "region");
	settings.setAttribute("aria-label", localize("Settings"));
	/**
	 * Choices that apply at once.
	 * @param {string} name
	 * @param {[string, string][]} choices value, label
	 * @param {(value: string) => void} [on_choice]
	 */
	const live_radios = (name, choices, on_choice = set_theme) => {
		const box = radios(name, choices);
		box.addEventListener("change", (event) => { on_choice(/** @type {HTMLInputElement} */ (event.target).value); });
		return box;
	};
	settings.append(el("div", "just-settings-header", [
		button({ icon: "back", tooltip: "Back", action: (event) => { show_settings(false, event.detail === 0); } }),
		el("h1", "", [localize("Settings")]),
	]));
	/** The page under its header, made when it is first opened (D-048). (The phone's layout puts a button into the header: that is there from the start.) */
	const make_settings = () => {
		const app_theme = el("details", "just-card just-expander", [
			el("summary", "", [icon("brush"), el("span", "", [localize("App theme")]), icon("chevron-down")]),
			live_radios("just-app-theme", [
				["just-light.css", "Light"],
				["just-dark.css", "Dark"],
				[JUST_SYSTEM_THEME, "Use system setting"],
			]),
		]);
		app_theme.open = true;
		// (The Win98 UI has it in Extras.) The language changes with a reload, which asks
		// first: until then the one in use stays marked.
		const language = el("details", "just-card just-expander", [
			el("summary", "", [icon("language"), el("span", "", [localize("Language")]), icon("chevron-down")]),
			live_radios("just-language", available_languages.map((code) => [code, get_language_endonym(code)]), (code) => {
				show_choices();
				set_language(code);
			}),
		]);
		const show_choices = () => {
			for (const input of settings.querySelectorAll("input")) {
				if (input.type === "radio") {
					input.checked = [get_theme_choice(), get_language()].includes(input.value);
				}
			}
		};
		// The choices are kept per browser (D-037, D-074 Am. 2).
		const animation_card = make_toggle_card("animation", "Animations", "Smooth transitions in the app", animations_on, set_animations);
		const recent_card = make_toggle_card("history", "Remember recent drawings", "For File > Recent and History; off empties the list", remembers_recent, (on) => {
			set_remembers_recent(on);
			if (!on) {
				recent?.forget_recent();
			}
		});
		const unsaved_card = make_unsaved_card();
		// "Version 1.7.0" in the Win98 About -> "JuStPaint 1.7.0", as Windows 11's "Paint 11...".
		const version = (document.getElementById("jspaint-version")?.textContent ?? "").replace(/^Version /, "JuStPaint ");
		/**
		 * A local document (license, policy) in a new tab; it works offline.
		 * @param {string} label
		 * @param {string} href
		 */
		const doc_link = (label, href) => {
			const a = el("a", "just-link", [localize(label)]);
			a.href = href;
			a.target = "_blank";
			return a;
		};
		// D-038: "Send feedback" opens the repository's issues, without a referrer.
		const FEEDBACK_URL = "https://github.com/JuStPaint-JSt/JuStPaint/issues";
		const DONATE_URL = "https://github.com/sponsors/WszystkoiNic"; // (D-103)
		settings.append(el("div", "just-settings-columns", [
			el("div", "just-settings-column", [
				el("h2", "", [localize("Appearance")]),
				app_theme,
				animation_card.card,
				language,
				el("h2", "", [localize("General")]),
				recent_card.card,
				unsaved_card.card,
				el("h2", "", [localize("Classic interface")]),
				el("div", "just-card", [
					el("p", "just-card-text", [localize("The Windows 98 look of JS Paint. It stays, as a tribute to its author, Isaiah Odhner, and for everyone who likes it better.")]),
					live_radios("just-classic-theme", [
						[CLASSIC_SYSTEM_THEME, "Classic - follow the system setting"],
						["classic.css", "Classic Light"],
						["dark.css", "Classic Dark"],
						["modern.css", "Modern Light"],
						["modern-dark.css", "Modern Dark"],
					]),
				]),
			]),
			el("div", "just-settings-column just-settings-about", [
				el("h2", "", [localize("About JuStPaint")]),
				// Texts and links: D-037, D-038; 1j01's credit and the MIT
				// license always stay (D-003).
				el("p", "", [
					version, el("br", ""),
					// U+1F12F is the copyleft sign (owner, D-038 Amendment 3).
					"\u{1F12F} 2026 WiN - Wszystko i Nic. All rights reversed.", el("br", ""),
					localize("Based on JS Paint by Isaiah Odhner."),
				]),
				el("div", "just-settings-links", [
					doc_link("License Terms", "GPL-3.0.txt"),
					doc_link("Privacy Policy", "PRIVACY.txt"),
					doc_link("JS Paint License", "LICENSE.txt"),
					doc_link("Third-Party Software Acknowledgements", "THIRD-PARTY-NOTICES.txt"),
				]),
				el("div", "just-settings-buttons", [
					button({ label: "Donate", class_name: "just-standard", action: () => { window.open(DONATE_URL, "_blank", "noopener,noreferrer"); } }),
					button({ label: "Send feedback", class_name: "just-standard", action: () => { window.open(FEEDBACK_URL, "_blank", "noopener,noreferrer"); } }),
					button({ label: "Take the tour", class_name: "just-standard", action: () => { use_part(() => import("./just-welcome.js"), ({ show_welcome }) => { show_welcome(); }); } }),
				]),
			]),
		]));
		return () => {
			show_choices();
			animation_card.show();
			unsaved_card.show();
		};
	};
	/** Shows what is chosen now. @type {(() => void) | undefined} */
	let show_settings_now;
	/**
	 * @param {boolean} show
	 * @param {boolean} [move_focus] for keyboard users
	 */
	function show_settings(show, move_focus = false) {
		close_flyout();
		menu_bar.closeMenus();
		// WHY: a clicked radio or switch keeps focus while hidden, and the
		// app ignores keys typed into inputs, so Ctrl+0 and the rest would
		// stop working until the next click.
		if (!show && document.activeElement instanceof HTMLElement && settings.contains(document.activeElement)) {
			document.activeElement.blur();
		}
		settings.hidden = !show;
		phone_layout?.back_from_settings(show);
		if (is_active) {
			menu_bar.setKeyboardScope(...(show ? [] : [window])); // (Alt+F would open the menu over the page)
		}
		app.classList.toggle("just-settings-open", show);
		if (show) {
			show_settings_now ??= make_settings();
			show_settings_now();
			if (move_focus) {
				settings.querySelector("button")?.focus();
			}
		} else if (move_focus) {
			settings_button.focus();
		}
	}
	// WHY on the document: after a mouse click on the gear the focus stays
	// on the gear, outside the page, and the app's own keys do nothing while
	// Settings is open (D-039) - Escape must still close it. (A flyout and a
	// native dialog stop their own Escape first.)
	document.addEventListener("keydown", (event) => {
		// (Not one that closes a message over it.)
		if (event.key === "Escape" && !settings.hidden && !(event.target instanceof Element && event.target.closest(".window"))) {
			event.stopPropagation(); // the app would take it for the picture, and put a selection down
			show_settings(false, true);
		}
	});
	// #endregion

	$V.prepend(top);
	$V.append(status_bar);
	horizontal.insertBefore(side, canvas_area);
	horizontal.append(...guides.elements, text_bar.element);
	app.append(settings, size_preview);
	const parts = [top, side, status_bar, text_bar.element, ...guides.elements];
	// Built hidden: only set_active(true) shows them (the family may have
	// changed back to Win98 while this module was loading).
	for (const part of parts) {
		part.classList.add("ui-family-hidden");
	}

	// #region Keys (D-037: Windows 11 Paint's; the Win98 family keeps its own)
	/**
	 * Ctrl with the numpad's "+" / "-": the tool's size, one pixel at a time (as the
	 * slider's arrows), or the next shape thickness.
	 * @param {1 | -1} direction
	 */
	const step_tool_size = (direction) => {
		if (selection) {
			// As upstream's "+" and "-": the selection doubles or halves.
			selection.scale(2 ** direction);
			return;
		}
		const size = size_of_tool();
		if (size) {
			const current = size.get();
			// Shapes step through the Size list up to its end, then on 1 px
			// at a time, as in Windows 11 Paint (D-037 g).
			const last = THICKNESSES[THICKNESSES.length - 1];
			const in_list = SHAPE_TOOLS.includes(selected_tool.id) && (direction > 0 ? current < last : current <= last);
			const next = !in_list ? current + direction : direction > 0 ?
				THICKNESSES.find((thickness) => thickness > current) :
				[...THICKNESSES].reverse().find((thickness) => thickness < current);
			if (next) {
				// (As the slider's keys: never the wrong way from over 248 px.)
				set_size(Math.max(lowest_size(), Math.min(next, Math.max(SIZE_MAX, current))));
			}
		}
		// As upstream's "+" and "-": a stroke in progress and the tool's
		// footprint at the pointer take the new size at once.
		if (pointer_active && pointer) {
			for (const tool of selected_tools) {
				tool_go(tool);
			}
		}
		update_helper_layer();
	};
	/**
	 * Page Up, Page Down, Home and End, with Ctrl Home and End sideways, move the view (D-097).
	 * WHY by hand: the browser does it only after a click in the canvas area.
	 * @param {KeyboardEvent} event
	 * @returns {boolean} handled
	 */
	const handle_scroll_key = (event) => {
		if (!/^(PageUp|PageDown|Home|End)$/.test(event.key)) {
			return false;
		}
		const { clientHeight, scrollHeight, scrollWidth, scrollTop, scrollLeft } = canvas_area;
		const place = {
			"false PageUp": [scrollLeft, scrollTop - clientHeight],
			"false PageDown": [scrollLeft, scrollTop + clientHeight],
			"false Home": [scrollLeft, 0],
			"false End": [scrollLeft, scrollHeight],
			"true Home": [0, scrollTop],
			"true End": [scrollWidth, scrollTop],
		}[`${event.ctrlKey || event.metaKey} ${event.key}`];
		if (!place || event.altKey || event.shiftKey || !settings.hidden || (/** @type {Element} */ (event.target)).closest?.(`input, select, textarea, [contenteditable], [role=slider], [role=listbox], ${NOT_FOR_TOOL_KEYS}`)) {
			return false;
		}
		canvas_area.scrollTo(place[0], place[1]);
		return true;
	};
	/**
	 * @param {KeyboardEvent} event
	 * @returns {boolean} whether the key was handled (the app then prevents
	 * its default and skips its own keys)
	 */
	const handle_key = (event) => {
		const ctrl = event.ctrlKey || event.metaKey;
		// WHY the letter, not event.code: app.js picks these by the letter
		// typed, which is another key on e.g. a Dvorak layout.
		const letter = event.key.toUpperCase();
		// WHY: held a moment too long, the second Cut would take the whole picture, as nothing is selected any more.
		if (event.repeat && !event.altKey && (ctrl ? /^(X|C|INSERT)$/.test(letter) : event.shiftKey && event.key === "Delete")) {
			return true;
		}
		if (handle_zoom_key(event) || handle_open_shape_key(event) || handle_scroll_key(event)) {
			return true;
		}
		const plain = !ctrl && !event.altKey && !event.shiftKey;
		if (plain && event.key === "F11") {
			// Leaving it: View Bitmap closes on any key and prevents its default.
			if (!event.repeat) {
				view_bitmap();
			}
			return true;
		}
		if (plain && event.key === "F12") {
			// (Not again from a held key or a dialog, e.g. Save As itself.)
			if (!event.repeat && !(/** @type {Element} */ (event.target)).closest?.(".window")) {
				file_save_as();
			}
			return true;
		}
		if (ctrl && !event.altKey) {
			// WHY handled for every tool: the browser would zoom the whole
			// page, menus and toolbar included.
			if (event.code === "NumpadAdd" || event.code === "NumpadSubtract") {
				step_tool_size(event.code === "NumpadAdd" ? 1 : -1);
				return true;
			}
			// On the main keyboard they zoom the picture (D-097).
			// ("_": Ctrl+Shift+"-", which the browser takes as zoom out too.)
			if (["+", "=", "-", "_"].includes(event.key)) {
				zoom_step(event.key === "+" || event.key === "=" ? 1 : -1);
				return true;
			}
		}
		// Upstream's Ctrl+I (Invert colors), also with Alt (D-032's tab
		// fallback), means something else in Windows 11 Paint (Ctrl+Shift+I):
		// it does nothing here. Ctrl+I is still italic for the Text tool.
		if (ctrl && !event.shiftKey && letter === "I" && !textbox) {
			return true;
		}
		// Ctrl+R, Ctrl+G: Rulers, Gridlines (D-037 D7; upstream's Flip/Rotate
		// and its grid at 400 % and up).
		if (ctrl && !event.shiftKey && (letter === "R" || letter === "G")) {
			if (!event.repeat) {
				toggle_guide(letter === "R" ? "rulers" : "gridlines");
			}
			return true;
		}
		// Shift+F10, the Menu key: the canvas's context menu (D-037 D6).
		if ((event.key === "ContextMenu" && !ctrl && !event.altKey) || (event.shiftKey && !ctrl && !event.altKey && event.key === "F10")) {
			if (!(/** @type {Element} */ (event.target)).closest?.(`${NOT_FOR_TOOL_KEYS}, input, textarea, .just-settings`)) {
				open_context_menu_from_keyboard();
				return true;
			}
			return false;
		}
		// The layers' (not in a text or a field: Ctrl+Shift+C and the rest are the browser's there).
		// (Ctrl+Shift+N works in a text too, D-097: it is put down first.)
		if (ctrl && !event.altKey && settings.hidden && (event.shiftKey ? /^(H|B|N|C|PAGEUP|PAGEDOWN|DELETE)$/.test(letter) : letter === "H") &&
			!(/** @type {Element} */ (event.target)).closest?.(event.shiftKey && letter === "N" ? "input, .window" : "input, textarea, [contenteditable], .window")) {
			if (layers_panel) {
				return layers_panel.handle_key(event);
			}
			load_layers().then((panel) => { panel.handle_key(event); });
			return true;
		}
		// Ctrl+Shift+S: Save as project (D-098; Save As in the Win98 UI).
		if (ctrl && event.shiftKey && !event.altKey && letter === "S") {
			if (!event.repeat) {
				file_save_as(undefined, undefined, PROJECT_FORMAT);
			}
			return true;
		}
		// Ctrl+Shift+I: Invert color (Windows 11; upstream's Ctrl+I, D-037 D5).
		if (ctrl && event.shiftKey && !event.altKey && letter === "I") {
			if (!event.repeat) {
				image_invert_colors();
			}
			return true;
		}
		// Ctrl+Shift+X: Crop (D-037 D6). (The letter, as for Ctrl+I above.)
		if (ctrl && event.shiftKey && !event.altKey && letter === "X") {
			if (!event.repeat) {
				crop_to_selection();
			}
			return true;
		}
		// These do the same as without Shift in the Win98 UI, and nothing in Windows 11 Paint.
		if (ctrl && event.shiftKey && !event.altKey && /^[AEFORW]$/.test(letter)) {
			return true;
		}
		if (selection && !pointer_active) {
			if (event.altKey && event.key in ARROWS) {
				stretch_selection(/** @type {import("../OnCanvasSelection.js").OnCanvasSelection} */ (selection), event.key, ctrl ? 1 : 10);
				return true;
			}
			if (event.key === " " && !event.altKey && !event.shiftKey && !is_control(event.target)) {
				deselect();
				return true;
			}
		}
		if (event.altKey && !ctrl && !event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
			return true; // (one press too many would leave the page: Back and Forward)
		}
		const key = event.key.toLowerCase();
		const tool_id = TOOL_KEYS[key];
		if ((tool_id || key === "s") && plain && !event.repeat && !pointer_active && settings.hidden && !(/** @type {Element} */ (event.target)).closest?.(NOT_FOR_TOOL_KEYS)) {
			if (key === "s") {
				pick_select_tool();
			} else if (selected_tool.id === tool_id && KEYS_THERE_AND_BACK.includes(key)) {
				// (After Z, Z the tool before is the Magnifier itself.)
				const [before] = return_to_tools;
				select_tool(before.id === tool_id ? get_tool_by_id(TOOL_PENCIL) : before);
			} else {
				select_tool(get_tool_by_id(tool_id));
			}
			return true;
		}
		return false;
	};
	// #endregion

	// #region Layers (D-095): loaded when the panel is first opened, or a drawing has some
	/** @type {ReturnType<typeof import("./just-layers.js").make_layers_panel> | undefined} */
	let layers_panel;
	const load_layers = async () => {
		const { make_layers_panel } = await import("./just-layers.js");
		layers_panel ??= make_layers_panel({ horizontal,
			app,
			canvas_area,
			on_toggle: (is_open, show) => {
				toolbar.querySelector(".just-layers-button").setAttribute("aria-pressed", String(is_open));
				glide_canvas(show);
			} });
		return layers_panel;
	};
	// #endregion

	// #region On a phone (D-090)
	/** @type {ReturnType<typeof import("./just-phone.js").make_phone_layout> | undefined} */
	let phone_layout;
	const show_phone_layout = () => {
		const on = is_active && phone_query.matches;
		if (on && phone) {
			phone_layout ??= phone.make_phone_layout({ page: $V[0], toolbar, side, text_bar: text_bar.element, status_bar, news_button, settings });
		}
		phone_layout?.show(on);
	};
	// (A phone that unfolds, or the size of a window in the developer tools.)
	const follow_phone_query = async () => {
		if (document.activeElement?.matches("input:not([type=radio], [type=checkbox], [type=range]), [contenteditable]")) {
			// WHY not now: the screen keyboard of a tablet makes the window as low as a phone's.
			document.activeElement.addEventListener("blur", () => { setTimeout(follow_phone_query, 500); }, { once: true });
			return;
		}
		if (phone_query.matches) {
			phone ??= await load_phone();
		}
		show_phone_layout();
		center_canvas();
	};
	phone_query.addEventListener("change", follow_phone_query);
	// #endregion

	const update = () => {
		if (!is_active) {
			return;
		}
		update_toolbar();
		update_sliders();
		phone_layout?.update();
		if (get_layers() && !layers_panel) {
			load_layers();
		}
		document.documentElement.dataset.justCursor = TOOL_CURSORS[selected_tool.id] ?? "precise";
		update_history_buttons();
		update_status();
	};
	$G.on("selected-tools-changed option-changed history-update", update);
	$G.on("magnification-changed", update_status);
	$G.on("resize", guides.update);
	$(window).on("theme-load", guides.update);

	$G.on("view-reset", () => {
		if (is_active) {
			reset_zoom();
		}
	});
	let activated_before = false;

	// #region Canvas handles (D-037 f)
	/**
	 * All 8 handles resize, as in Windows 11 Paint. The edge opposite the
	 * dragged handle stays where it is on screen; a picture that fits the
	 * view is centered, as after any size change.
	 * @param {{ x: number, y: number, width: number, height: number }} rect
	 */
	const resize_canvas = (rect) => {
		const before = main_canvas.getBoundingClientRect();
		resize_canvas_from_sides(rect);
		if (layout_canvas()) {
			update_canvas_rect();
		}
		const after = main_canvas.getBoundingClientRect();
		// (The browser clamps the scroll; a picture that fits has none.)
		if (rect.x !== 0) {
			canvas_area.scrollLeft += after.right - before.right;
		}
		if (rect.y !== 0) {
			canvas_area.scrollTop += after.bottom - before.bottom;
		}
		update_canvas_rect();
		$G.triggerHandler("resize");
	};
	/** @param {{ width: number, height: number } | null} rect */
	const show_canvas_resize = (rect) => {
		$status_size.text(rect ? `${rect.width}x${rect.height}` : "");
	};
	// #endregion

	return {
		handle_key,
		zoom_by_wheel,
		zoom_limits: { min: ZOOM_MIN, max: ZOOM_MAX },
		resize_canvas,
		show_canvas_resize,
		set_active(active) {
			is_active = active;
			for (const part of parts) {
				part.classList.toggle("ui-family-hidden", !active);
			}
			if (active) {
				position_field.append($status_position[0]);
				size_field.append($status_size[0]);
				menu_bar.setKeyboardScope(window);
				canvas_observer.observe(canvas_area);
				canvas_observer.observe(main_canvas);
				set_canvas_layout_hook({ place: place_canvas, follow: follow_canvas });
				set_dialog_hooks({
					image_properties: () => { use_part(load_dialogs, ({ show_image_properties }) => { show_image_properties(); }); }, // (rarely used, as the next two: D-048)
					resize_and_skew: () => { use_part(load_dialogs, ({ show_resize_and_skew }) => { show_resize_and_skew(); }); },
					history: async (place) => (await import("./just-history.js")).show_history(place),
					news_side: async (news) => (await import("./just-news.js")).make_news_side(news),
				});
				set_magnifier_zoom((out) => { magnifier_step(out, last_press); });
				set_soft_brush(soft_brush);
				set_shape_keeper(keep_shape_open);
				set_selection_hooks({ created: make_turnable, replaced: forget_original, resized: resize_selection });
				if (selection) {
					make_turnable(/** @type {import("../OnCanvasSelection.js").OnCanvasSelection} */(selection));
				}
				set_message_sounds({ error: "audio/ocean/dialog-warning-auth.opus", other: "audio/ocean/dialog-question.opus" });
				window.$Window.leave = leave;
				set_animations_active(true);
				layers_panel?.set_active(true);
				show_phone_layout();
				set_toolbar_active(true); // (first: an open text box asks which color is selected)
				text_bar.set_active(true);
				set_canvas_view_active(true);
				// The first time (at start) as for an opened picture; later
				// (back from Win98) the zoom stays, within Just's range.
				if (activated_before) {
					set_magnification(clamp_zoom(magnification));
				} else {
					reset_zoom();
					if (stroke_size === default_stroke_size) {
						stroke_size = SHAPE_SIZE;
					}
				}
				if (own_sizes.brush && brush_size === default_brush_size) {
					brush_size = BRUSH_SIZE;
				}
				if (own_sizes.airbrush && airbrush_size === default_airbrush_size) {
					airbrush_size = AIRBRUSH_SIZE;
				}
				activated_before = true;
				tolerance.show();
				opacity.show();
				show_guides();
				update();
			} else {
				show_settings(false);
				end_size_drag();
				menu_bar.closeMenus();
				menu_bar.setKeyboardScope();
				canvas_observer.disconnect();
				stop_zoom_animation();
				set_canvas_layout_hook(null);
				set_dialog_hooks(null);
				set_magnifier_zoom(null);
				set_soft_brush(null);
				close_open_shape();
				set_shape_keeper(null);
				set_selection_hooks(null);
				if (selection) {
					make_not_turnable(/** @type {import("../OnCanvasSelection.js").OnCanvasSelection} */(selection));
				}
				set_message_sounds(null);
				window.$Window.leave = null;
				set_animations_active(false);
				text_bar.set_active(false);
				set_toolbar_active(false);
				layers_panel?.set_active(false);
				show_phone_layout();
				// Its starting sizes are not in the Win98 Tool Box (D-078 Am. 1): that one has its own back.
				own_sizes = { brush: brush_size === BRUSH_SIZE, airbrush: airbrush_size === AIRBRUSH_SIZE };
				if (own_sizes.brush) {
					brush_size = default_brush_size;
				}
				if (own_sizes.airbrush) {
					airbrush_size = default_airbrush_size;
				}
				set_canvas_view_active(false);
				tolerance.show(); // 0: the Win98 family fills as upstream
				opacity.show(); // 100 %
				delete document.documentElement.dataset.justCursor;
				show_guides();
				// The Win98 UI keeps the canvas at its own padding.
				canvas_area.style.padding = "";
				update_canvas_rect();
				$G.triggerHandler("resize");
			}
		},
	};
}

export { build_just_chrome };
