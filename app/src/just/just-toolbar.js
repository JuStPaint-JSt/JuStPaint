// @ts-check
/* global brush_shape:writable, brush_size:writable, return_to_tools:writable, stroke_size:writable, tool_transparent_mode:writable */
/* global localize, selected_colors, selected_tool, selection */
// The Just toolbar (D-036, docs/JUST-INVENTORY.md section 3): the groups of
// Windows 11 Paint, wired to the engine.
import { get_color_slots, select_color_slot, set_color_slots_selectable } from "../color-slots.js";
import { crop_to_selection, delete_selection, get_tool_by_id, image_stretch_and_skew, invert_selection, select_all, select_tool } from "../functions.js";
import { $G } from "../helpers.js";
import { app_window_query, window_shortcut } from "../menus.js";
import { TOOL_AIRBRUSH, TOOL_BRUSH, TOOL_CURVE, TOOL_ELLIPSE, TOOL_ERASER, TOOL_FILL, TOOL_FREE_FORM_SELECT, TOOL_LINE, TOOL_MAGNIFIER, TOOL_PENCIL, TOOL_PICK_COLOR, TOOL_POLYGON, TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, TOOL_SELECT, TOOL_TEXT, TEXTURED_BRUSHES } from "../tools.js";
import { FLIP_ITEMS, ROTATE_ITEMS, remove_background } from "./just-menus.js";
import { has_open_shape, stop_trying, try_on } from "./just-open-shape.js";
import { shape_textures } from "./just-ribbon.js";
import { load_shape_textures, path_shapes, prepare_fills } from "./just-shapes.js";
import { animations_on, attach_flyout, button, el, flyout_item, icon, make_flyout, set_icon, svg_el, toggle_flyout, use_part } from "./just-ui.js";

/**
 * Windows 11 Paint's 23 shapes in gallery order; the first six are the engine's.
 * @type {{ name: string, tool: Tool, d: string, view?: string }[]}
 */
const SHAPES = [
	{ name: "Line", tool: get_tool_by_id(TOOL_LINE), d: "M2 2l12 12" },
	{ name: "Curve", tool: get_tool_by_id(TOOL_CURVE), d: "M2 12C5 1 9 17 14 4" },
	{ name: "Oval", tool: get_tool_by_id(TOOL_ELLIPSE), d: "M2 8a6 5 0 1 0 12 0a6 5 0 1 0-12 0" },
	{ name: "Rectangle", tool: get_tool_by_id(TOOL_RECTANGLE), d: "M2 3h12v10H2z" },
	{ name: "Rounded rectangle", tool: get_tool_by_id(TOOL_ROUNDED_RECTANGLE), d: "M4.5 3h7a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 2 10.5v-5A2.5 2.5 0 0 1 4.5 3z" },
	{ name: "Polygon", tool: get_tool_by_id(TOOL_POLYGON), d: "M5.5 2H12l-1.5 6.5L14 10v4H2z" },
	// (11 px wide, from the middle of a pixel: sharp straight lines. Three are lower, as there.)
	...path_shapes.map(({ name, tool, path }) => ({
		name,
		tool,
		d: path,
		view: ["Rounded rectangular callout", "Oval callout", "Heart"].includes(name) ? "-22.7 -25 145.5 160" : "-22.7 -22.7 145.5 145.5",
	})),
];

/** @type {ToolID[]} */
const SHAPE_TOOLS = SHAPES.map(({ tool }) => tool.id);

/** The textures of outlines and fills (D-080): the brushes with one, in the lists' own order. */
const TEXTURES = ["Crayon", "Marker", "Oil brush", "Natural pencil", "Watercolor brush"];
/** The Size list of the shapes; other sizes come from the Size slider (D-037). */
const THICKNESSES = [1, 3, 5, 8];

/** A wavy stroke for the lists of brushes and textures. */
const STROKE = "M4 9C13 2 21 4 29 7s16 4 23-3";
/**
 * The look of each is a sketch: lines over each other, [thickness, opacity,
 * shift down, distance of dots (0: a line)], or a filled outline of its own.
 * `size`: at the start, as there.
 * @type {{ name: string, tool: ToolID, shape?: BrushShape, size?: number, d?: string, lines?: number[][] }[]}
 */
