// @ts-check
/* global localize */
// The Just UI's Edit colors window (D-044 E2), as Windows 11 Paint's
// (`captures/reference/7-edit-colours.png`), and the custom colors, which
// Windows 11 Paint forgets when closed and the Just UI keeps.
// WHY not upstream's edit-colors.js: that is the Windows 98 window (HSL,
// palette cells, monochrome patterns), another layout and color model.
import { get_rgba_from_color, start_in_field } from "../helpers.js";
import { make_dialog } from "./just-dialogs.js";
import { button, el } from "./just-ui.js";

/**
 * Windows 11 Paint's basic colors, 4 rows of 12 (D-044 Am. 2: the classic
 * Windows ones in its order, and three of its own).
 */
const BASIC_COLORS = `
	ff8080 ff0000 804040 993a36 400000 80ffff 00ffff 0080ff 0000ff 0000a0 004080 000080
	ffff80 ffff00 fe9749 ff8040 804000 808000 8080ff 8000ff 0080c0 000040 610261 400040
	80ff80 80ff00 00ff00 00ff40 00ff80 808040 ff80c0 ff80ff ff00ff ff0080 8080c0 800040
	008000 008040 008080 408080 004000 004040 800080 400080 000000 808080 c0c0c0 ffffff
`.trim().split(/\s+/).map((hex) => `#${hex}`);

// #region Custom colors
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

// #region Color model
/** @typedef {[number, number, number]} Triple */

/**
 * @param {Triple} hsv hue 0-360, saturation and value 0-1
 * @returns {Triple} 0-255
 */
function hsv_to_rgb([h, s, v]) {
	const channel = (n) => {
		const k = (n + h / 60) % 6;
		return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))));
	};
	return [channel(5), channel(3), channel(1)];
}

/**
 * @param {Triple} rgb 0-255
 * @returns {Triple} hue 0-360, saturation and value 0-1
 */
function rgb_to_hsv([r, g, b]) {
	const max = Math.max(r, g, b);
	const range = max - Math.min(r, g, b);
	const h = !range ? 0 :
		max === r ? ((g - b) / range + 6) % 6 :
			max === g ? (b - r) / range + 2 :
				(r - g) / range + 4;
	return [h * 60, max && range / max, max / 255];
}

