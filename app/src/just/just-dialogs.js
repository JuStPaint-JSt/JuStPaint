// @ts-check
/* global default_canvas_height, default_canvas_width, main_canvas, main_ctx, selection, transparency:writable */
// The Just UI's Image Properties and Resize and Skew windows (D-037 D8), as
// Windows 11 Paint's (`captures/reference/7-image-properties.png`,
// `image-properties-unsaved.png`, `7-resize-and-skew.png`), on upstream's
// engine (the Win98 Attributes and Stretch/Skew do the same work). Upstream's
// Black and white goes; Transparent / Opaque stays as an addition: without it
// Just could not make a transparent canvas (owner, D-037 2026-12-17).
// WHY a native <dialog>: showModal() gives the modal behavior, the focus kept
// inside, Escape and Enter with no code of ours.
import { file_info, has_any_transparency, make_opaque, resize_canvas_and_save_dimensions, show_error_message } from "../functions.js";
import { TAU } from "../helpers.js";
import { stretch_and_skew } from "../image-manipulation.js";
import { el, icon, leave } from "./just-ui.js";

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
 * footer. OK runs on_ok; the window closes when it returns true.
 * @param {string} title
 * @param {string} class_name
 * @param {Node[]} sections
 * @param {() => boolean} on_ok
 * @returns {HTMLDialogElement}
 */
