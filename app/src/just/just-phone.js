// @ts-check
/* global main_ctx, selected_colors, selected_tool, selection, shift_lock:writable, text_tool_font, update_fill_and_stroke_colors_and_lineWidth */
// Just on a phone (D-090): the same controls in other places. The toolbar is one row for the thumb,
// over it a row of options for the tool in use, and the lists open as sheets over both. Loaded only
// on a phone, with its styles.
import { crop_to_selection, delete_selection, edit_copy, edit_cut, edit_paste, image_invert_colors, select_all, update_helper_layer } from "../functions.js";
import { $G, debounce } from "../helpers.js";
import { TOOL_FREE_FORM_SELECT, TOOL_POLYGON, TOOL_SELECT, TOOL_TEXT } from "../tools.js";
import { SHAPE_TOOLS } from "./just-toolbar.js";
import { button, close_flyout, el, hide_tooltip, set_flyout_listener } from "./just-ui.js";

const styles = el("link");
styles.rel = "stylesheet";
styles.href = "styles/themes/just-phone.css";
// (Before the interface is built: it is measured then.)
await new Promise((done) => {
	styles.onload = styles.onerror = done;
	document.head.append(styles);
});

/**
 * Lets Android's Back close something that is open, instead of leaving the app.
 * @param {() => void} close
 */
function make_back_key(close) {
	/** @type {{ destroy: () => void, onclose: (() => void) | null } | null} */
	let watcher = null;
	return (/** @type {boolean} */ is_open) => {
		watcher?.destroy();
		watcher = null;
		if (is_open && "CloseWatcher" in window) {
			// @ts-ignore (not in TypeScript's list yet)
			watcher = new window.CloseWatcher();
			watcher.onclose = () => {
				watcher = null;
				close();
			};
		}
	};
}

/** @param {boolean} on */
function set_shift_lock(on) {
	shift_lock = on;
	$G.trigger("option-changed");
}
/** A polygon or a curve whose points are still being set. @param {boolean} is_wanted */
function end_points(is_wanted) {
	const tool = selected_tool;
	if (is_wanted) {
		update_fill_and_stroke_colors_and_lineWidth(tool, tool.right_button); // (they may be another tool's meanwhile)
		tool.complete(main_ctx, true);
	} else {
		tool.cancel();
	}
	update_helper_layer();
	$G.trigger("option-changed");
}

/**
 * @param {object} parts of the Just chrome
 * @param {HTMLElement} parts.page the app's vertical box
 * @param {HTMLElement} parts.toolbar
 * @param {HTMLElement} parts.side the sliders
 * @param {HTMLElement} parts.text_bar
 * @param {HTMLElement} parts.status_bar
 * @param {HTMLElement} parts.news_button
 * @param {HTMLElement} parts.settings
 */
