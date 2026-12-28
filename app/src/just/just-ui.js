// @ts-check
/* global get_language, localize */
// Small building blocks of the Just UI (D-036): icons, buttons, tooltips,
// flyouts. Plain DOM, no framework (D-004). Labels and tooltips are given in
// English; they show in the user's language (D-068).
import { show_error_message } from "../functions.js";
import { asks_about_unsaved, set_asks_about_unsaved } from "../storage.js";

const ICONS = "images/just/icons.svg";

/** For dates and times: the app's language, as it is used where the user lives (15:00 or 3 PM). */
const LOCALE = navigator.languages.find((code) => code.split("-")[0] === get_language()) ?? get_language();

const ANIMATIONS_KEY = "jspaint just animations";

/**
 * @param {string} key
 * @returns {string | undefined}
 */
function read_option(key) {
	try {
		return localStorage[key];
	} catch {
		return undefined; // storage blocked: the defaults
	}
}
/**
 * @param {string} key
 * @param {string} value
 */
function write_option(key, value) {
	try {
		localStorage[key] = value;
	} catch {
		// Storage blocked: kept for this visit only.
	}
}

/**
 * Settings > "Animations" (D-037): the user's choice once made,
 * until then on unless the system asks for reduced motion. Read on every
 * use, so a change of the system setting applies at once.
 * @returns {boolean}
 */
function animations_on() {
	const stored = read_option(ANIMATIONS_KEY);
	return stored === "on" || (stored !== "off" && !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

/** Whether the Just UI is there, and has been painted once. */
let settled = false;
/** For just.css: its animations run while <html> has the class (D-054). */
function mark_animations() {
	document.documentElement.classList.toggle("just-animations", settled && animations_on());
}
matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", mark_animations);
/**
 * WHY not from the start: the interface appears complete, at once (D-048);
 * only what changes later moves.
 * @param {boolean} active the Just UI came or goes
 */
function set_animations_active(active) {
	settled = false;
	mark_animations();
	if (active) {
		requestAnimationFrame(() => requestAnimationFrame(() => {
			settled = document.documentElement.dataset.uiFamily === "just";
			mark_animations();
		}));
	}
}

/**
 * Radio buttons in a column: of a dialog, of the Settings page.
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

/**
 * A Windows 11 Settings card with a switch.
 * @param {string} icon_id
 * @param {string} name
 * @param {string} description
 * @param {() => boolean} is_on
 * @param {(on: boolean) => void} set
 */
function make_toggle_card(icon_id, name, description, is_on, set) {
	const toggle = el("input", "just-switch");
	toggle.type = "checkbox";
	toggle.setAttribute("role", "switch");
	const state = el("span");
	/** Shows what is chosen now. */
	const show = () => {
		toggle.checked = is_on();
		state.textContent = localize(toggle.checked ? "On" : "Off");
	};
	toggle.addEventListener("change", () => {
		set(toggle.checked);
		show();
	});
	show();
	const card = el("label", "just-card just-toggle-card", [
		icon(icon_id),
		el("span", "just-toggle-text", [
			el("span", "", [localize(name)]),
			el("span", "just-toggle-description", [localize(description)]),
		]),
		state,
		toggle,
	]);
	return { card, show };
}
/** Whether the start asks about a drawing closed without saving (D-074 Am. 2): in Settings and in the tour. */
const make_unsaved_card = () => make_toggle_card("recent", "Ask about unsaved drawings", "At the start, if the last one was closed without saving", asks_about_unsaved, set_asks_about_unsaved);

/**
 * When what moves on an element (just.css) has stopped, or was stopped by something else.
 * @param {HTMLElement} element
 */
const when_still = async (element) => {
	await null; // (a window begins to leave after its "close" event)
	await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
};

/**
 * Takes an element out of the page once its way out (just.css) is over; at
 * once without one. Until then it takes no clicks and no focus.
 * @param {HTMLElement} element
 * @param {() => void} remove
 */
function leave(element, remove) {
	element.inert = true;
	element.classList.add("just-leaving");
	const moving = element.getAnimations();
	if (moving.length) {
		Promise.allSettled(moving.map((animation) => animation.finished)).then(remove);
	} else {
		remove();
	}
}

/** @param {boolean} on */
function set_animations(on) {
	write_option(ANIMATIONS_KEY, on ? "on" : "off");
	mark_animations();
}

/**
 * @template {keyof SVGElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, string>} attributes
 * @param {Element[]} [children]
 * @returns {SVGElementTagNameMap[K]}
 */
function svg_el(tag, attributes, children = []) {
	const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, value);
	}
	element.append(...children);
	return element;
}