function make_dialog(title, class_name, sections, on_ok) {
	close_just_dialog();
	const form = el("form", "just-dialog-form");
	form.method = "dialog";
	const heading = el("h2", "just-dialog-title", [title]);
	heading.id = `${class_name}-title`;
	const ok = el("button", "just-button just-accent-button", ["OK"]);
	ok.type = "submit";
	const cancel = el("button", "just-button just-standard", ["Cancel"]);
	cancel.type = "button";
	form.append(
		el("div", "just-dialog-body", [heading, ...sections]),
		el("div", "just-dialog-footer", [ok, cancel]),
	);
	const dialog = el("dialog", `jspaint-just just-dialog ${class_name}`, [form]);
	dialog.setAttribute("aria-labelledby", heading.id);
	// WHY: our own checks (on_ok) decide; a field refused before and then
	// set by the code (Default, units, the lock), not typed in, would keep
	// its custom validity and the browser would block OK for good.
	form.noValidate = true;
	form.addEventListener("submit", (event) => {
		for (const input of form.querySelectorAll("input")) {
			input.setCustomValidity("");
		}
		if (!on_ok()) {
			event.preventDefault();
		}
	});
	cancel.addEventListener("click", () => { dialog.close(); });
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
 * Marks a field as wrong, with the browser's own bubble. WHY not upstream's
 * message box: an app window cannot show above a modal <dialog> (the top
 * layer), so its OK could not be clicked.
 * @param {HTMLInputElement} input
 * @param {string} message
 */
const refuse = (input, message) => {
	input.setCustomValidity(message);
	input.reportValidity();
	input.select();
	input.addEventListener("input", () => { input.setCustomValidity(""); }, { once: true });
};

/**
 * @param {string} heading
 * @param {Node[]} children
 */
const section = (heading, children) => el("section", "just-dialog-section", [
	el("h3", "just-dialog-heading", [heading]),
	...children,
]);

/**
 * A labeled text field above its box, as Windows 11's.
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
	return [el("label", "just-field", [el("span", "", [label]), input]), input];
};

/**
 * Radio buttons in a column, as in the Settings page.
 * @param {string} name
 * @param {[string, string][]} choices value, label
 * @param {string} checked
 * @returns {HTMLDivElement}
 */
const radios = (name, choices, checked) => el("div", "just-radios", choices.map(([value, label]) => {
	const radio = el("input");
	radio.type = "radio";
	radio.name = name;
	radio.value = value;
	radio.checked = value === checked;
	return el("label", "just-radio", [radio, el("span", "", [label])]);
}));

/** @param {HTMLElement} container */
const checked_value = (container, name) => /** @type {HTMLInputElement | null} */ (container.querySelector(`input[name="${name}"]:checked`))?.value ?? "";

/**
 * A number for a field: at most 2 decimals, none when whole.
 * @param {number} value
 */
const show_number = (value) => String(Math.round(value * 100) / 100);

/**
 * Windows 11 Paint's file size: "2.9KB".
 * @param {number} bytes
 */
const show_size = (bytes) => {
	if (bytes < 1024) {
		return `${bytes} bytes`;
	}
	const kb = bytes / 1024;
	return kb < 1024 ? `${show_number(Math.round(kb * 10) / 10)}KB` : `${show_number(Math.round(kb / 1024 * 10) / 10)}MB`;
};

/** File > Image properties (Ctrl+E). */
function show_image_properties() {
	const not_available = "Not Available";
	const attribute = (label, value) => el("div", "just-dialog-row", [el("span", "", [label]), el("span", "", [value])]);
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
	width.addEventListener("input", () => { width_px = Number(width.value) * UNITS[current_unit]; });
	height.addEventListener("input", () => { height_px = Number(height.value) * UNITS[current_unit]; });
	const default_button = el("button", "just-button just-standard", ["Default"]);
	default_button.type = "button";
	default_button.addEventListener("click", () => {
		width_px = default_canvas_width;
		height_px = default_canvas_height;
		show_size_in_unit();
	});
	const units = radios("just-units", [["in", "Inches"], ["cm", "Centimeters"], ["px", "Pixels"]], current_unit);
	units.addEventListener("change", () => {
		current_unit = checked_value(units, "just-units");
		show_size_in_unit();
	});
	show_size_in_unit();
	const transparency_radios = radios("just-transparency", [["transparent", "Transparent"], ["opaque", "Opaque"]], transparency ? "transparent" : "opaque");

	make_dialog("Image Properties", "just-image-properties", [
		attributes,
		section("Units", [units]),
		section("Image size", [el("div", "just-dialog-fields", [width_label, height_label, default_button])]),
		section("Transparency", [transparency_radios]),
	], () => {
		// Whole pixels, at least 1. WHY the tracked size, not the fields: in
		// inches or cm they show it rounded (512 px = 5.33 in), and reading
		// that back would lose a pixel on an OK with nothing typed.
		const new_width = Math.round(width_px);
		const new_height = Math.round(height_px);
		if (!(new_width >= 1 && new_height >= 1)) {
			refuse(new_width >= 1 ? height : width, "Please enter a positive integer.");
			return false;
		}
		transparency = checked_value(transparency_radios, "just-transparency") === "transparent";
		if (new_width !== main_canvas.width || new_height !== main_canvas.height) {
			resize_canvas_and_save_dimensions(new_width, new_height);
		}
		if (!transparency && has_any_transparency(main_ctx)) {
			make_opaque();
		}
		return true;
	});
	width.select();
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
	lock.setAttribute("aria-label", "Maintain aspect ratio");
	lock.dataset.tooltip = "Maintain aspect ratio";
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
		const value = parseFloat(from.value);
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
		const x_scale = (parseFloat(horizontal.value) || 0) / (mode === "percent" ? 100 : target_width);
		const y_scale = (parseFloat(vertical.value) || 0) / (mode === "percent" ? 100 : target_height);
		mode = checked_value(modes, "just-resize-by");
		horizontal.value = show_number(mode === "percent" ? x_scale * 100 : x_scale * target_width);
		vertical.value = show_number(mode === "percent" ? y_scale * 100 : y_scale * target_height);
	});
	const [skew_x_label, skew_x] = field("Horizontal", "0°");
	const [skew_y_label, skew_y] = field("Vertical", "0°");

	const dialog = make_dialog("Resize and Skew", "just-resize-and-skew", [
		section("Resize", [modes, el("div", "just-dialog-fields", [horizontal_label, lock, vertical_label])]),
		section("Skew", [el("div", "just-dialog-fields", [skew_x_label, skew_y_label])]),
	], () => {
		// (parseFloat reads "15°" as 15.)
		const x_scale = parseFloat(horizontal.value) / (mode === "percent" ? 100 : target_width);
		const y_scale = parseFloat(vertical.value) / (mode === "percent" ? 100 : target_height);
		const h_skew = parseFloat(skew_x.value) / 360 * TAU;
		const v_skew = parseFloat(skew_y.value) / 360 * TAU;
		const wrong = [[horizontal, x_scale > 0], [vertical, y_scale > 0], [skew_x, isFinite(h_skew)], [skew_y, isFinite(v_skew)]]
			.find(([, ok]) => !ok)?.[0];
		if (wrong) {
			refuse(/** @type {HTMLInputElement} */ (wrong), "Please enter a number.");
			return false;
		}
		try {
			stretch_and_skew(x_scale, y_scale, h_skew, v_skew);
		} catch (error) {
			// (After the window: the message box cannot show over it.)
			dialog.close();
			show_error_message("An unknown error has occurred.", error);
		}
		return true;
	});
	dialog.classList.toggle("just-dialog-selection", !!selection);
	horizontal.select();
}

export { close_just_dialog, make_dialog, show_image_properties, show_resize_and_skew };