const BRUSHES = [
	{ name: "Brush", tool: TOOL_BRUSH, shape: "circle", lines: [[3.8, 1, 0, 0]] },
	{ name: "Calligraphy brush", tool: TOOL_BRUSH, shape: "reverse_diagonal", size: 5, d: "M3 9.5C13 2.5 21 3 30 6s16 2 23-4C46 11 37 10.5 29 8.5S13 5 3 9.5z" },
	{ name: "Calligraphy pen", tool: TOOL_BRUSH, shape: "diagonal", size: 5, d: "M2.5 7.5C13 0 21 2.5 30 5.5s15 3 21-4l2 2.5C45 11.5 37 10.5 29 8.5S14 5 5 11z" },
	{ name: "Airbrush", tool: TOOL_AIRBRUSH, lines: [[0.7, 0.8, -2, 1.7], [0.8, 0.9, -1, 1.3], [0.8, 0.9, 0, 1.1], [0.8, 0.9, 1, 1.4], [0.7, 0.8, 2, 1.9]] },
	{ name: "Oil brush", tool: TOOL_BRUSH, shape: "oil", size: 30, lines: [[4.6, 0.7, 0, 0], [0.7, 0.8, -1.2, 0], [0.9, 0.8, 1, 0]] },
	{ name: "Crayon", tool: TOOL_BRUSH, shape: "crayon", size: 30, lines: [[2.6, 0.9, 0, 0], [1.1, 1, -1.7, 1.6], [1.3, 1, 1.6, 1.9]] },
	{ name: "Marker", tool: TOOL_BRUSH, shape: "marker", size: 30, lines: [[5.4, 0.9, 0, 0]] },
	{ name: "Natural pencil", tool: TOOL_BRUSH, shape: "natural_pencil", size: 4, lines: [[2.4, 0.5, 0, 0], [0.6, 0.6, -0.7, 0.9], [0.6, 0.6, 0.6, 1.1]] },
	{ name: "Watercolor brush", tool: TOOL_BRUSH, shape: "watercolor", size: 30, lines: [[5, 0.4, 0, 0], [2.4, 0.4, 0.6, 0]] },
];
/** @param {string} name a brush, or the texture of an outline or fill */
function stroke_preview(name) {
	const { d, lines = [] } = BRUSHES.find((brush) => brush.name === name);
	return svg_el("svg", { "class": "just-stroke-preview", viewBox: "0 0 56 14", "aria-hidden": "true" }, d ? [svg_el("path", { d, fill: "currentColor" })] : lines.map(([thickness, opacity, shift, dots]) => svg_el("path", {
		d: STROKE,
		fill: "none",
		stroke: "currentColor",
		"stroke-width": String(thickness),
		"stroke-dasharray": dots ? `0 ${dots}` : "none",
		"stroke-linecap": dots || name === "Brush" ? "round" : "butt",
		opacity: String(opacity),
		transform: `translate(0 ${shift})`,
	})));
}

/** Windows 11 Paint's two fixed color rows (measured from the reference screenshots). */
const COLORS = [
	"#000000", "#7f7f7f", "#880015", "#ed1c24", "#ff7f27", "#fff200", "#22b14c", "#00a2e8", "#3f48cc", "#a349a4",
	"#ffffff", "#c3c3c3", "#b97a57", "#ffaec9", "#ffc90e", "#efe4b0", "#b5e61d", "#99d9ea", "#7092be", "#c8bfe7",
];
const COLOR_NAMES = [
	"Black", "Gray", "Dark red", "Red", "Orange", "Yellow", "Green", "Blue", "Indigo", "Purple",
	"White", "Light gray", "Brown", "Pink", "Gold", "Light yellow", "Lime", "Light turquoise", "Blue-gray", "Lavender",
];

// #region Custom colors
// (Windows 11 Paint forgets them when closed; the Just UI keeps them, D-044. The window that makes them is
// just-edit-colors.js.)
const STORAGE_KEY = "jspaint just custom colors";
/** How many the toolbar's third row and the window hold. */
const PLACES = { toolbar: 10, window: 24 };
/**
 * `next`: the place the next color goes to; a full list starts over.
 * @typedef {Record<keyof typeof PLACES, { colors: string[], next: number }>} CustomColors
 */
/** @type {CustomColors} */
let custom_colors = { toolbar: { colors: [], next: 0 }, window: { colors: [], next: 0 } };