/**
 * An icon from the Fluent sprite (scripts/gen-just-icons.mjs), in the text color.
 * @param {string} id
 */
function icon(id) {
	return svg_el("svg", { "class": "just-icon", "aria-hidden": "true" }, [svg_el("use", { href: `${ICONS}#${id}` })]);
}

/**
 * Another icon in a button.
 * @param {Element} element
 * @param {string} id
 */
function set_icon(element, id) {
	const use = element.querySelector("use");
	const href = `${ICONS}#${id}`;
	if (use && use.getAttribute("href") !== href) { // (the browser builds it anew every time)
		use.setAttribute("href", href);
	}
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [class_name]
 * @param {(Node | string)[]} [children]
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, class_name, children = []) {
	const element = document.createElement(tag);
	if (class_name) {
		element.className = class_name;
	}
	element.append(...children);
	return element;
}

let parts_asked = 0;
/**
 * Does something with a part of the app that is loaded when it is first used (D-048).
 * @template T
 * @param {() => Promise<T>} load an import(): there at once from the second time on
 * @param {(part: T) => void} use
 */
async function use_part(load, use) {
	const number = ++parts_asked;
	let part;
	try {
		part = await load();
	} catch (error) {
		show_error_message(localize("Failed to load the interface."), error);
		return;
	}
	// (Asked for twice, or the theme changed, while it was on its way: the last one counts.)
	if (number === parts_asked && document.documentElement.dataset.uiFamily === "just") {
		use(part);
	}
}

/**
 * The styles of a part that is rarely shown.
 * @param {string} href
 * @returns {Promise<HTMLLinkElement>} once they are there, or failed: it works without them too
 */
async function load_styles(href) {
	const link = el("link");
	link.rel = "stylesheet";
	link.href = href;
	await new Promise((done) => {
		link.onload = link.onerror = done;
		document.head.append(link);
	});
	return link;
}

// #region Tooltips
// One shared tooltip box, like Windows 11 Paint: dark, rounded, shown after a
// short hover. "data-tooltip" holds the text.
const tooltip = el("div", "just-tooltip");
tooltip.setAttribute("role", "tooltip");
tooltip.hidden = true;
let tooltip_timer = 0;
/** @type {HTMLElement | null} */
let tooltip_target = null;

/**
 * @param {HTMLElement} target
 * @param {string} [text] defaults to the target's data-tooltip
 */
function show_tooltip(target, text = target.dataset.tooltip) {
	if (!text || !target.isConnected) {
		return;
	}
	// WHY in the dialog: a modal one is in the top layer, over the whole page.
	const parent = target.closest("dialog") ?? document.body;
	if (tooltip.parentNode !== parent) {
		parent.append(tooltip);
	}
	tooltip_target = target;
	tooltip.textContent = text;
	tooltip.hidden = false;
	const rect = target.getBoundingClientRect();
	const tip = tooltip.getBoundingClientRect();
	let top = rect.bottom + 6;
	if (top + tip.height > innerHeight - 4) {
		top = rect.top - tip.height - 6;
	}
	const left = Math.min(Math.max(4, rect.left + (rect.width - tip.width) / 2), innerWidth - tip.width - 4);
	tooltip.style.left = `${left}px`;
	tooltip.style.top = `${top}px`;
}

function hide_tooltip() {
	clearTimeout(tooltip_timer);
	tooltip.hidden = true;
	tooltip_target = null;
}

// WHY delegated: one listener set covers every control, also ones built
// later (flyout items); mouse only - touch gets the tooltip of dummies on tap.
document.addEventListener("pointerover", (event) => {
	if (event.pointerType !== "mouse" || !(event.target instanceof Element)) {
		return;
	}
	const target = /** @type {HTMLElement | null} */ (event.target.closest(".jspaint-just [data-tooltip], .just-flyout [data-tooltip], .just-earlier [data-tooltip]"));
	if (target === tooltip_target) {
		return;
	}
	hide_tooltip();
	if (target) {
		tooltip_timer = window.setTimeout(() => show_tooltip(target), 500);
	}
});
document.addEventListener("pointerdown", (event) => {
	// A dummy keeps its "Coming soon!" tooltip on click (D-036).
	if (!(event.target instanceof Element && event.target.closest(".just-dummy"))) {
		hide_tooltip();
	}
}, true);
document.addEventListener("pointerleave", hide_tooltip);
window.addEventListener("blur", hide_tooltip);
// #endregion