/** @param {Triple} rgb */
const to_hex = (rgb) => `#${rgb.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
/** @param {string} hex "#rrggbb" */
const from_hex = (hex) => /** @type {Triple} */ ([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
// #endregion

/** The fields of each color model: label, maximum. */
const MODELS = /** @type {Record<string, [string, number][]>} */ ({
	RGB: [["Red", 255], ["Green", 255], ["Blue", 255]],
	HSV: [["Hue", 359], ["Saturation", 100], ["Value", 100]],
});
/** The model chosen last (for the session). */
let current_model = "RGB";

/**
 * @param {string | CanvasPattern} initial_color
 * @param {(color: string) => void} on_ok gets "#rrggbb"
 */
function show_edit_colors(initial_color, on_ok) {
	/** @type {Triple} */
	let hsv = [0, 0, 0];
	const rgb = () => hsv_to_rgb(hsv);

	const thumb = el("span", "just-spectrum-thumb");
	const spectrum = el("div", "just-spectrum", [thumb]);
	spectrum.tabIndex = 0;
	spectrum.setAttribute("role", "slider");
	spectrum.setAttribute("aria-label", localize("Hue and saturation"));
	spectrum.setAttribute("aria-valuemax", "360");
	const preview = el("div", "just-color-preview");
	const value_slider = el("input", "just-slider just-value-slider");
	value_slider.type = "range";
	value_slider.setAttribute("aria-label", localize("Value"));

	/** @param {string} label */
	const text_input = (label) => {
		const input = el("input", "just-text-input");
		input.setAttribute("aria-label", localize(label));
		input.setAttribute("autocomplete", "off");
		input.spellcheck = false;
		// Leaving a field shows the color's real value again.
		input.addEventListener("change", () => { show(); });
		return input;
	};
	const hex_input = text_input("Hex color");
	hex_input.maxLength = 7;
	const model_select = el("select", "just-text-input", Object.keys(MODELS).map((name) => new Option(name)));
	model_select.setAttribute("aria-label", localize("Color model"));
	model_select.value = current_model;
	const components = [0, 1, 2].map(() => {
		const input = text_input("");
		input.inputMode = "numeric";
		return { input, label: el("span") };
	});

	/** The current color's numbers in the chosen model. */
	const numbers = () => (current_model === "RGB" ? rgb() :
		[Math.round(hsv[0]) % 360, Math.round(hsv[1] * 100), Math.round(hsv[2] * 100)]);

	/** @param {Element | null} [typing] the field typed in: left as it is */
	const show = (typing) => {
		const hex = to_hex(rgb());
		const [h, s, v] = hsv;
		thumb.style.left = `${h / 3.6}%`;
		thumb.style.top = `${100 - s * 100}%`;
		// (The spectrum shows the colors at full value.)
		const full = hsv_to_rgb([h, s, 1]);
		thumb.classList.toggle("just-on-dark", full[0] * 0.3 + full[1] * 0.59 + full[2] * 0.11 < 128);
		spectrum.setAttribute("aria-valuenow", String(Math.round(h)));
		spectrum.setAttribute("aria-valuetext", hex);
		preview.style.background = hex;
		value_slider.value = String(v * 100);
		value_slider.style.setProperty("--full", to_hex(full));
		if (typing !== hex_input) {
			hex_input.value = hex.toUpperCase();
		}
		numbers().forEach((number, i) => {
			const { input, label } = components[i];
			label.textContent = localize(MODELS[current_model][i][0]);
			input.setAttribute("aria-label", label.textContent);
			if (typing !== input) {
				input.value = String(number);
			}
		});
		for (const swatch of /** @type {NodeListOf<HTMLInputElement>} */ (swatches.querySelectorAll("input"))) {
			swatch.checked = swatch.value === hex;
		}
	};
	/**
	 * @param {Triple} new_rgb
	 * @param {Element} [typing]
	 */
	const set_rgb = (new_rgb, typing) => {
		const [h, s, v] = rgb_to_hsv(new_rgb);
		// Grays have no hue and black no saturation: keep the thumb's place.
		hsv = [s ? h : hsv[0], v ? s : hsv[1], v];
		show(typing);
	};

	/**
	 * @param {number} h
	 * @param {number} s
	 */
	const pick_hue_and_saturation = (h, s) => {
		// WHY full value from black: every place would stay black, and black
		// is the color the app starts with.
		hsv = [Math.min(360, Math.max(0, h)), Math.min(1, Math.max(0, s)), hsv[2] || 1];
		show();
	};
	const pick = (event) => {
		const box = spectrum.getBoundingClientRect();
		pick_hue_and_saturation((event.clientX - box.left) / box.width * 360, 1 - (event.clientY - box.top) / box.height);
	};
	spectrum.addEventListener("pointerdown", (event) => {
		if (event.button === 0) {
			spectrum.setPointerCapture(event.pointerId);
			pick(event);
		}
	});
	spectrum.addEventListener("pointermove", (event) => {
		if (spectrum.hasPointerCapture(event.pointerId)) {
			pick(event);
		}
	});
	spectrum.addEventListener("keydown", (event) => {
		const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [0, 0];
		if (x || y) {
			event.preventDefault();
			pick_hue_and_saturation(hsv[0] + x, hsv[1] + y / 100);
		}
	});
	value_slider.addEventListener("input", () => {
		hsv = [hsv[0], hsv[1], Number(value_slider.value) / 100];
		show();
	});
	hex_input.addEventListener("input", () => {
		const digits = hex_input.value.trim().replace(/^#/, "").toLowerCase();
		if (/^([0-9a-f]{3}){1,2}$/.test(digits)) {
			set_rgb(from_hex(`#${digits.length === 3 ? digits.replace(/./g, "$&$&") : digits}`), hex_input);
		}
	});
	model_select.addEventListener("change", () => {
		current_model = model_select.value;
		show();
	});
	components.forEach(({ input }, i) => {
		input.addEventListener("input", () => {
			if (!/^\s*\d+\s*$/.test(input.value)) {
				return;
			}
			const typed = /** @type {Triple} */ (numbers());
			typed[i] = Math.min(MODELS[current_model][i][1], Number(input.value));
			if (current_model === "RGB") {
				set_rgb(typed, input);
			} else {
				// (Only the typed number: the others are shown rounded.)
				hsv = /** @type {Triple} */ (hsv.map((old, k) => (k !== i ? old : k === 0 ? typed[0] : typed[k] / 100)));
				show(input);
			}
		});
	});

	/**
	 * WHY radio buttons: the browser moves between them with the arrow keys,
	 * and Tab passes all 72 in one step.
	 * @param {string | undefined} color
	 */
	const swatch = (color) => {
		if (!color) {
			return el("span", "just-color-custom");
		}
		const input = el("input", "just-color-choice");
		input.type = "radio";
		input.name = "just-color-choice";
		input.value = color;
		input.style.background = color;
		input.dataset.tooltip = color.toUpperCase();
		input.setAttribute("aria-label", color.toUpperCase());
		return input;
	};
	const custom_grid = el("div", "just-color-grid just-custom-colors");
	const show_custom_colors = () => { custom_grid.replaceChildren(...get_custom_colors("window").map(swatch)); };
	show_custom_colors();
	const add = button({
		icon: "add",
		tooltip: "Add to custom colors",
		class_name: "just-standard",
		action: () => {
			add_custom_color("window", to_hex(rgb()));
			show_custom_colors();
			show();
		},
	});
	const swatches = el("div", "just-color-lists", [
		el("div", "", [el("div", "just-color-list-title", [localize("Basic colors")]), el("div", "just-color-grid", BASIC_COLORS.map(swatch))]),
		el("div", "", [el("div", "just-color-list-title", [localize("Custom colors"), add]), custom_grid]),
	]);
	swatches.addEventListener("change", (event) => {
		set_rgb(from_hex(/** @type {HTMLInputElement} */ (event.target).value));
	});

	const [r, g, b] = typeof initial_color === "string" ? get_rgba_from_color(initial_color) : [0, 0, 0];
	set_rgb([r, g, b]);
	make_dialog("Edit colors", "just-edit-colors-window", [
		el("div", "just-color-picker", [
			spectrum,
			preview,
			value_slider,
			el("div", "just-color-fields", [
				hex_input,
				model_select,
				...components.map(({ input, label }) => el("label", "just-color-field", [input, label])),
			]),
		]),
		swatches,
	], () => {
		on_ok(to_hex(rgb()));
	});
	start_in_field(hex_input);
}

export { add_custom_color, get_custom_colors, show_edit_colors };