/** The last colors could not be stored: they live in this session only. */
let unsaved = false;

/** Reads the stored colors (another window may have added some). */
function load_custom_colors() {
	if (unsaved) {
		return;
	}
	try {
		const stored = JSON.parse(localStorage[STORAGE_KEY] ?? "null");
		for (const list of /** @type {(keyof typeof PLACES)[]} */ (Object.keys(PLACES))) {
			const { colors, next } = stored[list];
			custom_colors[list] = {
				colors: colors.filter((color) => /^#[0-9a-f]{6}$/.test(color)).slice(0, PLACES[list]),
				next: Number.isInteger(next) ? next % PLACES[list] : 0,
			};
		}
	} catch (_error) { /* none stored, or no storage: keep those of this session */ }
}
load_custom_colors();

/**
 * @param {keyof typeof PLACES} list
 * @param {string} color "#rrggbb"
 */
function add_custom_color(list, color) {
	load_custom_colors();
	const { colors, next } = custom_colors[list];
	if (colors.includes(color)) {
		return;
	}
	colors[Math.min(next, colors.length)] = color;
	custom_colors[list].next = (next + 1) % PLACES[list];
	try {
		localStorage[STORAGE_KEY] = JSON.stringify(custom_colors);
		unsaved = false;
	} catch (_error) {
		unsaved = true;
	}
}

/**
 * @param {keyof typeof PLACES} list
 * @returns {(string | undefined)[]} a color per place, undefined for a free one
 */
const get_custom_colors = (list) => Array.from({ length: PLACES[list] }, (_, i) => custom_colors[list].colors[i]);
// #endregion

/**
 * @param {string} name group label under the controls, in English
 * @param {string} icon_id icon of the button the group collapses into
 * @param {HTMLElement[]} controls
 */
function make_group(name, icon_id, controls) {
	const body = el("div", "just-group-body", controls);
	const collapsed = button({ icon: icon_id, tooltip: name, class_name: "just-group-collapsed just-big" });
	collapsed.append(icon("chevron-down"));
	const group = el("div", `just-group just-group-${name.toLowerCase()}`, [body, collapsed, el("div", "just-group-label", [localize(name)])]);
	group.setAttribute("role", "group");
	group.setAttribute("aria-label", localize(name));
	// WHY move the body: a group collapsed for a narrow window (just.css media
	// queries, docs/JUST-INVENTORY.md section 9) opens as a flyout with the same
	// controls; they go back when it closes.
	const flyout = make_flyout("just-group-flyout");
	collapsed.addEventListener("click", (event) => {
		if (!flyout.contains(body)) {
			flyout.append(body);
		}
		toggle_flyout(collapsed, flyout, () => {
			group.prepend(body);
		}, event.detail === 0);
	});
	return group;
}

/**
 * Lets the groups glide to their new places when one of them folds or unfolds
 * in a narrower or wider window (D-056); the shapes fade in, all as one, when
 * they get another number of columns (D-058: each gliding to its new cell, they
 * flew through each other, and 23 animations were most of the cost).
 * WHY by hand: a place in a row or grid has no transition of its own. Each group
 * is put where it was, with a transform, and let go.
 * @param {HTMLElement} toolbar
 * @param {HTMLElement} shapes their grid
 */
function glide_on_resize(toolbar, shapes) {
	const groups = /** @type {HTMLElement[]} */ ([...toolbar.children]);
	/** Where each group was last. @type {number[] | null} */
	let places = null;
	/** Width of the shapes' grid: tells the number of columns; 0 while folded away. */
	let width = 0;
	/** @type {(Animation | undefined)[]} */
	const glides = [];
	/** @type {Animation | undefined} */
	let fade;
	// (Called after the layout and before the painting: nothing is laid out
	// twice, and no frame shows the jump.)
	new ResizeObserver(() => {
		if (!toolbar.offsetWidth) {
			places = null; // hidden, or the Win98 UI
			return;
		}
		const before = places;
		const width_before = width;
		// WHY all is read before anything moves: each animation started makes
		// the browser work out the styles again for the next question.
		places = groups.map((group) => group.offsetLeft);
		// (A group that folds is still there for a moment, out of the row: just.css.)
		const folded = !toolbar.contains(shapes) || getComputedStyle(shapes.closest(".just-group-body")).position === "absolute";
		width = folded ? 0 : shapes.offsetWidth;
		if (!before || !animations_on()) {
			return;
		}
		const shifts = groups.map((group, i) => {
			const shift = before[i] - places[i];
			// Still on its way: from where it shows.
			return shift && glides[i]?.playState === "running" ? shift + new DOMMatrixReadOnly(getComputedStyle(group).transform).m41 : shift;
		});
		groups.forEach((group, i) => {
			if (before[i] !== places[i]) {
				glides[i]?.cancel();
				glides[i] = group.animate({ transform: [`translate(${shifts[i]}px)`, "none"] }, { duration: 250, easing: "cubic-bezier(0, 0, 0, 1)" });
			}
		});
		if (width && width_before && width !== width_before) {
			fade?.cancel();
			fade = shapes.animate({ opacity: [0, 1] }, { duration: 167 });
		}
	}).observe(toolbar);
}

/**
 * A big button with a chevron under it: the top selects, the chevron opens a list.
 * @param {object} options
 * @param {string} options.icon
 * @param {string} options.tooltip
 * @param {string} [options.shortcut]
 * @param {HTMLElement} options.flyout
 * @param {() => void} options.action
 */
function split_button({ icon: icon_id, tooltip, shortcut, flyout, action }) {
	const main = button({ icon: icon_id, tooltip, shortcut, class_name: "just-split-main", action });
	const more = button({ icon: "chevron-down", tooltip: localize("%1 options", localize(tooltip)), class_name: "just-split-more" });
	attach_flyout(more, flyout);
	const split = el("div", "just-split", [main, more]);
	return { split, main };
}

/**
 * A button with a small chevron, which opens a list.
 * @param {string} icon_id
 * @param {string} tooltip
 * @param {HTMLElement} flyout
 * @param {string} [class_name]
 */
function dropdown(icon_id, tooltip, flyout, class_name = "") {
	const b = button({ icon: icon_id, tooltip, class_name: `just-dropdown ${class_name}` });
	b.append(icon("chevron-down"));
	attach_flyout(b, flyout);
	return b;
}

/** The one Select's button picks: Rectangle or Free-form. @type {ToolID} */
let select_tool_id = TOOL_SELECT;
/** The key S (D-097): Select as it was used last; again: the other of the two. */
function pick_select_tool() {
	const other = select_tool_id === TOOL_SELECT ? TOOL_FREE_FORM_SELECT : TOOL_SELECT;
	select_tool(get_tool_by_id(selected_tool.id === select_tool_id ? other : select_tool_id));
}

/**
 * Builds the toolbar.
 * @param {(color: string | CanvasPattern) => void} set_text_color of the text selected in an open text box
 * @param {() => void} toggle_layers the panel
 * @returns {{ toolbar: HTMLElement, update: () => void, set_active: (active: boolean) => void }}
 */
function build_toolbar(set_text_color, toggle_layers) {
	/** Updates run on engine events; each control adds its own. */
	const updates = [];
	/** @param {() => void} fn */
	const on_update = (fn) => { updates.push(fn); };

	/**
	 * A click picks the tool; the button is pressed in while the tool is in use.
	 * @param {HTMLButtonElement} b
	 * @param {Tool} tool
	 */
	const picks_tool = (b, tool) => {
		b.addEventListener("click", () => { select_tool(tool); });
		on_update(() => { b.setAttribute("aria-pressed", String(selected_tool === tool)); });
		return b;
	};
	/**
	 * @param {ToolID} tool_id
	 * @param {string} icon_id
	 * @param {string} name
	 * @param {string} [key] its letter (just.js handles the key)
	 */
	const tool_button = (tool_id, icon_id, name, key) => picks_tool(button({ icon: icon_id, tooltip: name, shortcut: key }), get_tool_by_id(tool_id));
	/**
	 * A row of a list that shows what is chosen: its mark follows the engine.
	 * @param {Parameters<typeof flyout_item>[0]} options
	 * @param {() => boolean} is_chosen
	 * @param {string} [role]
	 */
	const choice_item = (options, is_chosen, role = "menuitemradio") => {
		const item = flyout_item(options);
		item.setAttribute("role", role);
		on_update(() => { item.setAttribute("aria-checked", String(is_chosen())); });
		return item;
	};
	/** What the pointer is over, of the controls below. @type {HTMLElement | null} */
	let over = null;
	const leave = () => {
		over = null;
		stop_trying();
	};
	/**
	 * While the pointer is over it, the open shape shows what a click would do (as in Windows 11 Paint, where the
	 * keyboard's focus does not).
	 * @template {HTMLElement} T
	 * @param {T} control
	 * @param {() => void} put_on the click does the same, then tells everybody
	 * @param {boolean} [has_texture]
	 */
	const tries_on = (control, put_on, has_texture = false) => {
		control.addEventListener("pointerenter", async ({ pointerType }) => {
			if (pointerType === "touch" || !has_open_shape()) { return; } // (a finger is over it only when it taps)
			over = control;
			if (has_texture) {
				await load_shape_textures();
				if (over !== control) { return; }
			}
			try_on(put_on);
		});
		control.addEventListener("pointerleave", leave);
		return control;
	};
	// (A list that goes away tells sooner than the pointer does.)
	document.addEventListener("just-flyout-close", leave);

	// #region Selection
	const selection_flyout = make_flyout();
	const selection_split = split_button({
		icon: "select",
		tooltip: "Selection",
		shortcut: "S",
		flyout: selection_flyout,
		action: () => { select_tool(get_tool_by_id(select_tool_id)); },
	});
	const delete_item = flyout_item({ label: "Delete", icon: "delete", shortcut: "Delete", action: () => { delete_selection(); } });
	const invert_item = flyout_item({ label: "Invert selection", icon: "invert-selection", action: () => { invert_selection(); } });
	// (Before the rows below: their marks read select_tool_id.)
	on_update(() => {
		const { id } = selected_tool;
		const is_select = id === TOOL_SELECT || id === TOOL_FREE_FORM_SELECT;
		if (is_select && id !== select_tool_id) {
			select_tool_id = id;
			// WHY only then: the browser builds an icon anew every time it is set.
			set_icon(selection_split.main, id === TOOL_SELECT ? "select" : "free-form");
		}
		selection_split.main.setAttribute("aria-pressed", String(is_select));
		selection_split.split.classList.toggle("just-selected", is_select);
		delete_item.disabled = !selection;
		invert_item.disabled = !selection;
	});
	selection_flyout.append(
		choice_item({ label: "Rectangle", icon: "select", action: () => { select_tool(get_tool_by_id(TOOL_SELECT)); } }, () => select_tool_id === TOOL_SELECT),
		choice_item({ label: "Free-form", icon: "free-form", action: () => { select_tool(get_tool_by_id(TOOL_FREE_FORM_SELECT)); } }, () => select_tool_id === TOOL_FREE_FORM_SELECT),
		el("hr"),
		flyout_item({ label: "Select all", icon: "select-all", shortcut: "Ctrl+A", action: () => { select_all(); } }),
		invert_item,
		choice_item({
			label: "Transparent selection",
			action: () => {
				tool_transparent_mode = !tool_transparent_mode;
				$G.trigger("option-changed");
			},
		}, () => tool_transparent_mode, "menuitemcheckbox"),
		delete_item,
	);
	const selection_group = make_group("Selection", "select", [selection_split.split]);
	// #endregion

	// #region Image
	const crop = button({ icon: "crop", tooltip: "Crop", action: () => { crop_to_selection(); } });
	on_update(() => { crop.disabled = !selection; });
	const cut_out = button({ icon: "remove-background", tooltip: "Remove background", action: remove_background });
	const rotate_flyout = make_flyout();
	rotate_flyout.append(...ROTATE_ITEMS.map((item) => flyout_item(item)));
	const rotate_button = dropdown("rotate", "Rotate", rotate_flyout);
	const flip_flyout = make_flyout();
	flip_flyout.append(...FLIP_ITEMS.map((item) => flyout_item(item)));
	const flip_button = dropdown("flip", "Flip", flip_flyout);
	const resize = button({ icon: "resize", tooltip: "Resize and skew", class_name: "just-big", action: () => { image_stretch_and_skew(); } });
	const show_resize_key = () => {
		// (In a browser tab Ctrl+W closes the tab: D-032.)
		const { shortcutLabel, ariaKeyShortcuts } = window_shortcut("Ctrl+W", "Ctrl+Alt+W");
		resize.dataset.tooltip = `${localize("Resize and skew")} (${shortcutLabel})`;
		resize.setAttribute("aria-keyshortcuts", ariaKeyShortcuts);
	};
	show_resize_key();
	app_window_query.addEventListener("change", show_resize_key);
	const image_group = make_group("Image", "resize", [
		// Column by column.
		el("div", "just-grid just-image-grid", [crop, cut_out, rotate_button, flip_button]),
		resize,
	]);
	// #endregion

	// #region Tools
	const tools_group = make_group("Tools", "tools", [
		el("div", "just-grid just-tools-grid", [
			tool_button(TOOL_PENCIL, "pencil", "Pencil", "P"),
			tool_button(TOOL_FILL, "fill", "Fill", "B"),
			tool_button(TOOL_TEXT, "text", "Text", "T"),
			tool_button(TOOL_ERASER, "eraser", "Eraser", "E"),
			tool_button(TOOL_PICK_COLOR, "pick-color", "Color picker", "I"),
			tool_button(TOOL_MAGNIFIER, "magnifier", "Magnifier", "Z"),
		]),
	]);
	// #endregion

	// #region Brushes
	let last_brush = BRUSHES[0];
	/** Each brush has a size of its own, as in Windows 11 Paint (D-078). @type {Partial<Record<BrushShape, number>>} */
	const brush_sizes = {};
	const brushes_flyout = make_flyout();
	for (const brush of BRUSHES) {
		brushes_flyout.append(choice_item({ label: brush.name, preview: stroke_preview(brush.name), action: () => { choose_brush(brush); } }, () => is_brush(brush)));
	}
	/** @param {typeof BRUSHES[number]} brush */
	function is_brush(brush) {
		return selected_tool.id === brush.tool && (!brush.shape || brush.shape === brush_shape);
	}
	/**
	 * @param {BrushShape} shape
	 * @param {number} [size] the first time
	 */
	function choose_brush_shape(shape, size) {
		if (shape !== brush_shape) {
			brush_sizes[brush_shape] = brush_size;
			brush_shape = shape;
			brush_size = brush_sizes[shape] ?? size ?? brush_size;
		}
	}
	/** @param {typeof BRUSHES[number]} brush */
	function choose_brush(brush) {
		last_brush = brush;
		if (brush.shape) {
			choose_brush_shape(brush.shape, brush.size);
		}
		select_tool(get_tool_by_id(brush.tool));
		$G.trigger("option-changed");
	}
	const brushes_split = split_button({
		icon: "brush",
		tooltip: "Brushes",
		flyout: brushes_flyout,
		action: () => { choose_brush(last_brush); },
	});
	on_update(() => {
		const current = BRUSHES.find(is_brush);
		if (current) {
			last_brush = current;
		}
		brushes_split.split.classList.toggle("just-selected", !!current);
		brushes_split.main.setAttribute("aria-pressed", String(!!current));
		brushes_split.main.dataset.tooltip = localize(last_brush.name);
	});
	const brushes_group = make_group("Brushes", "brush", [brushes_split.split]);
	// #endregion

	// #region Shapes
	const shapes_grid = el("div", "just-shapes-grid");
	const gallery = el("div", "just-shapes-gallery", [shapes_grid]);
	shapes_grid.setAttribute("role", "listbox");
	shapes_grid.setAttribute("aria-label", localize("Shapes"));
	for (const { name, tool, d, view = "0 0 16 16" } of SHAPES) {
		const b = button({ tooltip: name, class_name: "just-shape" });
		b.append(svg_el("svg", { viewBox: view, preserveAspectRatio: "none", "aria-hidden": "true" }, [svg_el("path", { d, fill: "none", stroke: "currentColor", "stroke-width": "1.1", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" })]));
		shapes_grid.append(picks_tool(b, tool));
	}

	/** The outline and fill ($options of the shape tools), shared by all of them as in Windows 11 Paint. */
	const shape_options = () => /** @type {{ stroke: boolean, fill: boolean }} */(/** @type {unknown} */(get_tool_by_id(TOOL_RECTANGLE).$options));
	/** @param {{ stroke?: boolean, fill?: boolean }} style */
	const give_all_shapes = (style) => {
		for (const { tool } of SHAPES) {
			Object.assign(tool.$options, style); // (also a line and a curve: they have an outline, no fill)
		}
	};
	/** @param {"stroke" | "fill"} part @param {boolean} on @param {string} texture */
	const put_on_style = (part, on, texture) => {
		shape_textures[part] = texture;
		give_all_shapes({ [part]: on });
	};
	/** The last choice of each, for one that waits for its texture. */
	const chosen = { stroke: {}, fill: {} };
	/**
	 * @param {"stroke" | "fill"} part
	 * @param {boolean} on
	 * @param {string} [texture]
	 */
	const set_shape_style = async (part, on, texture = "") => {
		const choice = chosen[part] = {};
		if (texture) {
			await load_shape_textures();
			if (chosen[part] !== choice) { return; } // (another one was picked meanwhile)
		}
		put_on_style(part, on, texture);
		$G.trigger("option-changed");
	};
	/**
	 * @param {"stroke" | "fill"} part
	 * @param {string} none_label
	 * @param {string} solid_label
	 */
	const style_flyout = (part, none_label, solid_label) => {
		const flyout = make_flyout();
		const solid_preview = el("span", "just-thickness-line");
		solid_preview.style.height = part === "stroke" ? "4px" : "14px";
		/** @param {string} label @param {Element} preview @param {boolean} on @param {string} [texture] */
		const style_item = (label, preview, on, texture = "") => tries_on(
			choice_item({ label, preview, action: () => { set_shape_style(part, on, texture); } }, () => shape_options()[part] === on && (!on || shape_textures[part] === texture)),
			() => { put_on_style(part, on, texture); },
			Boolean(texture),
		);
		flyout.append(
			style_item(none_label, el("span", "just-none-preview"), false),
			style_item(solid_label, solid_preview, true),
			...TEXTURES.map((label) => style_item(label, stroke_preview(label), true, BRUSHES.find(({ name }) => name === label).shape)),
		);
		return flyout;
	};
	const outline_button = dropdown("outline", "Outline", style_flyout("stroke", "No outline", "Solid outline"));
	const fill_button = dropdown("shape-fill", "Fill", style_flyout("fill", "No fill", "Solid fill"));
	fill_button.addEventListener("click", (event) => {
		if (/** @type {PointerEvent} */ (event).pointerType === "mouse" && has_open_shape()) {
			prepare_fills();
		}
	});

	const thickness_flyout = make_flyout("just-thickness-flyout");
	for (const size of THICKNESSES) {
		const line = el("span", "just-thickness-line");
		line.style.height = `${size}px`;
		const put_on = () => { stroke_size = size; };
		thickness_flyout.append(tries_on(choice_item({
			label: `${size}px`,
			preview: line,
			action: () => {
				put_on();
				$G.trigger("option-changed");
			},
		}, () => stroke_size === size), put_on));
	}
	const thickness_button = dropdown("thickness", "Size", thickness_flyout, "just-big");

	on_update(() => {
		// As in Windows 11 Paint, the shape options wait for a shape.
		const is_shape = SHAPE_TOOLS.includes(selected_tool.id);
		outline_button.disabled = !is_shape;
		fill_button.disabled = !is_shape || selected_tool.stroke_only;
		thickness_button.disabled = !is_shape;
	});
	const shapes_group = make_group("Shapes", "shapes", [
		gallery,
		el("div", "just-shape-styles", [outline_button, fill_button]),
		thickness_button,
	]);
	// #endregion

	// #region Colors
	/** @param {"foreground" | "background"} slot */
	const color_slot = (slot) => {
		const b = button({
			tooltip: slot === "foreground" ? "Color 1" : "Color 2",
			class_name: "just-color-slot",
			action: () => {
				select_color_slot(slot);
				choose_color(selected_colors[slot]); // (for an open text box)
			},
		});
		b.append(el("span", "just-swatch"));
		on_update(() => {
			b.setAttribute("aria-pressed", String(get_color_slots().main === slot));
			const color = selected_colors[slot];
			/** @type {HTMLElement} */(b.firstElementChild).style.background = typeof color === "string" ? color : "";
		});
		return b;
	};
	/** @param {string | CanvasPattern} color @param {boolean} [right_button] */
	const put_on_color = (color, right_button) => { selected_colors[get_color_slots(right_button).main] = color; };
	/** @param {string | CanvasPattern} color @param {boolean} [right_button] */
	const choose_color = (color, right_button = false) => {
		if (!right_button) {
			set_text_color(color);
		}
		put_on_color(color, right_button);
		$G.trigger("option-changed");
	};
	/**
	 * @param {string} color
	 * @param {string} tooltip
	 */
	const color_button = (color, tooltip) => {
		const swatch = el("span", "just-swatch");
		swatch.style.background = color;
		const b = button({ tooltip, class_name: "just-color", action: () => { choose_color(color); } });
		// The right button: the other color, as the Color picker's (D-059 Am. 2).
		b.addEventListener("contextmenu", (event) => {
			if (event.defaultPrevented) {
				return; // Shift+F10 with the focus here: the canvas menu (just.js)
			}
			event.preventDefault();
			choose_color(color, true);
		});
		b.append(swatch);
		return tries_on(b, () => { put_on_color(color); });
	};
	const swatches = el("div", "just-swatches");
	// The third row: the colors chosen in Edit colors (D-044).
	const show_colors = () => {
		swatches.replaceChildren(
			...COLORS.map((color, index) => color_button(color, COLOR_NAMES[index])),
			...get_custom_colors("toolbar").map((color) => (color ? color_button(color, color.toUpperCase()) : el("span", "just-color-custom"))),
		);
	};
	show_colors();
	const edit_colors = button({
		tooltip: "Edit colors",
		class_name: "just-edit-colors just-big",
		action: () => {
			use_part(() => import("./just-edit-colors.js"), ({ show_edit_colors }) => {
				show_edit_colors(selected_colors[get_color_slots().main], (color) => {
					if (!COLORS.includes(color)) {
						add_custom_color("toolbar", color);
						show_colors();
					}
					choose_color(color);
				});
			});
		},
	});
	edit_colors.append(el("span", "just-rainbow"), el("span", "just-rainbow-add", [icon("add")]));
	const colors_group = make_group("Colors", "colors", [
		el("div", "just-color-slots", [color_slot("foreground"), color_slot("background")]),
		swatches,
		edit_colors,
	]);
	// #endregion

	// #region Layers (D-095)
	const layers = button({ icon: "layers", tooltip: "Layers", class_name: "just-big just-layers-button", action: toggle_layers });
	layers.setAttribute("aria-pressed", "false");
	const layers_group = make_group("Layers", "layers", [layers]);
	// #endregion

	const toolbar = el("div", "just-toolbar", [
		selection_group,
		image_group,
		tools_group,
		brushes_group,
		shapes_group,
		colors_group,
		layers_group,
	]);
	toolbar.setAttribute("role", "toolbar");
	toolbar.setAttribute("aria-label", localize("Tools"));
	glide_on_resize(toolbar, shapes_grid);

	const update = () => {
		for (const fn of updates) {
			fn();
		}
	};
	update();
	/** @param {boolean} active the Just UI comes or goes */
	const set_active = (active) => {
		set_color_slots_selectable(active);
		const { stroke, fill } = shape_options();
		if (active) {
			// (The Win98 UI has a style for each, here one is shown for all. Not signaled: an open
			// text box would take the color for a new one.)
			give_all_shapes({ stroke, fill });
			return;
		}
		if (!stroke && !fill) {
			set_shape_style("stroke", true); // the Win98 UI has no empty shapes
		}
		for (const { tool } of SHAPES) {
			if (tool.stroke_only) {
				tool.$options.stroke = true; // nor lines without an outline
			}
		}
		if (TEXTURED_BRUSHES.includes(brush_shape)) {
			choose_brush_shape("circle"); // nor these brushes
		}
		// Nor the shapes of just-shapes.js: a Rectangle is the nearest, also as the tool that
		// comes back after a click with the Magnifier.
		const in_tool_box = (/** @type {Tool} */ tool) => get_tool_by_id(tool.id) ?? get_tool_by_id(TOOL_RECTANGLE);
		if (selected_tool !== in_tool_box(selected_tool)) {
			select_tool(in_tool_box(selected_tool));
		}
		return_to_tools = return_to_tools.map(in_tool_box);
	};
	return { toolbar, update, set_active };
}

export { SHAPE_TOOLS, THICKNESSES, add_custom_color, build_toolbar, get_custom_colors, pick_select_tool };
