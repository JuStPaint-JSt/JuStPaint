// @ts-check
/* global brush_shape:writable, stroke_size:writable, tool_transparent_mode:writable */
/* global selected_colors, selected_tool, selection */
// The Just toolbar (D-036, docs/JUST-INVENTORY.md section 3): the groups of
// Windows 11 Paint, wired to the engine. Features the engine lacks are
// dummies ("Coming soon!").
import { crop_to_selection, delete_selection, get_tool_by_id, image_flip_and_rotate, image_stretch_and_skew, invert_selection, select_all, select_tool } from "../functions.js";
import { $G, TAU } from "../helpers.js";
import { flip_horizontal, flip_vertical, rotate } from "../image-manipulation.js";
import { TOOL_AIRBRUSH, TOOL_BRUSH, TOOL_CURVE, TOOL_ELLIPSE, TOOL_ERASER, TOOL_FILL, TOOL_FREE_FORM_SELECT, TOOL_LINE, TOOL_MAGNIFIER, TOOL_PENCIL, TOOL_PICK_COLOR, TOOL_POLYGON, TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, TOOL_SELECT, TOOL_TEXT, set_picked_color_slot } from "../tools.js";
import { add_custom_color, get_custom_colors, show_edit_colors } from "./just-edit-colors.js";
import { animations_on, attach_flyout, button, el, flyout_item, icon, make_dummy, make_flyout, toggle_flyout } from "./just-ui.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * @param {string} d path data
 * @param {Record<string, string>} attributes
 */
function svg_path(d, attributes) {
	const path = document.createElementNS(SVG_NS, "path");
	path.setAttribute("d", d);
	for (const [name, value] of Object.entries(attributes)) {
		path.setAttribute(name, value);
	}
	return path;
}

/**
 * A small inline SVG drawn by us (shape glyphs, brush strokes).
 * @param {string} view_box
 * @param {SVGPathElement[]} paths
 * @returns {SVGSVGElement}
 */
function glyph(view_box, paths) {
	const svg = document.createElementNS(SVG_NS, "svg");
	svg.setAttribute("viewBox", view_box);
	svg.setAttribute("aria-hidden", "true");
	svg.append(...paths);
	return svg;
}

/**
 * Path of an n-point star centered in a 16 x 16 box.
 * @param {number} points
 * @param {number} inner ratio of the inner radius
 */
function star(points, inner) {
	const corners = [];
	for (let i = 0; i < points * 2; i++) {
		const r = (i % 2 ? 7 * inner : 7);
		const angle = Math.PI * i / points - Math.PI / 2;
		corners.push(`${(8 + r * Math.cos(angle)).toFixed(2)} ${(8.4 + r * Math.sin(angle)).toFixed(2)}`);
	}
	return `M${corners.join("L")}Z`;
}

/**
 * Windows 11 Paint's 23 shapes in gallery order; the first six exist in the engine.
 * @type {{ name: string, tool?: ToolID, d: string }[]}
 */
