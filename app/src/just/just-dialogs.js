// @ts-check
/* global default_canvas_height, default_canvas_width, localize, main_canvas, selection, transparency:writable */
// The Just UI's Image Properties and Resize and Skew windows (D-037 D8), as
// Windows 11 Paint's (`captures/reference/7-image-properties.png`,
// `image-properties-unsaved.png`, `7-resize-and-skew.png`), on upstream's
// engine (the Win98 Attributes and Stretch/Skew do the same work). Upstream's
// Black and white goes; Transparent / Opaque stays as an addition: without it
// Just could not make a transparent canvas (owner, D-037 2026-12-17).
// WHY a native <dialog>: showModal() gives the modal behavior, the focus kept
// inside, Escape and Enter with no code of ours.
import { apply_transparency, can_be_picture, change_layers, deselect, file_info, resize_canvas_and_save_dimensions, show_error_message } from "../functions.js";
import { TAU, start_in_field } from "../helpers.js";
import { get_layers } from "../layers.js";
import { stretch_and_skew } from "../image-manipulation.js";
import { button, el, icon, leave } from "./just-ui.js";

/** Windows 11 Paint's resolution: Image Properties says "96 DPI". */
const DPI = 96;
/** Pixels per unit. */
const UNITS = { in: DPI, cm: DPI / 2.54, px: 1 };
/** "12/12/2026 18:21" in the VM: the user's locale, the year in full. */
const DATE_FORMAT = /** @type {const} */ ({ year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
/** The unit chosen last, as upstream keeps it (for the session). */
let current_unit = "px";

/** @type {HTMLDialogElement | null} */
let open_dialog = null;

/** Closes the open window, if any (the Just UI going away). */
function close_just_dialog() {
	open_dialog?.close();
}

/**
 * A Windows 11 content dialog: title, sections, then OK and Cancel in a
 * footer. While a field has a value that cannot be used, it has a red frame and
 * OK waits (`invalid-selection.png`, D-060). Its texts are given in English, here
 * and below (D-068).
 * @param {string} title
 * @param {string} class_name
 * @param {Node[]} sections
 * @param {() => void} on_ok
 * @param {() => HTMLInputElement[]} [get_wrong] the fields that OK waits for
 * @returns {HTMLDialogElement}
 */
function make_dialog(title, class_name, sections, on_ok, get_wrong = () => []) {
	close_just_dialog();
	const form = el("form");
	form.method = "dialog";
	const heading = el("h2", "just-dialog-title", [localize(title)]);
	heading.id = `${class_name}-title`;
	const ok = el("button", "just-button just-accent-button", [localize("OK")]);
	ok.type = "submit";
	const cancel = button({ label: "Cancel", class_name: "just-standard", action: () => { dialog.close(); } });
	form.append(
		el("div", "just-dialog-body", [heading, ...sections]),
		el("div", "just-dialog-footer", [ok, cancel]),
	);
	const dialog = el("dialog", `jspaint-just just-dialog ${class_name}`, [form]);
	dialog.setAttribute("aria-labelledby", heading.id);
	const check = () => {
		const wrong = get_wrong();
		for (const input of form.querySelectorAll("input")) {
			input.setAttribute("aria-invalid", String(wrong.includes(input)));
		}
		ok.disabled = wrong.length > 0; // (Enter does nothing then either)
	};
	// (Clicks and changes too: Default, the units and the lock set fields by code.)
	for (const type of ["input", "change", "click"]) {
		form.addEventListener(type, check);
	}
	form.addEventListener("submit", () => { on_ok(); });
	// WHY: the app's keys (tool letters, Delete, arrows) listen on the
	// window; keys in the window are its own (Escape and Enter stay native).
	// Ctrl+"+"/"-" must not zoom the whole page behind it either (D-039).
	dialog.addEventListener("keydown", (event) => {
		event.stopPropagation();
		if ((event.ctrlKey || event.metaKey) && !event.altKey && ["+", "-", "=", "_"].includes(event.key)) {
			event.preventDefault();
		}
	});
	dialog.addEventListener("close", () => {
		leave(dialog, () => { dialog.remove(); });
		if (open_dialog === dialog) {
			open_dialog = null;
		}
	});
	document.body.append(dialog);
	open_dialog = dialog;
	dialog.showModal();
	return dialog;
}

/**
 * @param {string} heading
 * @param {Node[]} children
 */
const section = (heading, children) => el("section", "just-dialog-section", [
	el("h3", "just-dialog-heading", [localize(heading)]),
	...children,
]);

/**
 * A labeled text field above its box, as Windows 11's: with a button that
 * empties it, while it has the focus.
 * @param {string} label
 * @param {string} value
 * @returns {[HTMLLabelElement, HTMLInputElement]}
 */
const field = (label, value) => {
	const input = el("input", "just-text-input");
	input.type = "text";
	input.inputMode = "decimal";
	input.value = value;
	input.setAttribute("autocomplete", "off");
	input.placeholder = " "; // (:placeholder-shown = empty, in just.css)
	const clear = button({ icon: "exit", class_name: "just-clear" });
	// As in Windows 11, for the mouse only: keys have Ctrl+A and Delete.
	clear.tabIndex = -1;
	clear.setAttribute("aria-hidden", "true");
	clear.addEventListener("pointerdown", (event) => { event.preventDefault(); }); // the focus stays in the field
	clear.addEventListener("mousedown", (event) => { event.preventDefault(); });
	clear.addEventListener("click", () => {
		input.value = "";
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
	return [el("label", "just-field", [el("span", "", [localize(label)]), el("span", "just-input-frame", [input, clear])]), input];
};

/**
 * Radio buttons in a column (also the Settings page's).
 * @param {string} name
 * @param {[string, string][]} choices value, label
 * @param {string} [checked]
 * @returns {HTMLDivElement}
 */
const radios = (name, choices, checked) => el("div", "just-radios", choices.map(([value, label]) => {
	const radio = el("input");
	radio.type = "radio";
	radio.name = name;
	radio.value = value;
	radio.checked = value === checked;
	return el("label", "just-radio", [radio, el("span", "", [localize(label)])]);
}));

/** @param {HTMLElement} container of one group */
const checked_value = (container) => /** @type {HTMLInputElement | null} */ (container.querySelector("input:checked"))?.value ?? "";

/**
 * A number for a field: at most 2 decimals, none when whole.
 * @param {number} value
 */
const show_number = (value) => (isFinite(value) ? String(Math.round(value * 100) / 100) : "");
/**
 * What a field has: with a decimal point or a comma, as in Polish.
 * @param {HTMLInputElement} input
 */
const typed_in = (input) => input.value.replace(",", ".");
/**
 * The same as a number; "15°" is 15.
 * @param {HTMLInputElement} input
 */
const to_number = (input) => parseFloat(typed_in(input));

/**
 * Windows 11 Paint's file size: "2.9KB".
 * @param {number} bytes
 */
const show_size = (bytes) => {
	if (bytes < 1024) {
		return localize("%1 bytes", String(bytes));
	}
	const kb = bytes / 1024;
	return kb < 1024 ? `${show_number(Math.round(kb * 10) / 10)}KB` : `${show_number(Math.round(kb / 1024 * 10) / 10)}MB`;
};

/**
 * Which of two fields ask for a size that no picture can have: each on its own
 * (the other side as it is), or both, when they are too big only together.
 * @param {[HTMLInputElement, HTMLInputElement]} fields
 * @param {number[]} size
 * @param {number[]} [now]
 */
const wrong_sides = (fields, [width, height], [width_now, height_now] = [1, 1]) => {
	const wrong = [!can_be_picture(width, height_now), !can_be_picture(width_now, height)];
	const together = !wrong[0] && !wrong[1] && !can_be_picture(width, height);
	return fields.filter((_, i) => wrong[i] || together);
};

/** File > Image properties (Ctrl+E). */
function show_image_properties() {
	const not_available = localize("Not Available");
	const attribute = (label, value) => el("div", "just-dialog-row", [el("span", "", [localize(label)]), el("span", "", [value])]);
	const attributes = section("File Attributes", [
		attribute("Last Saved:", file_info.last_saved ? file_info.last_saved.toLocaleString(undefined, DATE_FORMAT) : not_available),
		attribute("Size on disk:", file_info.size === null ? not_available : show_size(file_info.size)),
		attribute("Resolution:", `${DPI} DPI`),
	]);

	// The size in pixels; a field typed in keeps its own value.
	let width_px = main_canvas.width;
	let height_px = main_canvas.height;
	const [width_label, width] = field("Width:", "");
	const [height_label, height] = field("Height:", "");
	const show_size_in_unit = () => {
		width.value = show_number(width_px / UNITS[current_unit]);
		height.value = show_number(height_px / UNITS[current_unit]);
	};
	width.addEventListener("input", () => { width_px = Number(typed_in(width)) * UNITS[current_unit]; });
	height.addEventListener("input", () => { height_px = Number(typed_in(height)) * UNITS[current_unit]; });
	const default_button = el("button", "just-button just-standard", [localize("Default")]);
	default_button.type = "button";
	default_button.addEventListener("click", () => {
		width_px = default_canvas_width;
		height_px = default_canvas_height;
		show_size_in_unit();
	});
	const units = radios("just-units", [["in", "Inches"], ["cm", "Centimeters"], ["px", "Pixels"]], current_unit);
	units.addEventListener("change", () => {
		current_unit = checked_value(units);
		show_size_in_unit();
	});
	show_size_in_unit();
	const layers = get_layers();
	const transparency_radios = radios("just-transparency", [["transparent", "Transparent"], ["opaque", "Opaque"]], (layers ? layers.background.hidden : transparency) ? "transparent" : "opaque");
	// Whole pixels. WHY the tracked size, not the fields: in inches or cm they
	// show it rounded (512 px = 5.33 in), and reading that back would lose a
	// pixel on an OK with nothing typed.
	const get_size = () => [Math.round(width_px), Math.round(height_px)];

	make_dialog("Image Properties", "just-image-properties", [
		attributes,
		section("Units", [units]),
		section("Image size", [el("div", "just-dialog-fields", [width_label, height_label, default_button])]),
		section("Transparency", [transparency_radios]),
	], () => {
		const [new_width, new_height] = get_size();
		const is_transparent = checked_value(transparency_radios) === "transparent";
		transparency = is_transparent || Boolean(layers); // (layers always are: it is the background that shows or not)
		// (What is open on the picture, a shape or a selection, is put down before: it belongs to an older step.)
		if (new_width !== main_canvas.width || new_height !== main_canvas.height) {
			deselect();
			resize_canvas_and_save_dimensions(new_width, new_height);
		}
		if (!layers) {
			apply_transparency();
		} else if (is_transparent !== layers.background.hidden) {
			change_layers(is_transparent ? "Hide background" : "Show background", (now) => ({ ...now, background: { ...now.background, hidden: is_transparent } }));
		}
	}, () => wrong_sides([width, height], get_size()));
	start_in_field(width);
}

/** Image > Resize and skew (the toolbar's button, the canvas menu's Resize). */
function show_resize_and_skew() {
	// What it applies to, as upstream's Stretch/Skew: the selection, if any.
	const target_width = selection ? selection.width : main_canvas.width;
	const target_height = selection ? selection.height : main_canvas.height;
	let mode = "percent";
	let keep_ratio = true;
	const [horizontal_label, horizontal] = field("Horizontal", "100");
	const [vertical_label, vertical] = field("Vertical", "100");
	const lock = el("button", "just-button just-lock", [icon("link")]);
	lock.type = "button";
	lock.dataset.tooltip = localize("Maintain aspect ratio");
	lock.setAttribute("aria-label", lock.dataset.tooltip);
	const show_lock = () => { lock.setAttribute("aria-pressed", String(keep_ratio)); };
	show_lock();
	lock.addEventListener("click", () => {
		keep_ratio = !keep_ratio;
		show_lock();
	});
	/** The other field follows, in the picture's proportions. */
	const follow = (from, to, to_size_per_from_size) => {
		if (!keep_ratio) {
			return;
		}
		const value = to_number(from);
		if (isFinite(value)) {
			to.value = show_number(mode === "percent" ? value : value * to_size_per_from_size);
		}
	};
	horizontal.addEventListener("input", () => { follow(horizontal, vertical, target_height / target_width); });
	vertical.addEventListener("input", () => { follow(vertical, horizontal, target_width / target_height); });
	const modes = radios("just-resize-by", [["percent", "Percentage"], ["px", "Pixels"]], mode);
	modes.classList.add("just-radios-row");
	modes.addEventListener("change", () => {
		// The same size in the other mode.
		const x_scale = (to_number(horizontal) || 0) / (mode === "percent" ? 100 : target_width);
		const y_scale = (to_number(vertical) || 0) / (mode === "percent" ? 100 : target_height);
		mode = checked_value(modes);
		horizontal.value = show_number(mode === "percent" ? x_scale * 100 : x_scale * target_width);
		vertical.value = show_number(mode === "percent" ? y_scale * 100 : y_scale * target_height);
	});
	const [skew_x_label, skew_x] = field("Horizontal", "0°");
	const [skew_y_label, skew_y] = field("Vertical", "0°");

	const get_values = () => ({
		x_scale: to_number(horizontal) / (mode === "percent" ? 100 : target_width),
		y_scale: to_number(vertical) / (mode === "percent" ? 100 : target_height),
		h_skew: to_number(skew_x) / 360 * TAU,
		v_skew: to_number(skew_y) / 360 * TAU,
	});

	const dialog = make_dialog("Resize and Skew", "just-resize-and-skew", [
		section("Resize", [modes, el("div", "just-dialog-fields", [horizontal_label, lock, vertical_label])]),
		section("Skew", [el("div", "just-dialog-fields", [skew_x_label, skew_y_label])]),
	], () => {
		const { x_scale, y_scale, h_skew, v_skew } = get_values();
		try {
			stretch_and_skew(x_scale, y_scale, h_skew, v_skew);
		} catch (error) {
			// (After the window: the message box cannot show over it.)
			dialog.close();
			show_error_message(localize("An unknown error has occurred."), error);
		}
	}, () => {
		const { x_scale, y_scale, h_skew, v_skew } = get_values();
		// (The picture is never less than 1 px, however small the scale.)
		const size = [x_scale > 0 ? Math.max(1, x_scale * target_width) : 0, y_scale > 0 ? Math.max(1, y_scale * target_height) : 0];
		const wrong = wrong_sides([horizontal, vertical], size);
		// Skewed, the picture gets wider and higher: endlessly towards 90°.
		const [width, height] = wrong.length ? [1, 1] : size;
		const skewed = [width + Math.abs(Math.tan(h_skew)) * height, height + Math.abs(Math.tan(v_skew)) * width];
		return [...wrong, ...wrong_sides([skew_x, skew_y], skewed, [width, height])];
	});
	start_in_field(horizontal);
}

export { close_just_dialog, make_dialog, radios, show_image_properties, show_resize_and_skew };
