// @ts-check
/* global MenuBar:writable */
/* global AccessKeys, localize */
// The Windows 98 Paint chrome (D-031): menu bar, Tool Box, Color Box and
// status bar of the four upstream themes. Moved out of app.js unchanged
// (D-036) so that it is built only when a Win98-family theme is in use; the
// engine (canvas, tools, history, files) stays in app.js and talks to the
// chrome through events ("selected-tools-changed", "palette-changed").
import { $ColorBox } from "./$ColorBox.js";
import { $ToolBox } from "./$ToolBox.js";
import { $this_version_news, show_news } from "./functions.js";
import { $G, E } from "./helpers.js";
import { app_window_query, is_app_window, menus, shortcut } from "./menus.js";
import { tools } from "./tools.js";

/**
 * Builds the Win98 chrome into the app layout.
 * @param {object} parts
 * @param {JQuery<HTMLDivElement>} parts.$V the app's vertical layout box
 * @param {JQuery<HTMLDivElement>} parts.$status_position shared status field
 * @param {JQuery<HTMLDivElement>} parts.$status_size shared status field
 * @param {(element: JQuery) => void} parts.prevent_selection
 * @returns {UIChrome}
 */
function build_win98_chrome({ $V, $status_position, $status_size, prevent_selection }) {
	// #region Status Bar
	const $status_area = $(E("div")).addClass("status-area").appendTo($V);
	window.$status_area = $status_area;
	const $status_text = /** @type {JQuery<HTMLDivElement> & {default: ()=> void}} */($(E("div")).addClass("status-text status-field inset-shallow").appendTo($status_area));
	window.$status_text = $status_text;
	// The position and size fields are shared with the Just UI (app.js owns
	// them); set_active() puts them back here.
	$status_area.append($status_position, $status_size);

	// #region News Indicator
	const news_seen_key = "jspaint latest news seen";
	const latest_news_datetime = $this_version_news.find("time").attr("datetime");
	const $news_indicator = $(`
		<a class="news-indicator" href="#project-news">
			<img src="images/new.gif" width="40" height="16" alt=""/>
			<span>
				<b>First version</b>
			</span>
			<!--<span class="marquee" dir="ltr" style="--text-width: 44ch; --animation-duration: 3s;">
				<span>
					<b>Cool new things</b> — One thing! Another thing! Something else!
				</span>
			</span>
			<span>
				<b>Just One Thing</b>
			</span>-->
		</a>
	`);
	$news_indicator.on("click auxclick", (event) => {
		event.preventDefault();
		show_news();
		$news_indicator.remove();
		try {
			localStorage[news_seen_key] = latest_news_datetime;
		} catch (_error) { /* ignore */ }
	});
	let news_seen;
	let local_storage_unavailable;
	try {
		news_seen = localStorage[news_seen_key];
	} catch (_error) {
		local_storage_unavailable = true;
	}
	const day = 24 * 60 * 60 * 1000;
	const news_period_if_can_dismiss = 15 * day;
	const news_period_if_cannot_dismiss = 5 * day;
	const news_period = local_storage_unavailable ? news_period_if_cannot_dismiss : news_period_if_can_dismiss;
	if (Date.now() < Date.parse(latest_news_datetime) + news_period && news_seen !== latest_news_datetime) {
		$status_area.append($news_indicator);
	}
	// #endregion

	$status_text.default = () => {
		// WHY empty: the MS Paint default pointed to Help Topics, removed in D-025.
		$status_text.text("");
	};
	$status_text.default();

	// #endregion

	// #region Menu Bar
	let menu_bar_outside_frame = false;
	if (frameElement) {
		try {
			if (parent.MenuBar) {
				// @ts-ignore
				MenuBar = parent.MenuBar;
				menu_bar_outside_frame = true;
			}
		} catch (_error) { /* ignore */ }
	}
	const menu_bar = MenuBar(menus);
	window.menu_bar = menu_bar;
	if (menu_bar_outside_frame) {
		$(menu_bar.element).insertBefore(frameElement);
	} else {
		$(menu_bar.element).prependTo($V);
	}

	$(menu_bar.element).on("info", (event) => {
		// @ts-ignore
		$status_text.text(event.detail?.description ?? "");
	});
	$(menu_bar.element).on("default-info", () => {
		$status_text.default();
	});

	// Extras menu emoji icons
	// (OS-GUI.js doesn't support icons yet but I wanted to spruce it up a bit.)
	// Originally I defined the emoji as part of the label, which worked well for a while.
	// Now I'm rendering the emoji as pseudo elements.
	// - It allows for matching on the menu item text exactly, without including emoji in my tests,
	//   which will hopefully be replaced with custom icons in the future.
	// - It makes it easier to replace the emoji with custom icons in the future.
	// - It hides the emoji from `aria-label`, for screen reader users.
	// - It makes the menu data cleaner.
	// - It allows aligning the emoji nicely, even when some don't show as emoji, depending on the platform.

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
			if (menu_item.submenu) {
				yield* traverse_menu(menu_item.submenu, menu_document.getElementById(menu_item_element.getAttribute("aria-controls")));
			}
			// if (menu_item.radioItems) {
			// 	yield* traverse_menu(menu_item.radioItems, menu_element);
			// }
		}
	}

	const menu_document = menu_bar.element.ownerDocument;
	// WHY: the menus key (and the button class) is the localized label, so it is
	// not "E&xtras" once Extras is translated (D-024 Amendment). Buttons follow
	// the key order.
	const extras_menu_key = localize("E&xtras");
	const extras_menu_button = menu_bar.element.querySelectorAll(".menu-button")[Object.keys(menus).indexOf(extras_menu_key)];
	const extras_menu_popup = menu_document.getElementById(extras_menu_button.getAttribute("aria-controls"));

	let emoji_css = `
		.menu-item .menu-item-label::before {
			display: inline-block;
			width: 1.8em;
			margin-right: 0.2em;
			text-align: center;
		}
	`;
	for (const [menu_item, menu_item_element] of traverse_menu(menus[extras_menu_key], extras_menu_popup)) {
		if (menu_item.emoji_icon) {
			emoji_css += `
				#${menu_item_element.id} .menu-item-label::before {
					content: "${menu_item.emoji_icon}";
				}
			`;
		}
	}
	$("<style>").text(emoji_css).appendTo(menu_document.head);

	// WHY (D-032): Chromium can move an open page between a browser tab and the
	// app window without reloading it ("Open in Brave" / "Open in JuStPaint"), so
	// the shortcut labels follow; Ctrl+W shown in a tab would close the tab.
	app_window_query.addEventListener("change", () => {
		const menu_buttons = menu_bar.element.querySelectorAll(".menu-button");
		Object.keys(menus).forEach((menu_key, index) => {
			const menu_popup = menu_document.getElementById(menu_buttons[index].getAttribute("aria-controls"));
			for (const [menu_item, menu_item_element] of traverse_menu(menus[menu_key], menu_popup)) {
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

	// #endregion

	const $toolbox = $ToolBox(tools);
	window.$toolbox = $toolbox;

	const $colorbox = $ColorBox();
	window.$colorbox = $colorbox;

	prevent_selection($toolbox);
	prevent_selection($colorbox);

	$G.on("selected-tools-changed", () => {
		$toolbox.update_selected_tool();
	});
	$G.on("palette-changed", () => {
		$colorbox.rebuild_palette();
	});

	// WHY a class and not .hide(): View > Tool Box / Color Box / Status Bar
	// hide these with inline styles; the user's choice must survive a switch
	// to the Just UI and back. A docked-out box lives in its own window.
	const chrome_elements = () => [menu_bar.element, $status_area[0], $toolbox[0], $colorbox[0]]
		.map((element) => element.closest(".window") ?? element);

	// Built visible: the first set_active(true) has nothing to do.
	let is_active = true;
	return {
		set_active(active) {
			if (active === is_active) {
				return;
			}
			is_active = active;
			for (const element of chrome_elements()) {
				element.classList.toggle("ui-family-hidden", !active);
			}
			// WHY setKeyboardScope: the menu bar listens for Alt+<access key>
			// on the whole window; a hidden menu bar must not open its menus.
			if (active) {
				menu_bar.setKeyboardScope(window);
				$status_text.after($status_position, $status_size);
				// Tools and colors may have changed while the other UI was in use.
				$toolbox.update_selected_tool();
				$colorbox.rebuild_palette();
			} else {
				menu_bar.closeMenus();
				menu_bar.setKeyboardScope();
			}
		},
	};
}

export { build_win98_chrome };