const SHAPES = [
	{ name: "Line", tool: TOOL_LINE, d: "M2 2l12 12" },
	{ name: "Curve", tool: TOOL_CURVE, d: "M2 12C5 1 9 17 14 4" },
	{ name: "Oval", tool: TOOL_ELLIPSE, d: "M2 8a6 5 0 1 0 12 0a6 5 0 1 0-12 0" },
	{ name: "Rectangle", tool: TOOL_RECTANGLE, d: "M2 3h12v10H2z" },
	{ name: "Rounded rectangle", tool: TOOL_ROUNDED_RECTANGLE, d: "M4.5 3h7a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 2 10.5v-5A2.5 2.5 0 0 1 4.5 3z" },
	{ name: "Polygon", tool: TOOL_POLYGON, d: "M5.5 2H12l-1.5 6.5L14 10v4H2z" },
	{ name: "Triangle", d: "M8 2l6 12H2z" },
	{ name: "Right triangle", d: "M2 2v12h12z" },
	{ name: "Diamond", d: "M8 1.5L14.5 8 8 14.5 1.5 8z" },
	{ name: "Pentagon", d: "M8 1.5l6.5 4.8-2.5 7.7H4l-2.5-7.7z" },
	{ name: "Hexagon", d: "M4.5 2h7L15 8l-3.5 6h-7L1 8z" },
	{ name: "Right arrow", d: "M1.5 5.5h7v-3L14.5 8l-6 5.5v-3h-7z" },
	{ name: "Left arrow", d: "M14.5 5.5h-7v-3L1.5 8l6 5.5v-3h7z" },
	{ name: "Up arrow", d: "M5.5 14.5v-7h-3L8 1.5l5.5 6h-3v7z" },
	{ name: "Down arrow", d: "M5.5 1.5v7h-3L8 14.5l5.5-6h-3v-7z" },
	{ name: "Four-point star", d: star(4, 0.38) },
	{ name: "Five-point star", d: star(5, 0.45) },
	{ name: "Six-point star", d: star(6, 0.55) },
	{ name: "Rounded rectangular callout", d: "M3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7l-3 3v-3h-.5A1.5 1.5 0 0 1 2 9.5v-6A1.5 1.5 0 0 1 3.5 2z" },
	{ name: "Oval callout", d: "M8 2c3.6 0 6.5 2.1 6.5 4.7S11.6 11.4 8 11.4l-1.3-.1L3 14l1.2-3.6C2.5 9.6 1.5 8.2 1.5 6.7 1.5 4.1 4.4 2 8 2z" },
	{ name: "Cloud callout", d: "M4.6 11a2.8 2.8 0 0 1-.5-5.6 4 4 0 0 1 7.5-.9A3.2 3.2 0 1 1 12 11zM3.5 14.2a1 1 0 1 1 0-.1" },
	{ name: "Heart", d: "M8 14C2.5 10.3 1 7.3 2.3 4.6 3.7 2.2 6.8 2.6 8 5c1.2-2.4 4.3-2.8 5.7-.4C15 7.3 13.5 10.3 8 14z" },
	{ name: "Lightning", d: "M9.5 1L3 9.2h4.6L5.8 15 13 6.4H8.3z" },
];

/**
 * The shape tools with an outline / fill choice ($ChooseShapeStyle in the engine).
 * @type {ToolID[]}
 */
const STYLED_SHAPE_TOOLS = [TOOL_RECTANGLE, TOOL_ROUNDED_RECTANGLE, TOOL_ELLIPSE, TOOL_POLYGON];
/** @type {ToolID[]} */
const SHAPE_TOOLS = [TOOL_LINE, TOOL_CURVE, ...STYLED_SHAPE_TOOLS];

/** Texture names of the outline and fill dropdowns: dummies until v2.1. */
const TEXTURES = ["Crayon", "Marker", "Oil brush", "Natural pencil", "Watercolor brush"];
/** The Size list of the shapes; other sizes come from the Size slider (D-037). */
const THICKNESSES = [1, 3, 5, 8];

/** A wavy stroke for the lists of brushes and textures. */
const STROKE = "M4 9C13 2 21 4 29 7s16 4 23-3";
/**
 * The look of each is a sketch: lines over each other, [thickness, opacity,
 * shift down, distance of dots (0: a line)], or a filled outline of its own.
 * @type {{ name: string, tool?: ToolID, shape?: BrushShape, d?: string, lines?: number[][] }[]}
 */
