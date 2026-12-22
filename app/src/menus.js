// @ts-check
/* global tool_transparent_mode:writable, palette:writable, show_font_box:writable */
/* global AccessKeys, $canvas_area, $colorbox, $status_area, $toolbox, available_languages, get_iso_language_name, get_language, get_language_emoji, get_language_endonym, localize, magnification, main_canvas, menu_bar, MENU_DIVIDER, redos, selection, set_language, show_grid, show_thumbnail, systemHooks, textbox, undos */
// import { available_languages, get_iso_language_name, get_language, get_language_emoji, get_language_endonym, localize, set_language } from "./app-localization.js";
import { OnCanvasTextBox } from "./OnCanvasTextBox.js";
import { palette_formats } from "./file-format-data.js";
import { are_you_sure, choose_file_to_paste, clear, delete_selection, edit_copy, edit_cut, edit_paste, file_new, file_open, file_print, file_save, file_save_as, image_attributes, image_flip_and_rotate, image_invert_colors, image_stretch_and_skew, redo, sanity_check_blob, save_selection_to_file, select_all, set_magnification, show_about_paint, show_custom_zoom_window, show_document_history, show_file_format_errors, show_news, toggle_grid, toggle_thumbnail, undo, view_bitmap } from "./functions.js";
import { $G, get_rgba_from_color, load_script } from "./helpers.js";
import { manage_storage } from "./manage-storage.js";
import { SYSTEM_THEME, get_theme_choice, is_theme_available, set_theme } from "./theme.js";

