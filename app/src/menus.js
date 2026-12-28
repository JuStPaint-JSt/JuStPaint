// @ts-check
/* global AccessKeys */
// Shortcuts in menus, for both UI families. The menus themselves: win98-menus.js, just/just-menus.js.

// WHY (D-032): in an installed app window Chromium reserves no shortcuts
// (BrowserCommandController::IsReservedCommandOrKey: "In Apps mode, no keys
// are reserved"), so Ctrl+N, Ctrl+W, Ctrl+PgUp... reach the page, and the
// menus can show the real Windows 98 shortcuts. In a
// browser tab they would open/close tabs, so the fallbacks stay there.
// Checked live: Chromium can move an open page between a tab and the app
// window without reloading it ("Open in ..."); app.js then updates the labels.
const app_window_query = matchMedia("(display-mode: standalone)");
const is_app_window = () => app_window_query.matches;

/**
 * A shortcut the browser takes in a tab but leaves to the page in an app window.
 * @param {string} app_label
 * @param {string} tab_label "" for no shortcut
 */
function window_shortcut(app_label, tab_label) {
	return {
		...shortcut(is_app_window() ? app_label : tab_label),
		window_shortcuts: { app: app_label, tab: tab_label },
	};
}

/**
 * @param {OSGUIMenuFragment[]} menu_items
 * @param {HTMLElement} menu_element
 * @yields {[OSGUIMenuItem, HTMLElement]}
 * @returns {Generator<[OSGUIMenuItem, HTMLElement], void, void>}
 */
function* traverse_menu(menu_items, menu_element) {
	// Traverse menu data and elements in tandem, yielding pairs of menu item specifications and elements.
	// This approach handles identically named menu items in separate menus,
	// as is the case with "File > Manage Storage" and "Edit > History", both present in the Extras menu,
	// but also in the other menus for discoverability.
	// However, it doesn't handle identically named menu items in the same menu,
	// as it still matches up items within the menu using aria-label.

	// Menu structure:
	// - Menu popups are not descendants of the menu bar or other menu popups; they are always direct children of the body.
	// - Menu items that open submenus have "aria-controls" pointing to the ID of the submenu.
	// - (Menu popups also have "data-semantic-parent" pointing to the ID of the menu item that opens them.)
	// - `submenu` is an array, but the top level (menu bar) is represented as an object, which is a bit awkward.
	//   However, this function doesn't deal with the top level.

	const menu_item_elements = /** @type {HTMLElement[]} */([...menu_element.querySelectorAll(".menu-item")]);
	for (const menu_item of menu_items) {
		if (typeof menu_item !== "object" || !("label" in menu_item)) {
			continue;
		}
		const aria_label = AccessKeys.toText(menu_item.label);
		const menu_item_element = menu_item_elements.filter((el) =>
			el.getAttribute("aria-label") === aria_label
		)[0];
		if (!menu_item_element) {
			console.warn("Couldn't find menu item", menu_item, "with aria-label", aria_label);
			continue;
		}
		yield [menu_item, menu_item_element];
		if (Array.isArray(menu_item.submenu)) { // (not one that is made each time it opens)
			yield* traverse_menu(menu_item.submenu, document.getElementById(menu_item_element.getAttribute("aria-controls")));
		}
		// if (menu_item.radioItems) {
		// 	yield* traverse_menu(menu_item.radioItems, menu_element);
		// }
	}
}

/**
 * Keeps the labels of `window_shortcut` items right when Chromium moves the
 * open page between a browser tab and the app window without reloading it
 * ("Open in Brave" / "Open in JuStPaint"): Ctrl+W shown in a tab would close
 * the tab (D-032).
 * @param {MenuBar} menu_bar
 * @param {OSGUITopLevelMenus} top_level_menus the menus the bar was made from
 */
function follow_window_shortcuts(menu_bar, top_level_menus) {
	app_window_query.addEventListener("change", () => {
		const menu_buttons = menu_bar.element.querySelectorAll(".menu-button");
		Object.keys(top_level_menus).forEach((menu_key, index) => {
			const menu_popup = document.getElementById(menu_buttons[index].getAttribute("aria-controls"));
			for (const [menu_item, menu_item_element] of traverse_menu(top_level_menus[menu_key], menu_popup)) {
				if (!menu_item.window_shortcuts) {
					continue;
				}
				const { app, tab } = menu_item.window_shortcuts;
				const { shortcutLabel = "", ariaKeyShortcuts = "" } = shortcut(is_app_window() ? app : tab);
				menu_item_element.querySelector(".menu-item-shortcut").textContent = shortcutLabel;
				menu_item_element.setAttribute("aria-keyshortcuts", ariaKeyShortcuts);
			}
		});
	});
}

export { app_window_query, follow_window_shortcuts, is_app_window, shortcut, traverse_menu, window_shortcut };

/**
 * Expands a shortcut label into an object with the label and a corresponding ARIA key shortcuts value.
 * Could handle "CtrlOrCmd" like Electron does, here, or just treat "Ctrl" as control or command.
 * Of course it would be more ergonomic if OS-GUI.js handled this sort of thing,
 * and I have thought about rewriting the OS-GUI API to mimic Electron's.
 * @param {string} shortcutLabel
 * @returns {{shortcutLabel?: string, ariaKeyShortcuts?: string}}
 */
function shortcut(shortcutLabel) {
	if (!shortcutLabel) return {};
	// ARIA wants the KeyboardEvent.key names.
	const ariaKeyShortcuts = shortcutLabel.replace(/Ctrl/g, "Control").replace(/\bDel\b/, "Delete").replace(/\bPgUp\b/, "PageUp").replace(/\bPgDn\b/, "PageDown");
	return {
		shortcutLabel,
		ariaKeyShortcuts,
	};
}