const BRUSHES = [
	{ name: "Brush", tool: TOOL_BRUSH, shape: "circle", lines: [[3.8, 1, 0, 0]] },
	{ name: "Calligraphy brush", tool: TOOL_BRUSH, shape: "reverse_diagonal", d: "M3 9.5C13 2.5 21 3 30 6s16 2 23-4C46 11 37 10.5 29 8.5S13 5 3 9.5z" },
	{ name: "Calligraphy pen", tool: TOOL_BRUSH, shape: "diagonal", d: "M2.5 7.5C13 0 21 2.5 30 5.5s15 3 21-4l2 2.5C45 11.5 37 10.5 29 8.5S14 5 5 11z" },
	{ name: "Airbrush", tool: TOOL_AIRBRUSH, lines: [[0.7, 0.8, -2, 1.7], [0.8, 0.9, -1, 1.3], [0.8, 0.9, 0, 1.1], [0.8, 0.9, 1, 1.4], [0.7, 0.8, 2, 1.9]] },
	{ name: "Oil brush", lines: [[4.6, 0.7, 0, 0], [0.7, 0.8, -1.2, 0], [0.9, 0.8, 1, 0]] },
	{ name: "Crayon", lines: [[2.6, 0.9, 0, 0], [1.1, 1, -1.7, 1.6], [1.3, 1, 1.6, 1.9]] },
	{ name: "Marker", lines: [[5.4, 0.9, 0, 0]] },
	{ name: "Natural pencil", lines: [[2.4, 0.5, 0, 0], [0.6, 0.6, -0.7, 0.9], [0.6, 0.6, 0.6, 1.1]] },
	{ name: "Watercolor brush", lines: [[5, 0.4, 0, 0], [2.4, 0.4, 0.6, 0]] },
];
/** @param {string} name a brush, or the texture of an outline or fill */
function stroke_preview(name) {
	const { d, lines = [] } = BRUSHES.find((brush) => brush.name === name);
	const preview = glyph("0 0 56 14", d ? [svg_path(d, { fill: "currentColor" })] : lines.map(([thickness, opacity, shift, dots]) => svg_path(STROKE, {
		fill: "none",
		stroke: "currentColor",
		"stroke-width": String(thickness),
		"stroke-dasharray": dots ? `0 ${dots}` : "none",
		"stroke-linecap": dots || name === "Brush" ? "round" : "butt",
		opacity: String(opacity),
		transform: `translate(0 ${shift})`,
	})));
	preview.classList.add("just-stroke-preview");
	return preview;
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

/**
 * @param {string} name group label under the controls
 * @param {string} icon_id icon of the button the group collapses into
 * @param {HTMLElement[]} controls
 * @returns {{ group: HTMLElement, body: HTMLElement }}
 */
function make_group(name, icon_id, controls) {
	const body = el("div", "just-group-body", controls);
	const collapsed = button({ icon: icon_id, tooltip: name, class_name: "just-group-collapsed just-big" });
	collapsed.append(icon("chevron-down"));
	const group = el("div", `just-group just-group-${name.toLowerCase()}`, [body, collapsed, el("div", "just-group-label", [name])]);
	group.setAttribute("role", "group");
	group.setAttribute("aria-label", name);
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
	return { group, body };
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
 * @param {HTMLElement} options.flyout
 * @param {() => void} options.action
 */
function split_button({ icon: icon_id, tooltip, flyout, action }) {
	const main = button({ icon: icon_id, tooltip, class_name: "just-split-main", action });
	const more = button({ icon: "chevron-down", tooltip: `${tooltip} options`, class_name: "just-split-more" });
	attach_flyout(more, flyout);
	const split = el("div", "just-split", [main, more]);
	return { split, main, more };
}

/** Which color is selected at the left of the palette: Color 1 or Color 2. @type {"foreground" | "background"} */
let active_slot = "foreground";
/** @returns {"foreground" | "background"} */
const other_slot = () => (active_slot === "foreground" ? "background" : "foreground");
/** Text has the selected color, Background fill the other (D-045 Am. 4; more in just-text-bar.js). */
const get_text_slots = () => ({ text: active_slot, background: other_slot() });

/**
 * Builds the toolbar.
 * @param {(color: string | CanvasPattern) => void} set_text_color of the text selected in an open text box
 * @returns {{ toolbar: HTMLElement, update: () => void, set_active: (active: boolean) => void }}
 */
function build_toolbar(set_text_color) {
	/** Updates run on engine events; each control adds its own. */
	const updates = [];
	/** @param {() => void} fn */
	const on_update = (fn) => { updates.push(fn); };

	/**
	 * @param {ToolID} tool_id
	 * @param {string} icon_id
	 * @param {string} name
	 * @param {string} [key] its letter (just.js handles the key)
	 */
	const tool_button = (tool_id, icon_id, name, key) => {
		const b = button({ icon: icon_id, tooltip: name, shortcut: key, action: () => { select_tool(get_tool_by_id(tool_id)); } });
		b.setAttribute("aria-pressed", "false");
		on_update(() => {
			b.setAttribute("aria-pressed", String(selected_tool.id === tool_id));
		});
		return b;
	};

	// #region Selection
	/** @type {ToolID} */
	let select_tool_id = TOOL_SELECT;
	const selection_flyout = make_flyout();
	const transparent_item = flyout_item({
		label: "Transparent selection",
		action: () => {
			tool_transparent_mode = !tool_transparent_mode;
			$G.trigger("option-changed");
		},
	});
	const delete_item = flyout_item({ label: "Delete", icon: "delete", shortcut: "Delete", action: () => { delete_selection(); } });
	const invert_item = flyout_item({ label: "Invert selection", icon: "invert-selection", action: () => { invert_selection(); } });
	const rectangle_item = flyout_item({ label: "Rectangle", icon: "select", action: () => { select_tool(get_tool_by_id(TOOL_SELECT)); } });
	const free_form_item = flyout_item({ label: "Free-form", icon: "free-form", action: () => { select_tool(get_tool_by_id(TOOL_FREE_FORM_SELECT)); } });
	for (const item of [rectangle_item, free_form_item]) {
		item.setAttribute("role", "menuitemradio");
	}
	selection_flyout.append(
		rectangle_item,
		free_form_item,
		el("hr"),
		flyout_item({ label: "Select all", icon: "select-all", shortcut: "Ctrl+A", action: () => { select_all(); } }),
		invert_item,
		transparent_item,
		delete_item,
	);
	const selection_split = split_button({
		icon: "select",
		tooltip: "Selection",
		flyout: selection_flyout,
		action: () => { select_tool(get_tool_by_id(select_tool_id)); },
	});
	selection_split.split.classList.add("just-big");
	on_update(() => {
		if (selected_tool.id === TOOL_SELECT || selected_tool.id === TOOL_FREE_FORM_SELECT) {
			select_tool_id = selected_tool.id;
		}
		const is_select = selected_tool.id === select_tool_id;
		selection_split.main.setAttribute("aria-pressed", String(is_select));
		selection_split.split.classList.toggle("just-selected", is_select);
		selection_split.main.querySelector("use")?.setAttribute("href", `images/just/icons.svg#${select_tool_id === TOOL_SELECT ? "select" : "free-form"}`);
		rectangle_item.setAttribute("aria-checked", String(select_tool_id === TOOL_SELECT));
		free_form_item.setAttribute("aria-checked", String(select_tool_id === TOOL_FREE_FORM_SELECT));
		transparent_item.setAttribute("aria-checked", String(tool_transparent_mode));
		transparent_item.setAttribute("role", "menuitemcheckbox");
		delete_item.disabled = !selection;
		invert_item.disabled = !selection;
	});
	const selection_group = make_group("Selection", "select", [selection_split.split]);
	// #endregion

	// #region Image
	const crop = button({ icon: "crop", tooltip: "Crop", action: () => { crop_to_selection(); } });
	on_update(() => { crop.disabled = !selection; });
	const rotate_flyout = make_flyout();
	rotate_flyout.append(
		flyout_item({ label: "Rotate right 90°", icon: "rotate", action: () => { rotate(TAU / 4); } }),
		flyout_item({ label: "Rotate left 90°", icon: "rotate-left", action: () => { rotate(-TAU / 4); } }),
		flyout_item({ label: "Rotate 180°", icon: "rotate-180", action: () => { rotate(TAU / 2); } }),
		flyout_item({ label: "Custom rotation", icon: "rotate-custom", action: () => { image_flip_and_rotate(); } }),
	);
	const rotate_button = button({ icon: "rotate", tooltip: "Rotate", class_name: "just-dropdown" });
	rotate_button.append(icon("chevron-down"));
	attach_flyout(rotate_button, rotate_flyout);
	const flip_flyout = make_flyout();
	flip_flyout.append(
		flyout_item({ label: "Flip vertical", icon: "flip", action: () => { flip_vertical(); } }),
		flyout_item({ label: "Flip horizontal", icon: "flip-horizontal", action: () => { flip_horizontal(); } }),
	);
	const flip_button = button({ icon: "flip", tooltip: "Flip", class_name: "just-dropdown" });
	flip_button.append(icon("chevron-down"));
	attach_flyout(flip_button, flip_flyout);
	const resize = button({ icon: "resize", tooltip: "Resize and skew", class_name: "just-big", action: () => { image_stretch_and_skew(); } });
	const image_group = make_group("Image", "resize", [
		// Column by column: Crop over the empty place of Remove background (omitted, D-036).
		el("div", "just-grid just-image-grid", [crop, el("span"), rotate_button, flip_button]),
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
			tool_button(TOOL_PICK_COLOR, "pick-color", "Color picker"),
			tool_button(TOOL_MAGNIFIER, "magnifier", "Magnifier"),
		]),
	]);
	// #endregion

	// #region Brushes
	let last_brush = BRUSHES[0];
	const brushes_flyout = make_flyout("just-brushes-flyout");
	for (const brush of BRUSHES) {
		const item = flyout_item({
			label: brush.name,
			preview: stroke_preview(brush.name),
			action: brush.tool ? () => { choose_brush(brush); } : undefined,
		});
		if (!brush.tool) {
			make_dummy(item, brush.name);
		} else {
			on_update(() => {
				item.setAttribute("aria-checked", String(is_brush(brush)));
			});
			item.setAttribute("role", "menuitemradio");
		}
		brushes_flyout.append(item);
	}
	/** @param {typeof BRUSHES[number]} brush */
	function is_brush(brush) {
		return selected_tool.id === brush.tool && (!brush.shape || brush.shape === brush_shape);
	}
	/** @param {typeof BRUSHES[number]} brush */
	function choose_brush(brush) {
		last_brush = brush;
		if (brush.shape) {
			brush_shape = brush.shape;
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
	brushes_split.split.classList.add("just-big");
	on_update(() => {
		const current = BRUSHES.find((brush) => brush.tool && is_brush(brush));
		if (current) {
			last_brush = current;
		}
		brushes_split.split.classList.toggle("just-selected", !!current);
		brushes_split.main.setAttribute("aria-pressed", String(!!current));
		brushes_split.main.dataset.tooltip = last_brush.name;
	});
	const brushes_group = make_group("Brushes", "brush", [brushes_split.split]);
	// #endregion

	// #region Shapes
	const shapes_grid = el("div", "just-shapes-grid");
	const gallery = el("div", "just-shapes-gallery", [shapes_grid]);
	shapes_grid.setAttribute("role", "listbox");
	shapes_grid.setAttribute("aria-label", "Shapes");
	for (const shape of SHAPES) {
		const b = button({ tooltip: shape.name, class_name: "just-shape" });
		b.append(glyph("0 0 16 16", [svg_path(shape.d, { fill: "none", stroke: "currentColor", "stroke-width": "1.1", "stroke-linejoin": "round" })]));
		if (shape.tool) {
			b.addEventListener("click", () => { select_tool(get_tool_by_id(shape.tool)); });
			b.setAttribute("aria-pressed", "false");
			on_update(() => {
				b.setAttribute("aria-pressed", String(selected_tool.id === shape.tool));
			});
		} else {
			make_dummy(b, shape.name);
		}
		shapes_grid.append(b);
	}

	/** The shape style ($options of the engine's shape tools), shared by all four as in Windows 11 Paint. */
	const shape_options = () => /** @type {{ stroke: boolean, fill: boolean }} */(/** @type {unknown} */(get_tool_by_id(TOOL_RECTANGLE).$options));
	/** @param {{ stroke?: boolean, fill?: boolean }} style */
	const set_shape_style = (style) => {
		for (const id of STYLED_SHAPE_TOOLS) {
			Object.assign(get_tool_by_id(id).$options, style);
		}
		$G.trigger("option-changed");
	};
	/**
	 * @param {"stroke" | "fill"} part
	 * @param {string} none_label
	 * @param {string} solid_label
	 */
	const style_flyout = (part, none_label, solid_label) => {
		const flyout = make_flyout();
		const none = flyout_item({ label: none_label, preview: el("span", "just-none-preview"), action: () => { set_shape_style({ [part]: false }); } });
		const solid_preview = el("span", "just-thickness-line");
		solid_preview.style.height = part === "stroke" ? "4px" : "14px";
		const solid = flyout_item({ label: solid_label, preview: solid_preview, action: () => { set_shape_style({ [part]: true }); } });
		for (const item of [none, solid]) {
			item.setAttribute("role", "menuitemradio");
		}
		on_update(() => {
			none.setAttribute("aria-checked", String(!shape_options()[part]));
			solid.setAttribute("aria-checked", String(shape_options()[part]));
		});
		flyout.append(none, solid);
		for (const texture of TEXTURES) {
			flyout.append(make_dummy(flyout_item({ label: texture, preview: stroke_preview(texture) }), texture));
		}
		return flyout;
	};
	const outline_button = button({ icon: "outline", tooltip: "Outline", class_name: "just-dropdown" });
	outline_button.append(icon("chevron-down"));
	attach_flyout(outline_button, style_flyout("stroke", "No outline", "Solid outline"));
	const fill_button = button({ icon: "shape-fill", tooltip: "Fill", class_name: "just-dropdown" });
	fill_button.append(icon("chevron-down"));
	attach_flyout(fill_button, style_flyout("fill", "No fill", "Solid fill"));

	const thickness_flyout = make_flyout("just-thickness-flyout");
	for (const size of THICKNESSES) {
		const line = el("span", "just-thickness-line");
		line.style.height = `${size}px`;
		const item = flyout_item({
			label: `${size}px`,
			preview: line,
			action: () => {
				stroke_size = size;
				$G.trigger("option-changed");
			},
		});
		item.setAttribute("role", "menuitemradio");
		on_update(() => { item.setAttribute("aria-checked", String(stroke_size === size)); });
		thickness_flyout.append(item);
	}
	const thickness_button = button({ icon: "thickness", tooltip: "Size", class_name: "just-dropdown just-big" });
	thickness_button.append(icon("chevron-down"));
	attach_flyout(thickness_button, thickness_flyout);

	on_update(() => {
		// As in Windows 11 Paint, the shape options wait for a shape.
		const is_shape = SHAPE_TOOLS.includes(selected_tool.id);
		const is_styled = STYLED_SHAPE_TOOLS.includes(selected_tool.id);
		outline_button.disabled = !is_styled;
		fill_button.disabled = !is_styled;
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
				active_slot = slot;
				choose_color(selected_colors[slot]); // (for an open text box)
			},
		});
		b.append(el("span", "just-swatch"));
		on_update(() => {
			b.setAttribute("aria-pressed", String(active_slot === slot));
			const color = selected_colors[slot];
			/** @type {HTMLElement} */(b.firstElementChild).style.background = typeof color === "string" ? color : "";
		});
		return b;
	};
	/** @param {string | CanvasPattern} color @param {"foreground" | "background"} [slot] */
	const choose_color = (color, slot = active_slot) => {
		if (slot === active_slot) {
			set_text_color(color);
		}
		selected_colors[slot] = color;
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
			choose_color(color, other_slot());
		});
		b.append(swatch);
		return b;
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
			show_edit_colors(selected_colors[active_slot], (color) => {
				if (!COLORS.includes(color)) {
					add_custom_color("toolbar", color);
					show_colors();
				}
				choose_color(color);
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

	// #region Layers (v3)
	const layers = make_dummy(button({ icon: "layers", tooltip: "Layers", class_name: "just-big" }));
	const layers_group = make_group("Layers", "layers", [layers]);
	// #endregion

	const toolbar = el("div", "just-toolbar", [
		selection_group.group,
		image_group.group,
		tools_group.group,
		brushes_group.group,
		shapes_group.group,
		colors_group.group,
		layers_group.group,
	]);
	toolbar.setAttribute("role", "toolbar");
	toolbar.setAttribute("aria-label", "Tools");
	glide_on_resize(toolbar, shapes_grid);

	const update = () => {
		for (const fn of updates) {
			fn();
		}
	};
	update();
	/** @param {boolean} active the Just UI comes or goes */
	const set_active = (active) => {
		// As in Windows 11 Paint: the left button sets the color selected here,
		// the right one the other (D-059).
		set_picked_color_slot(active ? (slot) => (slot === "ternary" ? slot :
			slot === "foreground" ? active_slot : other_slot()) : null);
		const { stroke, fill } = shape_options();
		if (!active && !stroke && !fill) {
			set_shape_style({ stroke: true }); // the Win98 UI has no empty shapes
		}
	};
	return { toolbar, update, set_active };
}

export { SHAPE_TOOLS, THICKNESSES, build_toolbar, get_text_slots };