const looksLikeChrome = !!(window.chrome && (window.chrome.loadTimes || window.chrome.csi));
// NOTE: Microsoft Edge includes window.chrome.app
// (also this browser detection logic could likely use some more nuance)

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
		if (menu_item.submenu) {
			yield* traverse_menu(menu_item.submenu, menu_element.ownerDocument.getElementById(menu_item_element.getAttribute("aria-controls")));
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
	const menu_document = menu_bar.element.ownerDocument;
	app_window_query.addEventListener("change", () => {
		const menu_buttons = menu_bar.element.querySelectorAll(".menu-button");
		Object.keys(top_level_menus).forEach((menu_key, index) => {
			const menu_popup = menu_document.getElementById(menu_buttons[index].getAttribute("aria-controls"));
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

/** @type {OSGUITopLevelMenus} */
const menus = {
	[localize("&File")]: [
		{
			label: localize("&New"),
			...window_shortcut("Ctrl+N", "Ctrl+Alt+N"), // Ctrl+N opens a new browser window
			action: () => { file_new(); },
			description: localize("Creates a new document."),
		},
		{
			label: localize("&Open"),
			...shortcut("Ctrl+O"),
			action: () => { file_open(); },
			description: localize("Opens an existing document."),
		},
		{
			label: localize("&Save"),
			...shortcut("Ctrl+S"),
			action: () => { file_save(); },
			description: localize("Saves the active document."),
		},
		{
			label: localize("Save &As"),
			// in mspaint, no shortcut is listed; it supports F12 (but in a browser that opens the dev tools)
			// it doesn't support Ctrl+Shift+S but that's a good & common modern shortcut
			...shortcut("Ctrl+Shift+S"),
			action: () => { file_save_as(); },
			description: localize("Saves the active document with a new name."),
		},
		MENU_DIVIDER,
		{
			label: localize("Manage Storage"),
			action: () => { manage_storage(); },
			description: localize("Manages storage of previously created or opened pictures."),
		},
		MENU_DIVIDER,
		{
			label: localize("Print Pre&view"),
			action: () => {
				file_print();
			},
			description: localize("Prints the active document and sets printing options."),
			//description: localize("Displays full pages."),
		},
		{
			label: localize("Page Se&tup"),
			action: () => {
				file_print();
			},
			description: localize("Prints the active document and sets printing options."),
			//description: localize("Changes the page layout."),
		},
		{
			label: localize("&Print"),
			...shortcut("Ctrl+P"), // relies on browser's print shortcut being Ctrl+P
			action: () => {
				file_print();
			},
			description: localize("Prints the active document and sets printing options."),
		},
		MENU_DIVIDER,
		{
			label: localize("Set As &Wallpaper (Tiled)"),
			action: () => { systemHooks.setWallpaperTiled(main_canvas); },
			description: localize("Tiles this bitmap as the desktop background."),
		},
		{
			label: localize("Set As Wallpaper (&Centered)"), // in mspaint it's Wa&llpaper
			action: () => { systemHooks.setWallpaperCentered(main_canvas); },
			description: localize("Centers this bitmap as the desktop background."),
		},
		MENU_DIVIDER,
		{
			label: localize("Recent File"),
			enabled: false, // @TODO for desktop app
			description: localize(""),
		},
		MENU_DIVIDER,
		{
			label: localize("E&xit"),
			...window_shortcut("Alt+F4", ""), // Alt+F4 closes the browser window (in most window managers)
			action: () => {
				are_you_sure(() => {
					// D-023 Q5: no redirect to an external site (upstream went to 98.js.org).
					// Browsers allow window.close() only for a window opened by script or
					// with a single history entry, e.g. a fresh installed PWA window.
					// Otherwise the browser refuses (console warning) and nothing happens.
					window.close();
				});
			},
			description: localize("Quits Paint."),
		},
	],
	[localize("&Edit")]: [
		{
			label: localize("&Undo"),
			...shortcut("Ctrl+Z"),
			enabled: () => undos.length >= 1,
			action: () => { undo(); },
			description: localize("Undoes the last action."),
		},
		{
			label: localize("&Repeat"),
			...shortcut("F4"), // also supported: Ctrl+Shift+Z, Ctrl+Y
			enabled: () => redos.length >= 1,
			action: () => { redo(); },
			description: localize("Redoes the previously undone action."),
		},
		{
			label: localize("&History"),
			...shortcut("Ctrl+Shift+Y"),
			action: () => { show_document_history(); },
			description: localize("Shows the document history and lets you navigate to states not accessible with Undo or Repeat."),
		},
		MENU_DIVIDER,
		{
			label: localize("Cu&t"),
			...shortcut("Ctrl+X"),
			enabled: () =>
				// @TODO: support cutting text with this menu item as well (e.g. for the text tool)
				!!selection,
			action: () => {
				edit_cut(true);
			},
			description: localize("Cuts the selection and puts it on the Clipboard."),
		},
		{
			label: localize("&Copy"),
			...shortcut("Ctrl+C"),
			enabled: () =>
				// @TODO: support copying text with this menu item as well (e.g. for the text tool)
				!!selection,
			action: () => {
				edit_copy(true);
			},
			description: localize("Copies the selection and puts it on the Clipboard."),
		},
		{
			label: localize("&Paste"),
			...shortcut("Ctrl+V"),
			enabled: () =>
				// @TODO: disable if nothing in clipboard or wrong type (if we can access that)
				true,
			action: () => {
				edit_paste(true);
			},
			description: localize("Inserts the contents of the Clipboard."),
		},
		{
			label: localize("C&lear Selection"),
			...shortcut("Del"),
			enabled: () => !!selection,
			action: () => { delete_selection(); },
			description: localize("Deletes the selection."),
		},
		{
			label: localize("Select &All"),
			...shortcut("Ctrl+A"),
			action: () => { select_all(); },
			description: localize("Selects everything."),
		},
		MENU_DIVIDER,
		{
			label: `${localize("C&opy To")}...`,
			enabled: () => !!selection,
			action: () => { save_selection_to_file(); },
			description: localize("Copies the selection to a file."),
		},
		{
			label: `${localize("Paste &From")}...`,
			action: () => { choose_file_to_paste(); },
			description: localize("Pastes a file into the selection."),
		},
	],
	[localize("&View")]: [
		{
			label: localize("&Tool Box"),
			...window_shortcut("Ctrl+T", ""), // Ctrl+T opens a new browser tab, Ctrl+Alt+T opens a Terminal in Ubuntu, and Ctrl+Shift+Alt+T feels silly.
			checkbox: {
				toggle: () => {
					$toolbox.toggle();
				},
				check: () => $toolbox.is(":visible"),
			},
			description: localize("Shows or hides the tool box."),
		},
		{
			label: localize("&Color Box"),
			...shortcut("Ctrl+L"), // focuses browser address bar, but Firefox and Chrome both allow overriding the default behavior
			checkbox: {
				toggle: () => {
					$colorbox.toggle();
				},
				check: () => $colorbox.is(":visible"),
			},
			description: localize("Shows or hides the color box."),
		},
		{
			label: localize("&Status Bar"),
			checkbox: {
				toggle: () => {
					$status_area.toggle();
				},
				check: () => $status_area.is(":visible"),
			},
			description: localize("Shows or hides the status bar."),
		},
		{
			label: localize("T&ext Toolbar"),
			enabled: () => !!textbox,
			checkbox: {
				toggle: () => {
					show_font_box = !show_font_box;
					// Without converting `textbox` to boolean, toggle() would be treated as the no-arguments version when `textbox` is null.
					OnCanvasTextBox.$fontbox?.toggle(!!textbox && show_font_box);
				},
				check: () => show_font_box,
			},
			description: localize("Shows or hides the text toolbar."),
		},
		MENU_DIVIDER,
		{
			label: localize("&Zoom"),
			submenu: [
				{
					label: localize("&Normal Size"),
					...window_shortcut("Ctrl+PgUp", ""), // Ctrl+PageUp cycles thru browser tabs in Chrome & Firefox; can be overridden in Chrome in fullscreen only
					description: localize("Zooms the picture to 100%."),
					enabled: () => magnification !== 1,
					action: () => {
						set_magnification(1);
					},
				},
				{
					label: localize("&Large Size"),
					...window_shortcut("Ctrl+PgDn", ""), // Ctrl+PageDown cycles thru browser tabs in Chrome & Firefox; can be overridden in Chrome in fullscreen only
					description: localize("Zooms the picture to 400%."),
					enabled: () => magnification !== 4,
					action: () => {
						set_magnification(4);
					},
				},
				{
					label: localize("Zoom To &Window"),
					description: localize("Zooms the picture to fit within the view."),
					action: () => {
						const rect = $canvas_area[0].getBoundingClientRect();
						const margin = 30; // leave a margin so scrollbars won't appear
						let mag = Math.min(
							(rect.width - margin) / main_canvas.width,
							(rect.height - margin) / main_canvas.height,
						);
						// round to an integer percent for the View > Zoom > Custom... dialog, which shows non-integers as invalid
						mag = Math.floor(100 * mag) / 100;
						set_magnification(mag);
					},
				},
				{
					label: `${localize("C&ustom")}...`,
					description: localize("Zooms the picture."),
					action: () => { show_custom_zoom_window(); },
				},
				MENU_DIVIDER,
				{
					label: localize("Show &Grid"),
					...shortcut("Ctrl+G"),
					enabled: () => magnification >= 4,
					checkbox: {
						toggle: () => { toggle_grid(); },
						check: () => show_grid,
					},
					description: localize("Shows or hides the grid."),
				},
				{
					label: localize("Show T&humbnail"),
					checkbox: {
						toggle: () => { toggle_thumbnail(); },
						check: () => show_thumbnail,
					},
					description: localize("Shows or hides the thumbnail view of the picture."),
				},
			],
		},
		{
			label: localize("&View Bitmap"),
			...shortcut("Ctrl+F"),
			action: () => { view_bitmap(); },
			description: localize("Displays the entire picture."),
		},
		MENU_DIVIDER,
		{
			label: localize("&Fullscreen"),
			...shortcut("F11"), // relies on browser's shortcut
			enabled: () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled),
			checkbox: {
				check: () => Boolean(document.fullscreenElement || document.webkitFullscreenElement),
				toggle: () => {
					if (document.fullscreenElement || document.webkitFullscreenElement) {
						if (document.exitFullscreen) {
							document.exitFullscreen();
						} else if (document.webkitExitFullscreen) {
							document.webkitExitFullscreen();
						}
					} else {
						if (document.documentElement.requestFullscreen) {
							document.documentElement.requestFullscreen();
						} else if (document.documentElement.webkitRequestFullscreen) {
							document.documentElement.webkitRequestFullscreen();
						}
					}
					// check() would need to be async or faked with a timeout,
					// if the menus stayed open. @TODO: make all checkboxes close menus
					menu_bar.closeMenus();
				},
			},
			description: localize("Makes the application take up the entire screen."),
		},
	],
	[localize("&Image")]: [
		{
			label: localize("&Flip/Rotate"),
			...window_shortcut("Ctrl+R", "Ctrl+Alt+R"), // Ctrl+R reloads the browser tab
			action: () => { image_flip_and_rotate(); },
			description: localize("Flips or rotates the picture or a selection."),
		},
		{
			label: localize("&Stretch/Skew"),
			...window_shortcut("Ctrl+W", "Ctrl+Alt+W"), // Ctrl+W closes the browser tab
			action: () => { image_stretch_and_skew(); },
			description: localize("Stretches or skews the picture or a selection."),
		},
		{
			label: localize("&Invert Colors"),
			...shortcut("Ctrl+I"),
			action: () => { image_invert_colors(); },
			description: localize("Inverts the colors of the picture or a selection."),
		},
		{
			label: `${localize("&Attributes")}...`,
			...shortcut("Ctrl+E"),
			action: () => { image_attributes(); },
			description: localize("Changes the attributes of the picture."),
		},
		{
			label: localize("&Clear Image"),
			...window_shortcut("Ctrl+Shift+N", looksLikeChrome ? "" : "Ctrl+Shift+N"), // Ctrl+Shift+N opens incognito window in chrome
			// (mspaint says "Ctrl+Shft+N")
			action: () => { if (!selection) { clear(); } },
			enabled: () => !selection,
			description: localize("Clears the picture."),
			// action: ()=> {
			// 	if (selection) {
			// 		delete_selection();
			// 	} else {
			// 		clear();
			// 	}
			// },
			// mspaint says localize("Clears the picture or selection."), but grays out the option when there's a selection
		},
		{
			label: localize("&Draw Opaque"),
			checkbox: {
				toggle: () => {
					tool_transparent_mode = !tool_transparent_mode;
					$G.trigger("option-changed");
				},
				check: () => !tool_transparent_mode,
			},
			description: localize("Makes the current selection either opaque or transparent."),
		},
	],
	[localize("&Colors")]: [
		{
			label: `${localize("&Edit Colors")}...`,
			action: async () => {
				const { show_edit_colors_window } = await import("./edit-colors.js");
				show_edit_colors_window();
			},
			description: localize("Creates a new color."),
		},
		{
			label: localize("&Get Colors"),
			action: async () => {
				const { file } = await systemHooks.showOpenFileDialog({ formats: palette_formats });
				await load_script("lib/anypalette-0.6.0.js");
				AnyPalette.loadPalette(file, (error, new_palette) => {
					if (error) {
						show_file_format_errors({ as_palette_error: error });
					} else {
						palette = new_palette.map((color) => color.toString());
						$colorbox.rebuild_palette();
						window.console?.log(`Loaded palette: ${palette.map(() => "%c█").join("")}`, ...palette.map((color) => `color: ${color};`));
					}
				});
			},
			description: localize("Uses a previously saved palette of colors."),
		},
		{
			label: localize("&Save Colors"),
			action: async () => {
				await load_script("lib/anypalette-0.6.0.js");
				const ap = new AnyPalette.Palette();
				ap.name = "JuStPaint Saved Colors";
				ap.numberOfColumns = 16; // 14?
				for (const color of palette) {
					const [r, g, b] = get_rgba_from_color(color);
					ap.push(new AnyPalette.Color({
						red: r / 255,
						green: g / 255,
						blue: b / 255,
					}));
				}
				systemHooks.showSaveFileDialog({
					dialogTitle: localize("Save Colors"),
					defaultFileName: localize("untitled.pal"),
					formats: palette_formats,
					getBlob: (format_id) => {
						const file_content = AnyPalette.writePalette(ap, AnyPalette.formats[format_id]);
						const blob = new Blob([file_content], { type: "text/plain" });
						return new Promise((resolve) => {
							sanity_check_blob(blob, () => {
								resolve(blob);
							});
						});
					},
				});
			},
			description: localize("Saves the current palette of colors to a file."),
		},
	],
	[localize("&Help")]: [
		{
			label: localize("&About Paint"),
			action: () => { show_about_paint(); },
			description: localize("Displays information about this application."),
			//description: localize("Displays program information, version number, and copyright."),
		},
	],
	[localize("E&xtras")]: [
		{
			emoji_icon: "⌚",
			label: localize("&History"),
			...shortcut("Ctrl+Shift+Y"),
			action: () => { show_document_history(); },
			description: localize("Shows the document history and lets you navigate to states not accessible with Undo or Repeat."),
		},
		MENU_DIVIDER,
		// {
		// 	label: localize("&Preferences",
		// 	action: ()=> {
		// 		// :)
		// 	},
		// 	description: localize("Configures JS Paint."),
		// }
		{
			emoji_icon: "💄",
			label: localize("&Themes"),
			submenu: [
				{
					emoji_icon: "🌓",
					label: localize("&System"),
					action: () => {
						set_theme(SYSTEM_THEME);
					},
					enabled: () => get_theme_choice() != SYSTEM_THEME,
					description: localize("Follows the system light or dark setting, with Modern Light or Modern Dark."),
				},
				{
					emoji_icon: "⬜",
					label: localize("&Classic Light"),
					action: () => {
						set_theme("classic.css");
					},
					enabled: () => get_theme_choice() != "classic.css",
					description: localize("Makes JuStPaint look like MS Paint from Windows 98."),
				},
				{
					emoji_icon: "⬛",
					label: localize("Classic &Dark"),
					action: () => {
						set_theme("dark.css");
					},
					enabled: () => get_theme_choice() != "dark.css",
					description: localize("Makes JuStPaint look like MS Paint from Windows 98, with a dark color scheme."),
				},
				{
					emoji_icon: "⚪",
					label: localize("&Modern Light"),
					action: () => {
						set_theme("modern.css");
					},
					enabled: () => get_theme_choice() != "modern.css",
					description: localize("Gives JuStPaint a more modern look, with light colors."),
				},
				{
					emoji_icon: "⚫",
					label: localize("Mod&ern Dark"),
					action: () => {
						set_theme("modern-dark.css");
					},
					enabled: () => get_theme_choice() != "modern-dark.css",
					description: localize("Gives JuStPaint a more modern look, with dark colors."),
				},
				// D-036: only with the dev flag until v2.0 stage F (theme.js).
				...(is_theme_available("just-light.css") ? [
					{
						emoji_icon: "🔆",
						label: localize("&Just Light"),
						action: () => {
							set_theme("just-light.css");
						},
						enabled: () => get_theme_choice() != "just-light.css",
						description: localize("Makes JuStPaint look and work like Paint from Windows 11, with light colors."),
					},
					{
						emoji_icon: "🌑",
						label: localize("J&ust Dark"),
						action: () => {
							set_theme("just-dark.css");
						},
						enabled: () => get_theme_choice() != "just-dark.css",
						description: localize("Makes JuStPaint look and work like Paint from Windows 11, with dark colors."),
					},
				] : []),
			],
		},
		{
			emoji_icon: "🌍",
			label: localize("&Language"),
			submenu: available_languages.map((available_language) => (
				{
					emoji_icon: get_language_emoji(available_language),
					label: get_language_endonym(available_language),
					action: () => {
						set_language(available_language);
					},
					enabled: () => get_language() != available_language,
					description: localize("Changes the language to %1.", get_iso_language_name(available_language)),
				}
			)),
		},
		MENU_DIVIDER,
		{
			emoji_icon: "🗃️",
			label: localize("Manage Storage"),
			action: () => { manage_storage(); },
			description: localize("Manages storage of previously created or opened pictures."),
		},
		MENU_DIVIDER,
		{
			emoji_icon: "📢",
			label: localize("Project News"),
			action: () => { show_news(); },
			description: localize("Shows news about JuStPaint."),
		},
	],
};

export { app_window_query, follow_window_shortcuts, is_app_window, menus, shortcut, traverse_menu, window_shortcut };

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
	// WHY PgUp/PgDn (D-032): those labels were only used in Electron before;
	// ARIA wants the KeyboardEvent.key names.
	const ariaKeyShortcuts = shortcutLabel.replace(/Ctrl/g, "Control").replace(/\bDel\b/, "Delete").replace(/\bPgUp\b/, "PageUp").replace(/\bPgDn\b/, "PageDown");//.replace(/\bEsc\b/, "Escape").replace(/\bIns\b/, "Insert");
	if (!validateAriaKeyshortcuts(ariaKeyShortcuts)) {
		console.error(`Invalid ARIA key shortcuts: ${JSON.stringify(ariaKeyShortcuts)} (from shortcut label: ${JSON.stringify(shortcutLabel)}) (or validator is incomplete)`);
	}
	return {
		shortcutLabel,
		ariaKeyShortcuts,
	};
}

/**
 * Validates an aria-keyshortcuts value.
 *
 * AI-generated code (ChatGPT), prompted with the spec section: https://w3c.github.io/aria/#aria-keyshortcuts
 *
 * @param {string} value
 * @returns {boolean} valid
 */
function validateAriaKeyshortcuts(value) {
	// Define valid modifier and non-modifier keys based on UI Events KeyboardEvent key Values spec
	const modifiers = ["Alt", "Control", "Shift", "Meta", "AltGraph"];
	const nonModifiers = [
		"A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
		"N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
		"1", "2", "3", "4", "5", "6", "7", "8", "9", "0",
		"Delete",
		"Enter", "Tab", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown",
		"PageUp", "PageDown", "End", "Home", "Escape", "Space", "Plus",
		"Minus", "Comma", "Period", "Slash", "Backslash", "Quote", "Semicolon",
		"BracketLeft", "BracketRight", "F1", "F2", "F3", "F4", "F5", "F6",
		"F7", "F8", "F9", "F10", "F11", "F12",
		// Add more non-modifier keys as needed
	];

	// Split the value into individual shortcuts
	const shortcuts = value.split(" ");

	// Function to validate a single shortcut
	function validateShortcut(shortcut) {
		const keys = shortcut.split("+");

		if (keys.length === 0) {
			return false;
		}

		let nonModifierFound = false;

		// Check each key in the shortcut
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];

			if (modifiers.includes(key)) {
				if (nonModifierFound) {
					// Modifier key found after a non-modifier key
					return false;
				}
			} else if (nonModifiers.includes(key)) {
				if (nonModifierFound) {
					// Multiple non-modifier keys found
					return false;
				}
				nonModifierFound = true;
			} else {
				// Invalid key
				return false;
			}
		}

		// Ensure at least one non-modifier key is present
		return nonModifierFound;
	}

	// Validate all shortcuts
	for (let i = 0; i < shortcuts.length; i++) {
		if (!validateShortcut(shortcuts[i])) {
			return false;
		}
	}

	return true;
}

/** @type {[string, boolean][]} */
const ariaKeyShortcutsTestCases = [
	["Control+A Shift+Alt+B", true],
	["Control+Shift+1", true],
	["Shift+Alt+T Control+5", true],
	["T", true],
	["ArrowLeft", true],
	["Shift+T Alt+Control", false],
	["T+Shift", false],
	["Alt", false],
	["IncredibleKey", false],
	["Ctrl+Shift+A", false],
];
for (const [ariaKeyShortcuts, expectedValidity] of ariaKeyShortcutsTestCases) {
	const returnedValidity = validateAriaKeyshortcuts(ariaKeyShortcuts);
	if (returnedValidity !== expectedValidity) {
		console.error(`validateAriaKeyshortcuts("${ariaKeyShortcuts}") returned ${returnedValidity} but expected ${expectedValidity}`);
	}
}