/**
 * A toolbar or status bar button.
 * @param {object} options
 * @param {string} [options.icon]
 * @param {string} [options.label] visible text
 * @param {string} [options.tooltip] hover text; also the accessible name without a label
 * @param {string} [options.shortcut] its key, shown in the tooltip: "Pencil (P)"
 * @param {string} [options.class_name]
 * @param {(event: MouseEvent) => void} [options.action]
 * @returns {HTMLButtonElement}
 */
function button({ icon: icon_id, label, tooltip: name, shortcut, class_name = "", action }) {
	const tooltip_text = name && localize(name);
	const b = el("button", `just-button ${class_name}`.trim());
	b.type = "button";
	if (icon_id) {
		b.append(icon(icon_id));
	}
	if (label) {
		b.append(el("span", "just-button-label", [localize(label)]));
	}
	if (tooltip_text) {
		b.dataset.tooltip = shortcut ? `${tooltip_text} (${shortcut})` : tooltip_text;
		if (!label) {
			b.setAttribute("aria-label", tooltip_text);
		}
	}
	if (shortcut) {
		b.setAttribute("aria-keyshortcuts", shortcut.replace(/Ctrl/g, "Control"));
	}
	if (action) {
		b.addEventListener("click", action);
	}
	return b;
}

/** What takes Space itself, or is typed in. @param {EventTarget | null} target */
const is_control = (target) => target instanceof Element && Boolean(target.closest("button, a, input, select, textarea, summary, [contenteditable], [role=slider], [role=listbox], .menus, .menu-popup, .just-flyout, .window"));

/**
 * Marks a control as a dummy (D-036): it does nothing but say "Coming soon!",
 * on hover and on click or tap.
 * @template {HTMLElement} T
 * @param {T} element
 * @param {string} name what it is, before "Coming soon!"
 * @returns {T}
 */
function make_dummy(element, name) {
	element.classList.add("just-dummy");
	element.dataset.tooltip = `${localize(name)} - ${localize("Coming soon!")}`;
	element.addEventListener("click", () => {
		clearTimeout(tooltip_timer);
		show_tooltip(element);
	});
	return element;
}

// #region Flyouts
/** @type {{ flyout: HTMLElement, anchor: HTMLElement, on_close?: () => void } | null} */
let open_flyout = null;
/** Hears of every list that opens or closes: the phone layout (just-phone.js). @type {((is_open: boolean) => void) | null} */
let flyout_listener = null;
/** @param {typeof flyout_listener} listener */
const set_flyout_listener = (listener) => { flyout_listener = listener; };
/**
 * Holds the flyouts. WHY: they slide out from under their button (D-054), and
 * only a box around them can cut them off there while they move.
 */
const flyout_clip = el("div", "just-flyout-clip");
flyout_clip.addEventListener("animationend", (event) => {
	if (event.target === open_flyout?.flyout) {
		flyout_clip.style.clipPath = ""; // (it would cut off the shadow)
	}
});

/** @param {boolean} [at_once] without its way out */
function close_flyout(at_once = false) {
	if (!open_flyout) {
		return;
	}
	const { flyout, anchor, on_close } = open_flyout;
	open_flyout = null;
	flyout_listener?.(false);
	flyout.hidden = true;
	flyout.dispatchEvent(new Event("just-flyout-close", { bubbles: true }));
	anchor.setAttribute("aria-expanded", "false");
	anchor.classList.remove("just-open");
	if (at_once) {
		flyout.getAnimations().forEach((animation) => { animation.finish(); });
		on_close?.();
	} else if (on_close) {
		// WHY when it is gone: on_close takes the content back, and it would
		// fade out empty. (Opened again meanwhile: it still has it.)
		when_still(flyout).then(() => {
			if (open_flyout?.flyout !== flyout) {
				on_close();
			}
		});
	}
}

/**
 * Opens a popup under its button (dropdowns, collapsed toolbar groups).
 * The flyout lives outside the toolbar, whose overflow would cut it off.
 * @param {HTMLElement} anchor
 * @param {HTMLElement} flyout
 * @param {() => void} [on_close]
 * @param {boolean} [focus_first] opened from the keyboard: focus the first item
 */