function make_phone_layout({ page, toolbar, side, text_bar, status_bar, news_button, settings }) {
	close_flyout(true); // (a folded group gets its controls back)
	/** @param {Parameters<typeof button>[0]} options */
	const action = (options) => button({ ...options, class_name: "just-big" });
	const for_selection = [
		action({ icon: "crop", tooltip: "Crop", action: () => { crop_to_selection(); } }),
		action({ icon: "cut", tooltip: "Cut", action: () => { edit_cut(true); } }),
		action({ icon: "copy", tooltip: "Copy", action: () => { edit_copy(true); } }),
		action({ icon: "delete", tooltip: "Delete", action: () => { delete_selection(); } }),
	];
	const actions = el("div", "just-phone-actions", [
		...for_selection,
		action({ icon: "paste", tooltip: "Paste", action: () => { edit_paste(true); } }),
		action({ icon: "select-all", tooltip: "Select all", action: () => { select_all(); } }),
	]);
	const options = el("div", "jspaint-just just-phone-options", [actions]);
	// Beside the size of a shape: what a keyboard does on a computer (D-093).
	const straight = action({ icon: "link", tooltip: "Straight lines, squares and circles", action: () => { set_shift_lock(!shift_lock); } });
	const cancel_points = action({ icon: "exit", tooltip: "Cancel", action: () => { end_points(false); } });
	const finish_points = action({ icon: "done", tooltip: "Finish", action: () => { end_points(true); } });
	const for_points = el("div", "just-phone-points", [cancel_points, finish_points]);
	const invert = action({ icon: "invert-colors", tooltip: "Invert color", action: () => { image_invert_colors(); } }); // (else in the canvas's menu)
	const image_body = toolbar.querySelector(".just-group-image .just-group-body");
	const back_from_settings = make_back_key(() => { /** @type {HTMLElement} */ (settings.querySelector("button")).click(); });

	/** What moves, and where to; a comment keeps its place meanwhile. */
	const moves = /** @type {[HTMLElement, HTMLElement][]} */ ([
		[side, options],
		[toolbar.querySelector(".just-shape-styles"), side],
		[text_bar, options],
		[status_bar, options],
		[options, page],
		[toolbar, page],
		[news_button, settings.querySelector(".just-settings-header")],
	]).map(([part, place]) => ({ part, place, mark: new Comment() }));
	let is_on = false;
	let has_been_on = false;

	// #region The buttons of the groups
	const [tools, shapes, colors] = ["tools", "shapes", "colors"].map((name) => {
		const group = toolbar.querySelector(`.just-group-${name}`);
		return {
			body: group.querySelector(".just-group-body"), // (it moves into the sheet)
			fold: group.querySelector(".just-group-collapsed"),
			own_icon: group.querySelector(".just-group-collapsed .just-icon"),
		};
	});
	const both_colors = el("span", "just-phone-colors", [el("span", "just-swatch"), el("span", "just-swatch")]);
	/** The button of the tool each group shows. @type {Map<object, Element | null>} */
	const shown = new Map();
	const show_tools = () => {
		for (const group of [tools, shapes]) {
			const in_use = group.body.querySelector("[aria-pressed='true']");
			if (shown.get(group) !== in_use) { // (the browser builds an icon anew every time)
				shown.set(group, in_use);
				group.fold.firstElementChild.replaceWith(in_use ? in_use.querySelector("svg").cloneNode(true) : group.own_icon);
				group.fold.setAttribute("aria-pressed", String(!!in_use));
			}
		}
		["background", "foreground"].forEach((slot, i) => {
			const color = selected_colors[slot];
			/** @type {HTMLElement} */ (both_colors.children[i]).style.background = typeof color === "string" ? color : "";
		});
	};
	// #endregion

	// A sheet closes after a choice: it covers the picture. (Not the lists of a group, nor Color 1 and 2, which wait for a color.)
	document.addEventListener("click", (event) => {
		if (is_on && /** @type {Element} */ (event.target).closest?.(".just-group-flyout .just-button:not([aria-haspopup], .just-color-slot)")) {
			close_flyout();
		}
	});
	// A polygon or a curve gets its points one by one, and no event tells of them.
	$G.on("pointerup", () => { setTimeout(update); });
	// (The value of a slider is shown while a mouse rests on it.)
	document.addEventListener("pointerup", ({ target, pointerType }) => {
		if (pointerType !== "mouse" && target instanceof HTMLInputElement) {
			setTimeout(hide_tooltip);
		}
	});
	// Android's Back closes a menu or a window first.
	const back_from_menu = make_back_key(() => { window.dispatchEvent(new PointerEvent("pointerdown")); });
	const menus = document.querySelector(".just-menu-row .menus");
	new MutationObserver(() => {
		back_from_menu(is_on && Boolean(menus.querySelector("[aria-expanded='true']")));
	}).observe(menus, { subtree: true, attributeFilter: ["aria-expanded"] });
	new MutationObserver((changes) => {
		for (const node of is_on ? changes.flatMap(({ addedNodes }) => [...addedNodes]) : []) {
			const $w = /** @type {{ $window?: OSGUI$Window }} */ (node).$window;
			if ($w && !$w.hasClass("tool-window")) {
				const back_from_window = make_back_key(() => { $w.close(); });
				back_from_window(true);
				$w.on("closed", () => { back_from_window(false); });
			}
		}
	}).observe(document.body, { childList: true });
	// WHY: a tap beside a sheet closes it when the finger comes down. When it goes up the sheet is gone, and the
	// click would press what was under it, e.g. Delete.
	document.addEventListener("touchend", (event) => {
		if (event.cancelable && /** @type {Element} */ (event.target).classList?.contains("just-flyout-clip")) {
			event.preventDefault();
		}
	}, { passive: false });

	const update = () => {
		if (!is_on) {
			return;
		}
		show_tools();
		for (const b of for_selection) {
			b.disabled = !selection;
		}
		const { id } = selected_tool;
		if (!SHAPE_TOOLS.includes(id)) {
			shift_lock = false; // (its button is gone, and Fill would change the color everywhere)
		}
		straight.disabled = id === TOOL_POLYGON; // (as with Shift: nothing there)
		side.toggleAttribute("data-shape", SHAPE_TOOLS.includes(id));
		side.toggleAttribute("data-unfinished", Boolean(selected_tool.points?.length));
		finish_points.disabled = id !== TOOL_POLYGON || selected_tool.points.length < 3;
		straight.setAttribute("aria-pressed", String(shift_lock));
		options.dataset.shows = !text_bar.hidden || id === TOOL_TEXT ? "text" : id === TOOL_SELECT || id === TOOL_FREE_FORM_SELECT ? "actions" : side.hidden ? "zoom" : "sliders";
	};

	/**
	 * WHY: Brave on Android, with its address bar at the bottom, gives a page whose address was typed 15 px too many, the
	 * strip for the phone's gestures: the toolbar stood partly under the bar until the phone was turned. All that a page
	 * can measure says the same, so it cannot know. This makes the browser count again, once the keyboard is gone.
	 */
	const recount_height = debounce(() => {
		const keyboard = /** @type {{ virtualKeyboard?: { overlaysContent: boolean } }} */ (navigator).virtualKeyboard;
		const field = /** @type {HTMLElement} */ (document.activeElement);
		if (is_on && keyboard && !field?.isContentEditable && !field?.matches("input, textarea")) {
			keyboard.overlaysContent = true;
			keyboard.overlaysContent = false;
		}
	}, 300);
	window.addEventListener("resize", recount_height);

	return {
		update,
		back_from_settings,
		/** @param {boolean} on */
		show(on) {
			if (on === is_on) {
				return;
			}
			is_on = on;
			close_flyout(true); // (a group gets its controls back before it moves)
			document.documentElement.classList.toggle("just-phone", on);
			for (const { part, place, mark } of moves) {
				if (on) {
					part.replaceWith(mark);
					place.append(part);
				} else if (mark.isConnected) {
					mark.replaceWith(part);
				} else {
					part.remove(); // (the row of options: only here)
				}
			}
			if (on) {
				colors.fold.firstElementChild.replaceWith(both_colors);
				side.append(straight, for_points);
				image_body.append(invert);
				if (!has_been_on && text_tool_font.size === 12) {
					text_tool_font.size = 36; // (the picture shows at about 50 %)
				}
				has_been_on = true;
				update();
				recount_height();
			} else {
				set_shift_lock(false);
				for (const part of [straight, for_points, invert]) {
					part.remove();
				}
				shown.clear();
				for (const { fold, own_icon } of [tools, shapes, colors]) {
					fold.firstElementChild.replaceWith(own_icon);
					fold.removeAttribute("aria-pressed");
				}
			}
			set_flyout_listener(on ? make_back_key(close_flyout) : null);
		},
	};
}

export { make_phone_layout };