function toggle_flyout(anchor, flyout, on_close, focus_first = false) {
	if (open_flyout?.flyout === flyout) {
		close_flyout();
		return;
	}
	// WHY first: a button in a folded group's list goes away with that list.
	const rect = anchor.getBoundingClientRect();
	close_flyout();
	hide_tooltip();
	if (!flyout.isConnected) {
		if (!flyout_clip.isConnected) { // (moved again, it would cut short what is leaving)
			document.body.append(flyout_clip);
		}
		flyout_clip.append(flyout);
	}
	flyout.hidden = false;
	anchor.setAttribute("aria-expanded", "true");
	anchor.classList.add("just-open");
	open_flyout = { flyout, anchor, on_close };
	flyout_listener?.(true);
	const box = flyout.getBoundingClientRect();
	let top = Math.max(4, rect.bottom + 4);
	const is_sheet = document.documentElement.classList.contains("just-phone"); // (just-phone.css gives it its place)
	const up = is_sheet || (top + box.height > innerHeight - 4 && rect.top - box.height - 4 >= 4);
	if (up) {
		top = rect.top - box.height - 4;
	} else {
		top = Math.max(4, Math.min(top, innerHeight - box.height - 4)); // (a low window: over its button)
	}
	const left = Math.min(Math.max(4, rect.left), innerWidth - box.width - 4);
	flyout.style.left = is_sheet ? "" : `${left}px`;
	flyout.style.top = is_sheet ? "" : `${top}px`;
	flyout.classList.toggle("just-flyout-up", up);
	flyout_clip.style.clipPath = !animations_on() ? "" :
		is_sheet ? "inset(0)" : up ? `inset(0 0 ${innerHeight - top - box.height}px)` : `inset(${top}px 0 0)`;
	if (focus_first) {
		/** @type {HTMLButtonElement | null} */ (flyout.querySelector("button:not(:disabled)"))?.focus({ preventScroll: true });
	}
}

/**
 * @param {string} [class_name]
 * @returns {HTMLDivElement}
 */
function make_flyout(class_name = "") {
	const flyout = el("div", `just-flyout ${class_name}`.trim());
	flyout.hidden = true;
	return flyout;
}

document.addEventListener("pointerdown", (event) => {
	if (open_flyout && event.target instanceof Node &&
		!open_flyout.flyout.contains(event.target) && !open_flyout.anchor.contains(event.target)) {
		close_flyout();
	}
}, true);
document.addEventListener("keydown", (event) => {
	if (event.key === "Escape" && open_flyout) {
		const { flyout, anchor } = open_flyout;
		const from_list = flyout.contains(document.activeElement); // (else it was opened with the mouse)
		close_flyout();
		if (from_list) {
			(anchor.querySelector("button") ?? anchor).focus(); // (the font and size lists hang on their whole field)
		}
		event.stopPropagation();
		event.preventDefault(); // (or the browser closes the window under it too)
	}
}, true);
window.addEventListener("blur", () => { close_flyout(); });
// WHY at once: a folded group may unfold now, and needs its controls back before
// the toolbar is laid out (D-056).
window.addEventListener("resize", () => { close_flyout(true); });

/**
 * A button that opens a flyout (dropdown).
 * @param {HTMLElement} anchor
 * @param {HTMLElement} flyout
 */
function attach_flyout(anchor, flyout) {
	anchor.setAttribute("aria-haspopup", "true");
	anchor.setAttribute("aria-expanded", "false");
	// event.detail is 0 for a click made with Enter or Space.
	anchor.addEventListener("click", (event) => toggle_flyout(anchor, flyout, undefined, event.detail === 0));
}

/**
 * A row in a dropdown list.
 * @param {object} options
 * @param {string} [options.label] in English
 * @param {string} [options.name] instead of a label, shown as it is: a font
 * @param {string} [options.icon]
 * @param {string} [options.shortcut]
 * @param {Node} [options.preview] e.g. a brush stroke; such lists have no icons (D-059)
 * @param {() => void} [options.action] closes the flyout first
 * @returns {HTMLButtonElement}
 */
function flyout_item({ label, name = localize(label), icon: icon_id, shortcut, preview, action }) {
	const item = el("button", "just-flyout-item");
	item.type = "button";
	if (icon_id) {
		item.append(icon(icon_id));
	} else if (!preview) {
		item.append(el("span", "just-icon-space"));
	}
	item.append(el("span", "just-flyout-label", [name]));
	if (shortcut) {
		item.append(el("span", "just-flyout-shortcut", [shortcut]));
	}
	if (preview) {
		item.classList.add("just-with-preview");
		item.append(preview);
	}
	if (action) {
		item.addEventListener("click", () => {
			close_flyout();
			action();
		});
	}
	return item;
}
// #endregion

export { LOCALE, animations_on, attach_flyout, button, close_flyout, el, flyout_item, hide_tooltip, icon, is_control, leave, load_styles, make_dummy, make_flyout, make_toggle_card, make_unsaved_card, radios, read_option, set_animations, set_animations_active, set_flyout_listener, set_icon, show_tooltip, svg_el, toggle_flyout, use_part, write_option, when_still };
